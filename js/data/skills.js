/**
 * 完整技能库（共 57 张双面技能卡，源自手写技能表 1~10 页）
 * 分类 category：
 * - "sword"   : 剑士/刀客
 * - "archer"  : 弓箭/游侠/星月
 * - "spear"   : 战锤/长枪
 * - "mage"    : 魔导/术式
 * - "ice"     : 刺客/冰霜
 * - "light"   : 替身/光系
 */
(function (global) {
  const SKILL_SCHEMA_DOC = `// 双面技能卡数据结构
{
  id: "unique_skill_id",
  title: "正面 / 反面",
  category: "sword" | "archer" | "spear" | "mage" | "ice" | "light",
  isAdvanced: false,
  passives: [],
  sideA: { name, cost: { ap, hp, stamina, mana, custom }, speed, targetType, range, allowDiagonal, damage, heal, restore, displacement, summon, chainTag, canChainFrom, description },
  sideB: { ... }
}`;

  function card(id, title, category, sideA, sideB, isAdvanced = false, passives = []) {
    return { id, title, category, isAdvanced, passives, sideA, sideB };
  }

  function side(name, cost, speed, targetType, range, opts = {}) {
    return {
      name,
      cost: {
        ap: cost.ap !== undefined ? cost.ap : 1,
        hp: cost.hp || 0,
        stamina: cost.stamina || 0,
        mana: cost.mana || 0,
        custom: cost.custom || {}
      },
      speed: speed || 0,
      targetType: targetType || "tile",
      range: range !== undefined ? range : 1,
      allowDiagonal: !!opts.allowDiagonal,
      requireEmptyTile: !!opts.requireEmptyTile,
      damage: opts.damage || 0,
      heal: opts.heal || 0,
      restore: opts.restore || { stamina: 0, mana: 0 },
      displacement: opts.displacement || null,
      summon: opts.summon || null,
      chainTag: opts.chainTag || "",
      canChainFrom: opts.canChainFrom || [],
      description: opts.desc || ""
    };
  }

  const SKILL_LIBRARY = [
    // ==================== 1. 剑士 / 刀客 (sword) ====================
    card("light_boat_river", "轻疾浮舟 / 江心寒", "sword",
      side("轻疾浮舟", { ap: 1, stamina: 2 }, 2, "tile", 1, {
        damage: 1, displacement: { mode: "blink", distance: 1 }, chainTag: "light_boat",
        desc: "速2，向前移动1格，挥砍造成1点物伤。"
      }),
      side("江心寒（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：连续释放「轻疾浮舟」时消耗改为1点体力，每次连击物伤+1，中断后归零。"
      })
    ),
    card("green_peak_spring", "奇峰翠 / 踏青绿", "sword",
      side("奇峰翠", { ap: 1, stamina: 2 }, 2, "tile", 1, {
        damage: 2, displacement: { mode: "blink", distance: 1 }, chainTag: "green_peak",
        desc: "速2，向前移动1格，直刺造成2点物伤。"
      }),
      side("踏青绿（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：每次移动后若造成伤害，回复1点体力。"
      })
    ),
    card("wheel_slash_dawn", "轮斩 / 复晓", "sword",
      side("轮斩", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        damage: 1, chainTag: "wheel",
        desc: "挥砍造成1点物伤，可接「回轮/复晓」。"
      }),
      side("复晓", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        damage: 1, canChainFrom: ["wheel"],
        desc: "刺击造成1伤；若击中本回合曾被「轮斩」击中的敌人，额外造成2点物伤。"
      })
    ),
    card("song_step_breeze", "踏歌行 / 清风逝", "sword",
      side("踏歌行", { ap: 1, stamina: 2 }, 2, "tile", 2, {
        damage: 2, displacement: { mode: "blink", distance: 2 }, chainTag: "song_step",
        desc: "速2，突进并突刺造成2点物伤。"
      }),
      side("清风逝（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：释放轻疾浮舟、奇峰翠、踏歌行等移动战技时，受到的伤害降低1点。"
      })
    ),
    card("sheathe_draw", "出鞘 / 藏锋", "sword",
      side("出鞘", { ap: 1, stamina: 2 }, 0, "tile", 1, {
        damage: 4, chainTag: "draw",
        desc: "劈砍造成4点物伤（仅可在「藏锋」状态下使用）。"
      }),
      side("藏锋", { ap: 1 }, 0, "self", 0, {
        chainTag: "sheathe",
        desc: "进入「藏锋」状态；使用「出鞘」后状态失效。"
      })
    ),
    card("sword_qi_one_heart", "剑气 / 一心", "sword",
      side("剑气", { ap: 1, stamina: 4 }, 0, "tile", 4, {
        damage: 3, chainTag: "sword_qi",
        desc: "顺次造成3点物伤，并挥出一道直线剑气，可击碎障碍。"
      }),
      side("一心（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：法力上限-1，体力上限+1，指向自己的攻击效果调整。"
      })
    ),
    card("ex_duel_treasure", "【高级】EX·对决宝具 / 回溯", "sword",
      side("EX·对决宝具", { ap: 1, stamina: 2 }, 0, "tile", 4, {
        allowDiagonal: true, damage: 2, chainTag: "ex",
        desc: "劈砍，造成无视防御与格挡的2点物伤（全局仅可使用1次）。"
      }),
      side("回溯", { ap: 1, stamina: 3 }, 0, "self", 0, {
        desc: "重置「EX·对决宝具」使用次数且下次消耗体力-3。"
      }),
      true
    ),
    card("cross_slash", "十字斩·折左 / 折右", "sword",
      side("十字斩·折左", { ap: 1, stamina: 2 }, 0, "tile", 1, {
        damage: 3, chainTag: "cross_left", canChainFrom: ["cross_right"],
        desc: "挥砍造成3点物伤，后可接「十字斩·折右」（用折右时消耗体力-1）。"
      }),
      side("十字斩·折右", { ap: 1, stamina: 2 }, 0, "tile", 1, {
        damage: 3, chainTag: "cross_right", canChainFrom: ["cross_left"],
        desc: "挥砍造成3点物伤，后可接「十字斩·折左」（用折左时物伤+1）。"
      })
    ),
    card("sky_dome_heart_net", "苍穹 / 问心网", "sword",
      side("苍穹", { ap: 1, stamina: 2 }, 2, "self", 0, {
        desc: "速2，向前移动1格并进行1次格挡；若成功格挡，下回合无法使用此战技。"
      }),
      side("问心网（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：释放战技移动时对经过的敌方造成1点物伤（冷却3回合）。"
      })
    ),
    card("valkyrie_sword_song", "女武神 / 剑歌", "sword",
      side("女武神", { ap: 1, stamina: 2 }, 2, "tile", 1, {
        damage: 2, chainTag: "valkyrie",
        desc: "速2，移动1格挥砍造成2点物伤，进入「战歌」状态（下回合战技命中伤害+1）。"
      }),
      side("剑歌（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：你接续的战技造成伤害时，回复2点体力。"
      })
    ),
    card("upper_crescent", "上挑斩 / 回月斩", "sword",
      side("上挑斩", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        damage: 2, chainTag: "upper_slash",
        desc: "造成2点物伤，后可接「回月斩」。"
      }),
      side("回月斩", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        damage: 1, canChainFrom: ["upper_slash"],
        desc: "横砍造成1点物伤，可在「上挑斩」后接续释放。"
      })
    ),
    card("sweep_army_blood", "横扫千军 / 血战不退", "sword",
      side("横扫千军", { ap: 1, stamina: 4 }, 0, "tile", 1, {
        allowDiagonal: true, damage: 3,
        desc: "消耗4体力，挥砍周围造成3点物伤。"
      }),
      side("血战不退（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：受击伤害触发回血/锁血效果。"
      })
    ),
    card("chop_weave_sword", "劈砍 / 编剑", "sword",
      side("劈砍", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        damage: 2, chainTag: "chop",
        desc: "劈砍造成2点物理伤害。"
      }),
      side("编剑（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：释放3次劈砍后战技物伤+1；释放5次劈砍后战技消耗体力-1。"
      })
    ),
    card("parry_counter", "格挡 / 回击", "sword",
      side("格挡", { ap: 1, stamina: 1 }, 2, "self", 0, {
        desc: "速2，本回合内所受物理伤害全部被格挡；未触发则下回合不可用。"
      }),
      side("回击（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：格挡成功后可向范围内敌人反击，造成1点物理伤害（无视格挡）。"
      })
    ),
    card("slash_charge", "挥砍 / 蓄力", "sword",
      side("挥砍", { ap: 1, stamina: 2 }, 0, "tile", 1, {
        damage: 2, chainTag: "slash",
        desc: "挥砍造成2点物理伤害。"
      }),
      side("蓄力", { ap: 1, stamina: 1 }, 0, "self", 0, {
        chainTag: "charge",
        desc: "下一击战技消耗体力-1、伤害+1（不叠加），攻击范围沿方向+1格。"
      })
    ),
    card("thrust_cloud_step", "突刺 / 踏云", "sword",
      side("突刺", { ap: 1, stamina: 2 }, 0, "tile", 2, {
        damage: 2, chainTag: "thrust",
        desc: "突刺造成2点物理伤害。"
      }),
      side("踏云", { ap: 1, stamina: 1 }, 2, "tile", 1, {
        requireEmptyTile: true, displacement: { mode: "blink", distance: 1 }, chainTag: "cloud_step",
        desc: "速2，移动1格，后可接续战技（要求体力≤3）。"
      })
    ),
    card("nimble_step_see_through", "敏步 / 看破", "sword",
      side("敏步", { ap: 1, stamina: 1 }, 2, "tile", 1, {
        allowDiagonal: true, requireEmptyTile: true, displacement: { mode: "blink", distance: 1 }, chainTag: "nimble",
        desc: "速2，正交或斜向移动1格，可在战技后接续。"
      }),
      side("看破", { ap: 1 }, 1, "self", 0, {
        desc: "准备技：宣告劈砍/挥砍/突刺之一，若对方使用则回避并造成2伤、扣1体力（2回合1次）。"
      })
    ),
    card("pure_heart_refine", "正心 / 炼心", "sword",
      side("正心", { ap: 1 }, 0, "self", 0, {
        restore: { stamina: 1, mana: 0 },
        desc: "无消耗，回复1体力并解除自身负面状态（2回合冷却）。"
      }),
      side("炼心（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动（仅限1次）：体力耗尽时回复3点体力，体力上限+1。"
      })
    ),

    // ==================== 2. 弓箭 / 游侠 / 星月 (archer) ====================
    card("rapid_shot_skilled", "连射 / 熟练射手", "archer",
      side("连射", { ap: 1, stamina: 2 }, 0, "tile", 4, {
        allowDiagonal: true, damage: 2, chainTag: "shot",
        desc: "射击2次，可接「点射/连射」。"
      }),
      side("熟练射手（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：使用战技用于接续时，消耗体力-1。"
      })
    ),
    card("draw_bow_longbow", "拉弓 / 猎人长弓", "archer",
      side("拉弓", { ap: 1 }, 1, "self", 0, {
        desc: "准备技：本回合射击范围改为全场，其余战技/术式失效。"
      }),
      side("猎人长弓（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：箭矢移动距离≥3格时，伤害+1。"
      })
    ),
    card("moon_chant_extreme_bridge", "【高级】古道月吟·极 / 寒星之桥", "archer",
      side("古道月吟·极", { ap: 1, stamina: 3, mana: 3, custom: { moon_arrows: 1 } }, 0, "tile", 4, {
        allowDiagonal: true, damage: 4,
        desc: "消耗1枚「月矢」、3体力、3法力，范围内敌人受4点法伤(月)并失去1点行动力。"
      }),
      side("古道月吟·寒星之桥", { ap: 1, mana: 2 }, 0, "tile", 5, {
        allowDiagonal: true, damage: 1,
        desc: "连接场上两枚「月矢」形成寒星之桥，回合末对桥上敌人造成1点法伤(月)。"
      }),
      true
    ),
    card("hunter_mark_snipe", "猎人标记 / 狙击", "archer",
      side("猎人标记", { ap: 1, mana: 1 }, 1, "tile", 5, {
        allowDiagonal: true,
        desc: "标记1个敌人，其受到射击的伤害+1，持续4回合。"
      }),
      side("狙击", { ap: 1, stamina: 3 }, 0, "tile", 6, {
        allowDiagonal: true, damage: 3,
        desc: "射程+2，伤害+1；若击中被标记的敌人，额外造成1点伤害。"
      })
    ),
    card("quick_reload_close_bow", "快速装填 / 蓄毛近弓", "archer",
      side("快速装填", { ap: 1, stamina: 1 }, 0, "self", 0, {
        restore: { stamina: 0, mana: 0, custom: { arrows: 1 } },
        desc: "装填箭矢但本次物理伤害-1，可叠加。"
      }),
      side("蓄毛近弓（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：当目标距离≤2格时，伤害+1，射程上限-1。"
      })
    ),
    card("wind_feather_night_moon", "风与羽翼与诗歌 / 夜与月光与乐章", "archer",
      side("风与羽翼与诗歌", { ap: 1, mana: 3 }, 0, "self", 0, {
        desc: "术式（下回合所有伤害-1）：接下来2回合每回合额外获得1点行动力。"
      }),
      side("夜与月光与乐章", { ap: 1, mana: 3 }, 0, "self", 0, {
        desc: "术式：持续3回合进入「月光」虚幻状态，法伤+1，受物理伤害减半。"
      })
    ),
    card("ranger_passive_shoot", "游侠 / 射击", "archer",
      side("游侠（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：初始携带4支箭矢（普通箭矢造成2点远程物伤）。"
      }),
      side("射击", { ap: 1, stamina: 1, custom: { arrows: 1 } }, 0, "tile", 4, {
        allowDiagonal: true, damage: 2, chainTag: "shot",
        desc: "消耗1体力与1箭矢，向指定方向射出箭头造成2点物伤（射程3~5）。"
      }),
      false,
      [{ type: "custom_resource", resource: "arrows", label: "箭矢", start: 4, max: 6, regenPerTurn: 0 }]
    ),
    card("barbed_arrow_trap", "倒挂箭头 / 捕兽陷阱", "archer",
      side("倒挂箭头", { ap: 1 }, 1, "self", 0, {
        desc: "准备技：为下一支箭矢附魔倒挂箭头，该箭矢伤害+1。"
      }),
      side("捕兽陷阱", { ap: 1, mana: 2 }, 0, "tile", 2, {
        allowDiagonal: true, requireEmptyTile: true,
        summon: { name: "捕兽夹", hp: 1, duration: 4, endTurnDamageRange: 0, endTurnDamage: 2 },
        desc: "在周围布置捕兽夹，踏上的单位受2点物伤并被禁锢1回合。"
      })
    ),
    card("wind_return_moon_dream", "《我欲乘风归去》 / 《月下独酌好梦》", "archer",
      side("《我欲乘风归去》（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：每次箭矢命中回复1法力，且箭矢停留在目标处成为「月矢」（持续2回合）。"
      }),
      side("《月下独酌好梦》", { ap: 1, mana: 2 }, 0, "tile", 5, {
        allowDiagonal: true, displacement: { mode: "blink", distance: 5 },
        desc: "术式：瞬移至一枚「月矢」的位置并回收该「月矢」。"
      })
    ),
    card("ranger_step_leaf", "游侠步 / 弯弓穿叶", "archer",
      side("游侠步", { ap: 1, stamina: 4 }, 2, "tile", 2, {
        allowDiagonal: true, requireEmptyTile: true, displacement: { mode: "blink", distance: 2 },
        desc: "速2，高机动游侠位移（可衔接射击）。"
      }),
      side("弯弓穿叶（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：使你的射击伤害+1。"
      })
    ),
    card("maelstrom_broken_arrow", "大漩涡 / 折箭的回响", "archer",
      side("大漩涡", { ap: 1, stamina: 2, mana: 2 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 2,
        desc: "法术：造成伤害并附加2回合「沉默」（无法使用术式）。"
      }),
      side("折箭的回响", { ap: 1, mana: 1 }, 1, "self", 0, {
        restore: { stamina: 0, mana: 0, custom: { moon_arrows: 1 } },
        desc: "准备技：消耗1法力生成1支「星/月矢」。"
      })
    ),
    card("moon_chant_lost_rain", "古道月吟·遗矢 / 落雨", "archer",
      side("古道月吟·遗矢", { ap: 0 }, 0, "self", 0, {
        desc: "初始携带3支「月矢」，月矢击中敌人时掉落在其脚下。"
      }),
      side("古道月吟·落雨", { ap: 1, mana: 3 }, 0, "tile", 4, {
        damage: 2,
        desc: "术式：向正前方射出三枚箭矢，在地面落下「月矢」并造成伤害。"
      }),
      false,
      [{ type: "custom_resource", resource: "moon_arrows", label: "月矢", start: 3, max: 5, regenPerTurn: 0 }]
    ),

    // ==================== 3. 战锤 / 长枪 (spear) ====================
    card("power_thrust_shield_break", "猛力突刺 / 破盾", "spear",
      side("猛力突刺", { ap: 1, stamina: 3 }, 0, "tile", 3, {
        damage: 4, chainTag: "thrust", canChainFrom: ["shield_break"],
        desc: "消耗3体力，直线突刺造成4点物伤。"
      }),
      side("破盾", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        requireEmptyTile: true, displacement: { mode: "blink", distance: 1 }, chainTag: "shield_break",
        desc: "消耗1体力，移动1格，后可接「猛力突刺」（要求体力消耗≥3）。"
      })
    ),
    card("halberd_sweep_hook", "挥戈 / 钩心", "spear",
      side("挥戈", { ap: 1, stamina: 3 }, 0, "tile", 2, {
        allowDiagonal: true, damage: 3, chainTag: "halberd",
        desc: "消耗3体力，横扫造成3点物伤。"
      }),
      side("钩心（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：造成伤害后回复1点体力，每2回合限1次。"
      })
    ),
    card("compensation_oath", "代偿 / 誓敌", "spear",
      side("代偿（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：体力归0时消耗1生命回复满体力（过2回合刷新）。"
      }),
      side("誓敌", { ap: 1, hp: 1 }, 1, "self", 0, {
        chainTag: "prep",
        desc: "准备技：消耗生命，本回合对敌方伤害上升消耗的数值；若造成伤害回复消耗的生命。"
      })
    ),
    card("skyfall_hostility", "天坠 / 敌意", "spear",
      side("天坠", { ap: 1, stamina: 4 }, 0, "tile", 3, {
        damage: 5, displacement: { mode: "blink", distance: 2 },
        desc: "消耗4体力，突刺造成3点物伤，随后下劈落地造成2点物伤。"
      }),
      side("敌意", { ap: 1, stamina: 1, mana: 1 }, 1, "tile", 4, {
        allowDiagonal: true,
        desc: "准备技：对指定敌人施加「恐惧」（下回合使其攻击额外失去1点体力与1点法力）。"
      })
    ),
    card("lance_charge_one_man_army", "拼枪 / 一骑当千", "spear",
      side("拼枪", { ap: 1, stamina: 3 }, 1, "tile", 5, {
        damage: 3, displacement: { mode: "blink", distance: 5 },
        desc: "消耗3体力（使用后3回合不可再用），直线突刺至场地边缘与首个角色拼枪。"
      }),
      side("一骑当千（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：当一次攻击击中多个单位时，体力、法力回满且血量+1。"
      })
    ),

    // ==================== 4. 魔导 / 术式 (mage) ====================
    card("mana_limit_mutual_burn", "法力极限 / 玉石俱焚", "mage",
      side("法力极限（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：消耗法力归0时，仅一次回复3点法力。"
      }),
      side("玉石俱焚", { ap: 1, mana: 5 }, 0, "tile", 2, {
        allowDiagonal: true, damage: 6,
        desc: "消耗所有法力，下回合结束时对范围内所有角色造成（消耗法力×2）的法伤。"
      })
    ),
    card("replay_overload_spell", "再现咒 / 过载咒", "mage",
      side("再现咒", { ap: 1, mana: 1 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 1,
        desc: "以相同速度再次释放上一次术式（仅造成1点法伤），再现咒无法再现。"
      }),
      side("过载咒", { ap: 1 }, 0, "self", 0, {
        restore: { stamina: 0, mana: 5 },
        desc: "无消耗，回复所有法力，但接下来4回合无法回复法力。"
      })
    ),
    card("illusion_surprise_trick", "幻象咒·惊奇 / 惊奇女士的小把戏", "mage",
      side("幻象咒·惊奇", { ap: 1, mana: 1 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 2,
        desc: "释放选择的「把戏」，配合惊奇女士的小把戏进行真假博弈。"
      }),
      side("惊奇女士的小把戏（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：开局宣言一个术式，释放时对手猜测真假（猜错受罚，猜对反噬）。"
      })
    ),
    card("frost_spell_ice_barrier", "寒冰 / 冰晶屏障", "mage",
      side("寒冰", { ap: 1, mana: 2 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 2,
        desc: "射出寒冰造成2点法伤(冰)并施加1层「寒冰」（>3层时无法移动，需1AP解冻）。"
      }),
      side("冰晶屏障", { ap: 1, mana: 2 }, 0, "self", 0, {
        desc: "生成冰盾抵挡3点伤害（无法抵挡火伤，不会自然消失）。"
      })
    ),
    card("vulnerable_tracking_spell", "易伤咒 / 追踪咒", "mage",
      side("易伤咒", { ap: 1, mana: 2 }, 0, "tile", 4, {
        allowDiagonal: true,
        desc: "选择1个敌人，其下回合受到的伤害+2（持续2回合，不叠加）。"
      }),
      side("追踪咒", { ap: 1, mana: 2 }, 0, "tile", 6, {
        allowDiagonal: true, damage: 2,
        desc: "发射追踪弹必定命中目标造成2点法伤（3回合冷却）。"
      })
    ),
    card("magic_missile_quick_cast", "魔弹咒 / 快速咏唱术", "mage",
      side("魔弹咒", { ap: 1, mana: 1 }, 0, "tile", 4, {
        allowDiagonal: true, damage: 1,
        desc: "向任意方向发射一枚魔弹造成1点法伤（至多弹射4次）。"
      }),
      side("快速咏唱术", { ap: 1, mana: 1 }, 1, "self", 0, {
        chainTag: "quick_cast",
        desc: "准备技：选择一张未施放的术式设为「接续」，下回合可无消耗接续释放。"
      })
    ),
    card("stars_miracle_great_wall", "群星尽头的奇迹 / 绵延万里的长城", "mage",
      side("群星尽头的奇迹", { ap: 1, stamina: 4 }, 0, "self", 0, {
        heal: 4,
        desc: "消耗4体力，回复4点生命。"
      }),
      side("绵延万里的长城", { ap: 1, stamina: 4 }, 0, "self", 0, {
        desc: "消耗4体力，给自己加4点护甲（护甲上限为血量2倍）。"
      })
    ),
    card("blink_arcane_blast", "闪烁咒 / 魔爆术", "mage",
      side("闪烁咒", { ap: 1, mana: 1 }, 2, "tile", 1, {
        requireEmptyTile: true, displacement: { mode: "blink", distance: 1 },
        desc: "回合开始瞬移至1格（每回合限1次）。"
      }),
      side("魔爆术", { ap: 1, mana: 2 }, 0, "tile", 1, {
        allowDiagonal: true, damage: 2, displacement: { mode: "push_target", distance: 1 },
        desc: "周围3×3引爆魔力，造成2点法伤并击退1格。"
      })
    ),
    card("fang_strike_empower", "牙击术 / 强能咒", "mage",
      side("牙击术", { ap: 1, mana: 2 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 2,
        desc: "发射利齿攻击，造成2点法伤。"
      }),
      side("强能咒", { ap: 1, mana: 1 }, 0, "self", 0, {
        chainTag: "empower",
        desc: "下一个术式伤害+1，消耗法力-1，速度+1。"
      })
    ),
    card("great_missile_gun_staff", "大魔弹咒 / 枪式法杖", "mage",
      side("大魔弹咒", { ap: 1, mana: 3 }, 0, "tile", 4, {
        allowDiagonal: true, damage: 3,
        desc: "发射巨大魔弹，造成3点法伤。"
      }),
      side("枪式法杖（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：近战术式伤害额外+1，使术式范围+1。"
      })
    ),
    card("fireball_inferno", "火球术 / 大地狱", "mage",
      side("火球术", { ap: 1, mana: 3 }, 0, "tile", 4, {
        allowDiagonal: true, damage: 3,
        desc: "发射火球造成3点法伤(火)，周围溅射1伤并附加1回合「灼烧」。"
      }),
      side("大地狱", { ap: 1, mana: 5 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 2,
        desc: "消耗5法力，3×3地面化为焦土，使目标进入「灼烧」每回合受2点法伤(火)。"
      })
    ),

    // ==================== 5. 刺客 / 冰霜 (ice) ====================
    card("stealth_shadow", "潜行 / 暗影", "ice",
      side("潜行", { ap: 1, stamina: 1 }, 1, "self", 0, {
        chainTag: "stealth",
        desc: "进入「潜行」状态（使用攻击技或被攻击时破除，可接行走/疾步）。"
      }),
      side("暗影（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：从潜行状态发起攻击时伤害+1；消耗1体力使对方无法闪避或格挡反击。"
      })
    ),
    card("godspeed_assassination", "神速 / 暗杀术", "ice",
      side("神速", { ap: 1, stamina: 2 }, 2, "tile", 3, {
        allowDiagonal: true, requireEmptyTile: true, displacement: { mode: "blink", distance: 3 },
        desc: "速2，消耗X体力移动X格（X≤3）。"
      }),
      side("暗杀术（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：「潜行」体力消耗+1，血量上限-1，可接「战技」。"
      })
    ),
    card("throat_slit_blackjack", "见血封喉 / 闷棍", "ice",
      side("见血封喉", { ap: 1, stamina: 2 }, 0, "tile", 1, {
        damage: 2, canChainFrom: ["stealth"],
        desc: "挥砍造成2点物伤，使对方进入「流血」状态（1血/回合）。"
      }),
      side("闷棍", { ap: 1, stamina: 1 }, 0, "tile", 1, {
        damage: 1, canChainFrom: ["stealth"],
        desc: "敲击造成1点物伤，使对方进入「眩晕」状态。"
      })
    ),
    card("ice_seal_ice_chains", "冰封 / 冰锁", "ice",
      side("冰封", { ap: 1, mana: 4 }, 0, "tile", 2, {
        allowDiagonal: true, damage: 3,
        desc: "对2格内施加3层「寒冰」，冰冻结束附加「寒冰层数」点法伤(冰)。"
      }),
      side("冰锁", { ap: 1, mana: 3 }, 0, "tile", 3, {
        damage: 1,
        desc: "释放2条冰锁（长度≤3，可穿过障碍），附加2层「寒冰」。"
      })
    ),
    card("ice_phase_ice_burst", "冰相 / 冰爆", "ice",
      side("冰相", { ap: 1, mana: 3 }, 2, "tile", 5, {
        allowDiagonal: true, displacement: { mode: "blink", distance: 5 },
        desc: "速2，对场上已冻结角色或冰块使用，将其放置于场上任意位置。"
      }),
      side("冰爆", { ap: 1, mana: 2 }, 0, "tile", 5, {
        allowDiagonal: true, damage: 2,
        desc: "场上被冻结角色失去1血，所有冰块爆炸对周围造成2点伤害。"
      })
    ),

    // ==================== 6. 替身 / 光系 (light) ====================
    card("substitute_paper_doll", "替身术 / 纸人替", "light",
      side("替身术", { ap: 1, mana: 1 }, 2, "self", 0, {
        desc: "速2，受大于1点伤害时抵消并向后瞬移1格（若成功下回合不可用）。"
      }),
      side("纸人替", { ap: 1, mana: 2 }, 0, "tile", 2, {
        requireEmptyTile: true,
        summon: { name: "纸人", hp: 2, duration: 3, endTurnDamageRange: 0, endTurnDamage: 0 },
        desc: "回合开始：在2格内生成1个2血纸人并移动1格，纸人存在时受击改为与纸人换位。"
      })
    ),
    card("push_light_mirror_light", "推推光 / 镜像光", "light",
      side("推推光", { ap: 1, mana: 1 }, 0, "tile", 3, {
        displacement: { mode: "push_target", distance: 2 },
        desc: "发射光束，使敌人向后推动2格。"
      }),
      side("镜像光", { ap: 1, mana: 1 }, 0, "tile", 2, {
        requireEmptyTile: true,
        summon: { name: "镜像", hp: 1, duration: 3, endTurnDamageRange: 0, endTurnDamage: 0 },
        desc: "在范围内产生1血的镜像分身。"
      })
    ),
    card("jam_light_reflect_light", "干扰光 / 反射光", "light",
      side("干扰光", { ap: 1, mana: 1 }, 2, "tile", 3, {
        damage: 0,
        desc: "速2，使敌人失去1法力、1体力，并打断其本回合行动！"
      }),
      side("反射光", { ap: 1, mana: 2 }, 0, "tile", 3, {
        desc: "发射光束使敌人致盲，下回合需消耗1AP才能攻击。"
      })
    ),
    card("chant_element_shield", "咏唱术 / 元素盾I", "light",
      side("咏唱术", { ap: 1, mana: 2 }, 0, "self", 0, {
        chainTag: "chant",
        desc: "下回合施放任意术式消耗法力-2，且造成伤害+1。"
      }),
      side("元素盾I", { ap: 1, mana: 1 }, 0, "self", 0, {
        restore: { stamina: 0, mana: 1 },
        desc: "获得1点元素护盾，抵挡1次攻击并回复1点法力。"
      })
    ),
    card("prison_light_thorn_chain", "禁锢光 / 荆棘铁索", "light",
      side("禁锢光", { ap: 1, mana: 1 }, 2, "tile", 3, {
        damage: 1,
        desc: "速2，对单一目标造成1伤并禁锢2回合。"
      }),
      side("荆棘铁索（被动）", { ap: 0 }, 0, "self", 0, {
        desc: "被动：使被禁锢的敌人受到伤害+1。"
      })
    ),
    card("shatter_light_chain_light", "崩断光 / 连续光", "light",
      side("崩断光", { ap: 1, mana: 3 }, 0, "tile", 4, {
        damage: 2,
        desc: "发射光束破坏1个障碍物，并对沿途敌人造成2点伤害。"
      }),
      side("连续光", { ap: 1, mana: 2 }, 0, "tile", 3, {
        allowDiagonal: true, damage: 1, chainTag: "chain_light", canChainFrom: ["chain_light"],
        desc: "造成1点法伤，可连续对下一个目标再释放1次。"
      })
    )
  ];

  global.GameData = global.GameData || {};
  global.GameData.SKILL_LIBRARY = SKILL_LIBRARY;
  global.GameData.SKILL_SCHEMA_DOC = SKILL_SCHEMA_DOC;
  global.GameData.SKILL_CATEGORIES = [
    { id: "all", label: "全部" },
    { id: "sword", label: "剑士/刀客" },
    { id: "archer", label: "弓箭/星月" },
    { id: "spear", label: "战锤/长枪" },
    { id: "mage", label: "魔导/术式" },
    { id: "ice", label: "刺客/冰霜" },
    { id: "light", label: "替身/光系" }
  ];
  global.GameData.getSkillById = function (id) {
    return SKILL_LIBRARY.find(s => s.id === id) || null;
  };
})(window);
