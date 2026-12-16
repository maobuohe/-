/**
 * 核心数据模型：单位、召唤物、行动、对局状态
 */
(function (global) {
  const CONSTANTS = {
    MAX_HP: 7,
    MAX_STAMINA: 5,
    MAX_MANA: 5,
    AP_PER_TURN: 1,
    MANA_REGEN_PER_TURN: 1,
    EXHAUST_DURATION: 2,
    COLLISION_DAMAGE: 1
  };

  const BASIC_MOVES = {
    walk: {
      id: "walk",
      name: "行走",
      apCost: 0,
      speed: 0,
      mode: "orthogonal",
      range: 1,
      canJumpObstacles: false
    },
    dash: {
      id: "dash",
      name: "疾步",
      apCost: 1,
      speed: 2,
      mode: "orthogonal",
      range: 1,
      canJumpObstacles: false
    },
    leap: {
      id: "leap",
      name: "大跳",
      apCost: 1,
      speed: 0,
      mode: "leap", // 上下左右2格 或 斜方向1格
      range: 2,
      canJumpObstacles: true
    }
  };

  function createUnit({ id, name, isAI, x, y, publicSkillIds, hiddenSkillId }) {
    const unit = {
      id,
      name,
      isAI: !!isAI,
      x,
      y,
      hp: CONSTANTS.MAX_HP,
      maxHp: CONSTANTS.MAX_HP,
      stamina: CONSTANTS.MAX_STAMINA,
      maxStamina: CONSTANTS.MAX_STAMINA,
      mana: CONSTANTS.MAX_MANA,
      maxMana: CONSTANTS.MAX_MANA,
      ap: CONSTANTS.AP_PER_TURN,
      staminaExhaustTurns: 0,
      manaExhaustTurns: 0,
      alive: true,
      // 4个公开技能 + 1个隐藏技能
      publicSkills: [...publicSkillIds],
      hiddenSkill: hiddenSkillId,
      hiddenSwapUsed: false, // 全局只能翻面替换一次
      // 自定义资源（由携带技能的被动初始化）
      customResources: {},
      // 本回合秘密规划
      plannedActions: [],
      plannedSwap: null // { replaceSlotIndex: number }
    };

    syncUnitPassives(unit, true);
    return unit;
  }

  function syncUnitPassives(unit, isInitial) {
    unit.publicSkills.forEach(skillId => {
      const skill = global.GameData.getSkillById(skillId);
      if (!skill || !skill.passives) return;
      skill.passives.forEach(p => {
        if (p.type === "custom_resource") {
          if (!unit.customResources[p.resource]) {
            unit.customResources[p.resource] = {
              label: p.label || p.resource,
              current: isInitial ? (p.start || 0) : 0,
              max: p.max || 99,
              regenPerTurn: p.regenPerTurn || 0
            };
          } else {
            unit.customResources[p.resource].max = p.max || 99;
            unit.customResources[p.resource].regenPerTurn = p.regenPerTurn || 0;
          }
        }
      });
    });
  }

  global.GameModels = {
    CONSTANTS,
    BASIC_MOVES,
    createUnit,
    syncUnitPassives
  };
})(window);
