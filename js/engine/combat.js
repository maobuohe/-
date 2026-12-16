/**
 * 4阶段回合制战斗引擎：
 * 1. PREP (准备阶段 - 隐藏选牌)
 * 2. TURN_START (回合开始时 - 回复/被动/枯竭结算)
 * 3. COMBAT (战斗中 - 同时掀牌、隐藏替换、按速度降序结算、连携与碰撞)
 * 4. TURN_END (回合结束时 - 地形伤害、召唤物结算、胜负判定)
 */
(function (global) {
  const { CONSTANTS, BASIC_MOVES, syncUnitPassives } = global.GameModels;

  function createGameState({ mode, map, units }) {
    return {
      mode,
      map: JSON.parse(JSON.stringify(map)),
      units,
      summons: [],
      turn: 1,
      phase: "PREP", // PREP | TURN_START | COMBAT | TURN_END | GAME_OVER
      plannerIndex: 0,
      winner: null, // null | "DRAW" | unitId
      logs: []
    };
  }

  function addLog(state, text, type = "normal") {
    state.logs.push({ turn: state.turn, text, type });
  }

  function inBounds(map, x, y) {
    return x >= 0 && y >= 0 && x < map.width && y < map.height;
  }

  function getTile(map, x, y) {
    if (!inBounds(map, x, y)) return "wall";
    return map.tiles[y][x];
  }

  function getEntityAt(state, x, y, ignoreId = null) {
    const u = state.units.find(u => u.alive && u.id !== ignoreId && u.x === x && u.y === y);
    if (u) return { kind: "unit", ref: u };
    const s = state.summons.find(s => s.hp > 0 && s.id !== ignoreId && s.x === x && s.y === y);
    if (s) return { kind: "summon", ref: s };
    return null;
  }

  function manhattan(x1, y1, x2, y2) {
    return Math.abs(x1 - x2) + Math.abs(y1 - y2);
  }

  /**
   * 获取基础移动的合法目标格
   */
  function getValidMoveTargets(state, unit, moveId, fromPos = null) {
    const pos = fromPos || { x: unit.x, y: unit.y };
    const mv = BASIC_MOVES[moveId];
    if (!mv) return [];
    const results = [];

    for (let y = 0; y < state.map.height; y++) {
      for (let x = 0; x < state.map.width; x++) {
        const dx = Math.abs(x - pos.x);
        const dy = Math.abs(y - pos.y);
        if (mv.mode === "orthogonal") {
          if (dx + dy === 1 && getTile(state.map, x, y) !== "wall") {
            results.push({ x, y });
          }
        } else if (mv.mode === "leap") {
          const isOrtho2 = (dx === 2 && dy === 0) || (dx === 0 && dy === 2);
          const isDiag1 = dx === 1 && dy === 1;
          // 大跳可以越过障碍，前提是落脚点不是墙
          if ((isOrtho2 || isDiag1) && getTile(state.map, x, y) !== "wall") {
            results.push({ x, y });
          }
        }
      }
    }
    return results;
  }

  /**
   * 获取技能某侧的合法目标格
   */
  function getValidSkillTargets(state, unit, sideObj, fromPos = null) {
    const pos = fromPos || { x: unit.x, y: unit.y };
    if (sideObj.targetType === "self") {
      return [{ x: pos.x, y: pos.y }];
    }
    const results = [];
    for (let y = 0; y < state.map.height; y++) {
      for (let x = 0; x < state.map.width; x++) {
        const dx = Math.abs(x - pos.x);
        const dy = Math.abs(y - pos.y);
        if (dx === 0 && dy === 0) continue;
        const dist = sideObj.allowDiagonal ? Math.max(dx, dy) : dx + dy;
        if (dist <= sideObj.range) {
          if (sideObj.requireEmptyTile) {
            if (getTile(state.map, x, y) !== "wall" && !getEntityAt(state, x, y)) {
              results.push({ x, y });
            }
          } else if (getTile(state.map, x, y) !== "wall") {
            results.push({ x, y });
          }
        }
      }
    }
    return results;
  }

  /**
   * 计算单位当前队列已预支的资源，判断新行动是否可释放
   */
  function getRemainingBudget(unit) {
    let ap = unit.ap;
    let hp = unit.hp;
    let stamina = unit.stamina;
    let mana = unit.mana;
    const custom = {};
    Object.keys(unit.customResources).forEach(k => {
      custom[k] = unit.customResources[k].current;
    });

    let lastChainTag = null;
    unit.plannedActions.forEach(act => {
      ap -= act.apPaid;
      hp -= act.hpCost || 0;
      stamina -= act.staminaCost || 0;
      mana -= act.manaCost || 0;
      if (act.customCost) {
        Object.entries(act.customCost).forEach(([k, v]) => {
          custom[k] = (custom[k] || 0) - v;
        });
      }
      lastChainTag = act.chainTag || null;
    });

    return { ap, hp, stamina, mana, custom, lastChainTag };
  }

  function canQueueMove(unit, moveId) {
    const mv = BASIC_MOVES[moveId];
    const budget = getRemainingBudget(unit);
    if (budget.ap < mv.apCost) {
      return { ok: false, reason: "行动点(AP)不足" };
    }
    return { ok: true, apPaid: mv.apCost };
  }

  function canQueueSkill(unit, sideObj) {
    const budget = getRemainingBudget(unit);
    const cost = sideObj.cost || {};
    const isChained = !!(budget.lastChainTag && sideObj.canChainFrom && sideObj.canChainFrom.includes(budget.lastChainTag));
    const apNeeded = isChained ? 0 : (cost.ap || 0);

    if (budget.ap < apNeeded) return { ok: false, reason: "行动点不足（且不满足连携条件）" };
    if ((cost.hp || 0) > 0 && budget.hp <= cost.hp) return { ok: false, reason: "血量不足" };
    if ((cost.stamina || 0) > 0 && budget.stamina < cost.stamina) return { ok: false, reason: "体力不足" };
    if ((cost.mana || 0) > 0 && budget.mana < cost.mana) return { ok: false, reason: "法力不足" };
    if (cost.custom) {
      for (const [k, v] of Object.entries(cost.custom)) {
        if ((budget.custom[k] || 0) < v) {
          return { ok: false, reason: `特殊资源[${k}]不足` };
        }
      }
    }
    return { ok: true, apPaid: apNeeded, isChained };
  }

  function applyDamage(state, target, amount, sourceText) {
    if (!target || amount <= 0) return;
    if (target.kind === "summon") {
      target.ref.hp = Math.max(0, target.ref.hp - amount);
      addLog(state, `${sourceText} 对召唤物【${target.ref.name}】造成 ${amount} 点伤害 (余 ${target.ref.hp} 血)`, "damage");
      return;
    }
    const u = target.ref;
    if (!u.alive) return;
    u.hp = Math.max(0, u.hp - amount);
    addLog(state, `${sourceText} 对 ${u.name} 造成 ${amount} 点伤害 (余 ${u.hp}/${u.maxHp} 血)`, "damage");
    if (u.hp <= 0) {
      u.alive = false;
      addLog(state, `💀 ${u.name} 阵亡！`, "important");
    }
  }

  function spendResourceAndCheckExhaust(state, unit, staminaCost, manaCost, hpCost, customCost) {
    if (hpCost > 0) {
      unit.hp = Math.max(0, unit.hp - hpCost);
      if (unit.hp <= 0) {
        unit.alive = false;
        addLog(state, `💀 ${unit.name} 因消耗生命值过多而阵亡！`, "important");
      }
    }
    if (staminaCost > 0) {
      unit.stamina = Math.max(0, unit.stamina - staminaCost);
      if (unit.stamina === 0 && unit.staminaExhaustTurns === 0) {
        unit.staminaExhaustTurns = CONSTANTS.EXHAUST_DURATION;
        addLog(state, `⚠️ ${unit.name} 体力归零，进入【体力枯竭】状态（2回合不回复体力）！`, "important");
      }
    }
    if (manaCost > 0) {
      unit.mana = Math.max(0, unit.mana - manaCost);
      if (unit.mana === 0 && unit.manaExhaustTurns === 0) {
        unit.manaExhaustTurns = CONSTANTS.EXHAUST_DURATION;
        addLog(state, `⚠️ ${unit.name} 法力归零，进入【法力枯竭】状态（2回合不回复法力）！`, "important");
      }
    }
    if (customCost) {
      Object.entries(customCost).forEach(([k, v]) => {
        if (unit.customResources[k]) {
          unit.customResources[k].current = Math.max(0, unit.customResources[k].current - v);
        }
      });
    }
  }

  function restoreResources(state, unit, { heal = 0, stamina = 0, mana = 0, custom = null }) {
    if (!unit.alive) return;
    if (heal > 0) {
      unit.hp = Math.min(unit.maxHp, unit.hp + heal);
    }
    if (stamina > 0) {
      if (unit.staminaExhaustTurns > 0) {
        addLog(state, `${unit.name} 处于体力枯竭状态，无法回复体力。`);
      } else {
        unit.stamina = Math.min(unit.maxStamina, unit.stamina + stamina);
      }
    }
    if (mana > 0) {
      if (unit.manaExhaustTurns > 0) {
        addLog(state, `${unit.name} 处于法力枯竭状态，无法回复法力。`);
      } else {
        unit.mana = Math.min(unit.maxMana, unit.mana + mana);
      }
    }
    if (custom) {
      Object.entries(custom).forEach(([k, v]) => {
        if (unit.customResources[k]) {
          unit.customResources[k].current = Math.min(unit.customResources[k].max, unit.customResources[k].current + v);
        }
      });
    }
  }

  /**
   * 移动或击退单位，处理撞墙/撞人碰撞伤害
   */
  function moveUnitWithCollision(state, unit, targetX, targetY, reasonText) {
    if (!unit.alive) return;
    if (!inBounds(state.map, targetX, targetY) || getTile(state.map, targetX, targetY) === "wall") {
      addLog(state, `💥 ${unit.name}（${reasonText}）撞到墙壁/边界！`, "damage");
      applyDamage(state, { kind: "unit", ref: unit }, CONSTANTS.COLLISION_DAMAGE, "碰撞");
      return false;
    }
    const blocker = getEntityAt(state, targetX, targetY, unit.id);
    if (blocker) {
      const bName = blocker.ref.name;
      addLog(state, `💥 ${unit.name}（${reasonText}）与 ${bName} 发生碰撞！`, "damage");
      applyDamage(state, { kind: "unit", ref: unit }, CONSTANTS.COLLISION_DAMAGE, "碰撞");
      applyDamage(state, blocker, CONSTANTS.COLLISION_DAMAGE, "碰撞");
      return false;
    }
    unit.x = targetX;
    unit.y = targetY;
    return true;
  }

  function pushTargetStepByStep(state, sourceUnit, targetEntity, distance) {
    const dx = Math.sign(targetEntity.ref.x - sourceUnit.x);
    const dy = Math.sign(targetEntity.ref.y - sourceUnit.y);
    if (dx === 0 && dy === 0) return;

    for (let step = 0; step < distance; step++) {
      if (targetEntity.kind === "unit" && !targetEntity.ref.alive) break;
      if (targetEntity.kind === "summon" && targetEntity.ref.hp <= 0) break;
      const nx = targetEntity.ref.x + dx;
      const ny = targetEntity.ref.y + dy;
      if (!inBounds(state.map, nx, ny) || getTile(state.map, nx, ny) === "wall") {
        addLog(state, `💥 ${targetEntity.ref.name} 被击退撞墙！`, "damage");
        applyDamage(state, targetEntity, CONSTANTS.COLLISION_DAMAGE, "撞墙");
        break;
      }
      const blocker = getEntityAt(state, nx, ny, targetEntity.ref.id);
      if (blocker) {
        addLog(state, `💥 ${targetEntity.ref.name} 被击退并撞上 ${blocker.ref.name}！`, "damage");
        applyDamage(state, targetEntity, CONSTANTS.COLLISION_DAMAGE, "碰撞");
        applyDamage(state, blocker, CONSTANTS.COLLISION_DAMAGE, "碰撞");
        break;
      }
      targetEntity.ref.x = nx;
      targetEntity.ref.y = ny;
    }
  }

  /**
   * 执行：回合开始 -> 战斗中 -> 回合结束
   */
  function resolveFullTurn(state) {
    // 2. TURN_START
    state.phase = "TURN_START";
    addLog(state, `=== 第 ${state.turn} 回合：回合开始时 ===`, "phase");
    state.units.forEach(u => {
      if (!u.alive) return;
      u.ap = CONSTANTS.AP_PER_TURN;

      // 枯竭与法力回复
      if (u.manaExhaustTurns > 0) {
        u.manaExhaustTurns--;
        addLog(state, `${u.name} 法力枯竭中（剩余 ${u.manaExhaustTurns} 回合），本回合不回复法力。`);
      } else {
        let manaGain = CONSTANTS.MANA_REGEN_PER_TURN;
        // 检查携带技能的回合开始被动
        u.publicSkills.forEach(sid => {
          const sk = global.GameData.getSkillById(sid);
          if (sk && sk.passives) {
            sk.passives.forEach(p => {
              if (p.type === "turn_start_bonus" && p.resource === "mana") {
                manaGain += p.amount;
              }
            });
          }
        });
        u.mana = Math.min(u.maxMana, u.mana + manaGain);
      }

      if (u.staminaExhaustTurns > 0) {
        u.staminaExhaustTurns--;
        addLog(state, `${u.name} 体力枯竭中（剩余 ${u.staminaExhaustTurns} 回合），本回合不回复体力。`);
      }

      // 自定义资源回复（如游侠箭矢）
      Object.values(u.customResources).forEach(res => {
        if (res.regenPerTurn > 0) {
          res.current = Math.min(res.max, res.current + res.regenPerTurn);
        }
      });
    });

    // 3. COMBAT
    state.phase = "COMBAT";
    addLog(state, `=== 第 ${state.turn} 回合：战斗中（同时掀开行动牌） ===`, "phase");

    // 3.1 隐藏技能翻面替换（进入战斗阶段时执行）
    state.units.forEach(u => {
      if (u.alive && u.plannedSwap && !u.hiddenSwapUsed && u.hiddenSkill) {
        const idx = u.plannedSwap.replaceSlotIndex;
        const oldId = u.publicSkills[idx];
        const newId = u.hiddenSkill;
        u.publicSkills[idx] = newId;
        u.hiddenSkill = oldId;
        u.hiddenSwapUsed = true;
        u.plannedSwap = null;
        syncUnitPassives(u, false);
        const newSk = global.GameData.getSkillById(newId);
        addLog(state, `🔮 ${u.name} 翻开隐藏技能【${newSk ? newSk.title : newId}】并替换了第 ${idx + 1} 槽位！`, "important");
      }
    });

    // 3.2 汇总行动并按速度降序排列（连携技紧随其前置技能）
    const execList = [];
    state.units.forEach((u, uIdx) => {
      if (!u.alive) return;
      let prevSpeed = 0;
      u.plannedActions.forEach((act, aIdx) => {
        const effectiveSpeed = act.isChained ? (prevSpeed - 0.01 * (aIdx + 1)) : act.speed;
        prevSpeed = act.isChained ? prevSpeed : act.speed;
        execList.push({ unit: u, unitIdx: uIdx, act, sortSpeed: effectiveSpeed });
      });
      u.plannedActions = [];
    });

    execList.sort((a, b) => {
      if (b.sortSpeed !== a.sortSpeed) return b.sortSpeed - a.sortSpeed;
      return a.unitIdx - b.unitIdx;
    });

    // 3.3 依次结算行动
    execList.forEach(({ unit, act }) => {
      if (!unit.alive) return;
      if (act.kind === "move") {
        const mv = BASIC_MOVES[act.moveId];
        addLog(state, `🏃 [速${act.speed}] ${unit.name} 使用【${mv.name}】前往 (${act.tx}, ${act.ty})`);
        moveUnitWithCollision(state, unit, act.tx, act.ty, mv.name);
      } else if (act.kind === "skill") {
        const sk = global.GameData.getSkillById(act.skillId);
        const sideObj = sk[act.side];
        // 再次校验资源是否足够
        const cost = sideObj.cost || {};
        if ((cost.hp || 0) > 0 && unit.hp <= cost.hp) {
          addLog(state, `❌ ${unit.name} 血量不足，无法施放【${sideObj.name}】`);
          return;
        }
        if ((cost.stamina || 0) > 0 && unit.stamina < cost.stamina) {
          addLog(state, `❌ ${unit.name} 体力不足，无法施放【${sideObj.name}】`);
          return;
        }
        if ((cost.mana || 0) > 0 && unit.mana < cost.mana) {
          addLog(state, `❌ ${unit.name} 法力不足，无法施放【${sideObj.name}】`);
          return;
        }
        if (cost.custom) {
          for (const [k, v] of Object.entries(cost.custom)) {
            if (!unit.customResources[k] || unit.customResources[k].current < v) {
              addLog(state, `❌ ${unit.name} 特殊资源不足，无法施放【${sideObj.name}】`);
              return;
            }
          }
        }

        const chainNote = act.isChained ? " [连携]" : "";
        addLog(state, `✨ [速${act.speed}]${chainNote} ${unit.name} 施放【${sideObj.name}】`);
        spendResourceAndCheckExhaust(state, unit, cost.stamina || 0, cost.mana || 0, cost.hp || 0, cost.custom);
        if (!unit.alive) return;

        // 自身位移（如瞬步/后跃）
        if (sideObj.displacement && sideObj.displacement.mode === "blink") {
          moveUnitWithCollision(state, unit, act.tx, act.ty, sideObj.name);
        }

        // 目标伤害与击退
        if (sideObj.targetType === "tile") {
          const targetEntity = getEntityAt(state, act.tx, act.ty, unit.id);
          if (targetEntity) {
            if (sideObj.damage > 0) {
              applyDamage(state, targetEntity, sideObj.damage, `${unit.name}的${sideObj.name}`);
            }
            if (sideObj.displacement && sideObj.displacement.mode === "push_target") {
              pushTargetStepByStep(state, unit, targetEntity, sideObj.displacement.distance || 1);
            }
          } else if (sideObj.damage > 0) {
            addLog(state, `${sideObj.name} 落空（目标格 (${act.tx}, ${act.ty}) 无目标）。`);
          }
        }

        // 回复效果
        if (sideObj.heal > 0 || (sideObj.restore && (sideObj.restore.stamina || sideObj.restore.mana || sideObj.restore.custom))) {
          restoreResources(state, unit, {
            heal: sideObj.heal || 0,
            stamina: sideObj.restore ? (sideObj.restore.stamina || 0) : 0,
            mana: sideObj.restore ? (sideObj.restore.mana || 0) : 0,
            custom: sideObj.restore ? sideObj.restore.custom : null
          });
        }

        // 召唤物生成
        if (sideObj.summon) {
          if (getTile(state.map, act.tx, act.ty) !== "wall" && !getEntityAt(state, act.tx, act.ty)) {
            const sum = {
              id: `sum_${state.turn}_${Math.random().toString(36).slice(2, 6)}`,
              ownerId: unit.id,
              name: sideObj.summon.name,
              x: act.tx,
              y: act.ty,
              hp: sideObj.summon.hp || 2,
              duration: sideObj.summon.duration || 3,
              endTurnDamageRange: sideObj.summon.endTurnDamageRange || 1,
              endTurnDamage: sideObj.summon.endTurnDamage || 1
            };
            state.summons.push(sum);
            addLog(state, `🗿 ${unit.name} 在 (${act.tx}, ${act.ty}) 召唤了【${sum.name}】！`, "important");
          } else {
            addLog(state, `⚠️ (${act.tx}, ${act.ty}) 被阻挡，召唤失败。`);
          }
        }
      }
    });

    // 4. TURN_END
    state.phase = "TURN_END";
    addLog(state, `=== 第 ${state.turn} 回合：回合结束时 ===`, "phase");

    // 4.1 灼烧地形伤害
    state.units.forEach(u => {
      if (!u.alive) return;
      if (getTile(state.map, u.x, u.y) === "hazard") {
        addLog(state, `🔥 ${u.name} 停留在灼烧地，受到 1 点地形伤害！`, "damage");
        applyDamage(state, { kind: "unit", ref: u }, 1, "灼烧地形");
      }
    });

    // 4.2 召唤物回合结束结算
    state.summons.forEach(sum => {
      if (sum.hp <= 0) return;
      if (sum.endTurnDamage > 0) {
        const enemy = state.units.find(u =>
          u.alive && u.id !== sum.ownerId && manhattan(u.x, u.y, sum.x, sum.y) <= sum.endTurnDamageRange
        );
        if (enemy) {
          applyDamage(state, { kind: "unit", ref: enemy }, sum.endTurnDamage, `召唤物【${sum.name}】`);
        }
      }
      sum.duration--;
    });
    state.summons = state.summons.filter(s => s.hp > 0 && s.duration > 0);

    // 4.3 胜负与平局判定（淘汰模式）
    const aliveUnits = state.units.filter(u => u.alive);
    if (aliveUnits.length === 0) {
      state.phase = "GAME_OVER";
      state.winner = "DRAW";
      addLog(state, `🤝 所有单位同时阵亡，本局判定为【平局】！`, "important");
      return;
    }
    if (aliveUnits.length === 1) {
      state.phase = "GAME_OVER";
      state.winner = aliveUnits[0].id;
      addLog(state, `🏆 ${aliveUnits[0].name} 成为最后存活者，获得胜利！`, "important");
      return;
    }

    // 进入下一回合准备阶段
    state.turn++;
    state.phase = "PREP";
    state.plannerIndex = state.units.findIndex(u => u.alive);
  }

  global.CombatEngine = {
    createGameState,
    addLog,
    getValidMoveTargets,
    getValidSkillTargets,
    getRemainingBudget,
    canQueueMove,
    canQueueSkill,
    resolveFullTurn
  };
})(window);
