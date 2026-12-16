/**
 * 简易战术 AI：用于在准备阶段为电脑玩家生成秘密行动
 */
(function (global) {
  const {
    getValidMoveTargets,
    getValidSkillTargets,
    canQueueSkill,
    canQueueMove
  } = global.CombatEngine;

  function planAIForUnit(state, aiUnit) {
    aiUnit.plannedActions = [];
    const enemies = state.units.filter(u => u.alive && u.id !== aiUnit.id);
    if (enemies.length === 0) return;

    // 找最近的敌人
    enemies.sort((a, b) =>
      (Math.abs(a.x - aiUnit.x) + Math.abs(a.y - aiUnit.y)) -
      (Math.abs(b.x - aiUnit.x) + Math.abs(b.y - aiUnit.y))
    );
    const target = enemies[0];

    // 1. 尝试寻找能直接打到敌人的技能
    for (const sid of aiUnit.publicSkills) {
      const sk = global.GameData.getSkillById(sid);
      if (!sk) continue;
      for (const sideKey of ["sideA", "sideB"]) {
        const sideObj = sk[sideKey];
        const check = canQueueSkill(aiUnit, sideObj);
        if (!check.ok) continue;

        if (sideObj.targetType === "tile" && sideObj.damage > 0) {
          const validTiles = getValidSkillTargets(state, aiUnit, sideObj);
          const hit = validTiles.find(t => t.x === target.x && t.y === target.y);
          if (hit) {
            aiUnit.plannedActions.push({
              kind: "skill",
              skillId: sid,
              side: sideKey,
              name: sideObj.name,
              speed: sideObj.speed,
              apPaid: check.apPaid,
              isChained: check.isChained,
              hpCost: sideObj.cost?.hp || 0,
              staminaCost: sideObj.cost?.stamina || 0,
              manaCost: sideObj.cost?.mana || 0,
              customCost: sideObj.cost?.custom || {},
              chainTag: sideObj.chainTag || null,
              tx: hit.x,
              ty: hit.y
            });
            return;
          }
        }
      }
    }

    // 2. 否则向最近敌人移动（优先 0AP 行走，或 1AP 大跳/疾步）
    const moveChoice = canQueueMove(aiUnit, "leap").ok && Math.random() < 0.4 ? "leap" : "walk";
    const candidates = getValidMoveTargets(state, aiUnit, moveChoice);
    if (candidates.length > 0) {
      candidates.sort((a, b) =>
        (Math.abs(a.x - target.x) + Math.abs(a.y - target.y)) -
        (Math.abs(b.x - target.x) + Math.abs(b.y - target.y))
      );
      const best = candidates[0];
      const mv = global.GameModels.BASIC_MOVES[moveChoice];
      aiUnit.plannedActions.push({
        kind: "move",
        moveId: moveChoice,
        name: mv.name,
        speed: mv.speed,
        apPaid: mv.apCost,
        tx: best.x,
        ty: best.y
      });
    }
  }

  global.SimpleAI = { planAIForUnit };
})(window);
