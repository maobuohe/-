/**
 * 新手引导模块：5步交互式教学弹窗 + 实战教学局预设 + 战斗上下文提示条
 */
(function (global) {
  const SEEN_KEY = "dual_tactical_tutorial_seen_v1";

  const STEPS = [
    {
      title: "Ⅰ. 欢迎来到幽暗秘境 · 双面战棋",
      body: `
        <p>这是一款<strong>盲选先攻</strong>的淘汰制战术战棋：最后存活的冒险者获胜，若同时倒下则判定为平局。</p>
        <div class="tutorial-grid">
          <div class="tut-box">
            <div class="tut-box-title">两桌并行联机</div>
            <div>通过 <code>node server.js</code> 启动后，可在大厅入座 Ⅰ号桌 / Ⅱ号桌，与朋友隐秘选牌对战。</div>
          </div>
          <div class="tut-box">
            <div class="tut-box-title">单人试炼 / 本地热座</div>
            <div>离线时也可直接挑战 AI，或与朋友同屏切换隐私遮罩对战。</div>
          </div>
        </div>
      `
    },
    {
      title: "Ⅱ. 技能构筑：4 明牌 + 1 暗置底牌",
      body: `
        <p>每局开始前从典籍中挑选 <strong>5 张双面卷轴</strong>（5 张内最多带 <strong>1 张高级/EX</strong> 技能）：</p>
        <div class="tutorial-grid">
          <div class="tut-box">
            <div class="tut-box-title">双面卷轴（正 / 反）</div>
            <div>每张卡捆绑两个不同效果与消耗的技能，战斗中可根据局势自由选择释放正面或反面。</div>
          </div>
          <div class="tut-box">
            <div class="tut-box-title">暗置底牌翻面替换</div>
            <div>第 5 张卡对对手隐藏。进入交锋阶段前可预约翻面，永久替换 1 个明牌槽（<strong>全局限 1 次</strong>）。</div>
          </div>
        </div>
      `
    },
    {
      title: "Ⅲ. 四阶段回合与先攻速度",
      body: `
        <p>每一轮按固定四阶段推进：<strong>1.整备 → 2.轮始 → 3.交锋 → 4.轮末</strong>。</p>
        <div class="tutorial-grid">
          <div class="tut-box">
            <div class="tut-box-title">秘密规划，同时掀牌</div>
            <div>整备阶段选择的行动对所有人保密；双方锁定后进入交锋阶段同时翻牌结算。</div>
          </div>
          <div class="tut-box">
            <div class="tut-box-title">速度决定出手顺序</div>
            <div>行动的<strong>先攻速度（速）越大越优先结算</strong>。例如「疾步（速2）」会先于普通攻击（速0）移动。</div>
          </div>
        </div>
      `
    },
    {
      title: "Ⅳ. 基础机动与碰撞法则",
      body: `
        <p>每位冒险者每轮拥有 <strong>1 点行动点（AP）</strong>，且自带三种不占卡槽的移动能力：</p>
        <div class="tutorial-grid">
          <div class="tut-box">
            <div class="tut-box-title">行走 / 疾步 / 大跳</div>
            <div>
              • <b>行走</b>：0 AP，速 0，十字 1 格<br>
              • <b>疾步</b>：1 AP，速 2，十字 1 格<br>
              • <b>大跳</b>：1 AP，速 0，十字 2 格或斜 1 格，<strong>可越过障碍墙</strong>
            </div>
          </div>
          <div class="tut-box">
            <div class="tut-box-title">碰撞扣血机制</div>
            <div>移动或被击退时，撞到岩石壁障或与其他单位相撞，<strong>每次碰撞扣 1 点血量</strong>！</div>
          </div>
        </div>
      `
    },
    {
      title: "Ⅴ. 资源枯竭、连携技与特殊资源",
      body: `
        <p>所有冒险者上限相同：<strong>生命 7 ｜ 体力 5 ｜ 法力 5</strong>（每轮开始自动回复 1 点法力）。</p>
        <div class="tutorial-grid">
          <div class="tut-box">
            <div class="tut-box-title">体力 / 法力枯竭</div>
            <div>体力或法力归 <strong>0</strong> 后立刻进入对应枯竭状态，<strong>2 回合内无法回复</strong>该资源！</div>
          </div>
          <div class="tut-box">
            <div class="tut-box-title">连携技（🔗）与箭矢</div>
            <div>部分技能打出后可紧接下一类技能（带 <b>连携</b> 标记时免 AP）；携带游侠等技能还能获取「箭矢/月矢」等特殊资源。</div>
          </div>
        </div>
      `
    }
  ];

  let currentStep = 0;
  let onLaunchPractice = null;

  function renderStep() {
    const step = STEPS[currentStep];
    document.getElementById("tut-step-badge").textContent = `第 ${currentStep + 1} / ${STEPS.length} 步`;
    document.getElementById("tut-title").textContent = step.title;
    document.getElementById("tut-body").innerHTML = step.body;

    document.getElementById("tut-prev").disabled = currentStep === 0;
    document.getElementById("tut-next").textContent = currentStep === STEPS.length - 1 ? "完成引导" : "下一步";

    const dots = document.getElementById("tut-dots");
    dots.innerHTML = "";
    STEPS.forEach((_, idx) => {
      const d = document.createElement("span");
      d.className = `tut-dot ${idx === currentStep ? "active" : ""}`;
      d.addEventListener("click", () => {
        currentStep = idx;
        renderStep();
      });
      dots.appendChild(d);
    });
  }

  function open(stepIdx = 0) {
    currentStep = stepIdx;
    renderStep();
    document.getElementById("tutorial-overlay").classList.remove("hidden");
  }

  function close() {
    document.getElementById("tutorial-overlay").classList.add("hidden");
    try { localStorage.setItem(SEEN_KEY, "1"); } catch (e) {}
  }

  function updateBattleTip(state, planner, pendingTool, isOnlineWait) {
    const bar = document.getElementById("battle-guide-bar");
    const txt = document.getElementById("battle-guide-text");
    if (!bar || bar.dataset.dismissed === "1" || !state || !planner) return;

    if (isOnlineWait) {
      txt.innerHTML = `<strong>等待对手：</strong>你已锁定秘密指令，待同桌冒险者确认后将同时掀牌结算。`;
      return;
    }
    if (pendingTool) {
      const name = pendingTool.kind === "move"
        ? global.GameModels.BASIC_MOVES[pendingTool.moveId].name
        : pendingTool.sideObj.name;
      txt.innerHTML = `<strong>选择目标：</strong>点击棋盘上的高亮格即可将【${name}】加入本轮秘密序列（可先「行走」0AP 再接攻击）。`;
      return;
    }
    if (planner.staminaExhaustTurns > 0 || planner.manaExhaustTurns > 0) {
      txt.innerHTML = `<strong>⚠️ 枯竭警告：</strong>当前处于资源枯竭状态（2回合内无法回复对应体力/法力），建议暂时使用 0AP 行走或无消耗技能过渡。`;
      return;
    }
    if (state.turn === 1 && planner.plannedActions.length === 0) {
      txt.innerHTML = `<strong>第 1 轮提示：</strong>可以先点「行走（0AP）」调整站位，再选一张 1AP 技能；若触发「🔗连携」还能额外紧接一招！`;
      return;
    }
    if (planner.plannedActions.length > 0 && !planner.hiddenSwapUsed) {
      txt.innerHTML = `<strong>已排入序列：</strong>可点右上「✦ 预约底牌替换」在本轮交锋时翻出暗置底牌，或直接点右下「锁定指令」开战。`;
      return;
    }
    txt.innerHTML = `<strong>整备指引：</strong>每轮拥有 1 AP（行走 0 AP）。注意对方位置与「先攻速度」，预判走位再出招！`;
  }

  function init(launchPracticeCb) {
    onLaunchPractice = launchPracticeCb;

    document.getElementById("btn-open-tutorial").addEventListener("click", () => open(0));
    document.getElementById("tut-close").addEventListener("click", close);
    document.getElementById("tut-prev").addEventListener("click", () => {
      if (currentStep > 0) { currentStep--; renderStep(); }
    });
    document.getElementById("tut-next").addEventListener("click", () => {
      if (currentStep < STEPS.length - 1) {
        currentStep++;
        renderStep();
      } else {
        close();
      }
    });
    document.getElementById("tut-practice").addEventListener("click", () => {
      close();
      if (onLaunchPractice) onLaunchPractice();
    });

    document.querySelectorAll("[data-dismiss-tip]").forEach(btn => {
      btn.addEventListener("click", () => {
        const bar = btn.closest(".guide-tip-bar");
        if (bar) {
          bar.dataset.dismissed = "1";
          bar.classList.add("hidden");
        }
      });
    });

    // 首次打开自动展示一次引导
    let seen = false;
    try { seen = localStorage.getItem(SEEN_KEY) === "1"; } catch (e) {}
    if (!seen) {
      open(0);
    }
  }

  global.GameTutorial = {
    init,
    open,
    close,
    updateBattleTip
  };
})(window);
