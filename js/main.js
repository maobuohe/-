/**
 * 主控制器：酒馆大厅（双桌联机 + 离线试炼）、开局构筑、4阶段对战、地图编辑器
 */
(function (global) {
  const { SKILL_LIBRARY, SKILL_SCHEMA_DOC, SKILL_CATEGORIES, getSkillById } = global.GameData;
  const { getAllMaps, saveCustomMap } = global.GameData;
  const { BASIC_MOVES, createUnit } = global.GameModels;
  const {
    createGameState,
    addLog,
    getValidMoveTargets,
    getValidSkillTargets,
    getRemainingBudget,
    canQueueMove,
    canQueueSkill,
    resolveFullTurn
  } = global.CombatEngine;
  const { planAIForUnit } = global.SimpleAI;
  const R = global.GameRenderer;
  const Net = global.NetClient;
  const Tut = global.GameTutorial;

  // --- App State ---
  let setupLoadouts = [
    { name: "冒险者 1", isAI: false, publicSkills: [], hiddenSkill: null },
    { name: "魔偶 2", isAI: true, publicSkills: [], hiddenSkill: null }
  ];
  let activeSetupPlayerIdx = 0;
  let activeSkillCategory = "all";

  // Online multi-table state
  let lobbyTables = [
    { id: "table-1", name: "Ⅰ号桌 · 幽暗地城", mapName: "标准竞技场 (7×7)", status: "LOBBY", turn: 0, seats: [{ occupied: false, name: "虚位以待", ready: false }, { occupied: false, name: "虚位以待", ready: false }] },
    { id: "table-2", name: "Ⅱ号桌 · 石柱迷阵", mapName: "石柱迷阵 (7×5)", status: "LOBBY", turn: 0, seats: [{ occupied: false, name: "虚位以待", ready: false }, { occupied: false, name: "虚位以待", ready: false }] }
  ];
  let onlineYou = { id: null, tableId: null, seatIdx: -1 };
  let onlineConfirmed = [false, false];

  let gameState = null;
  let pendingTool = null;
  let editorMap = null;
  let editorBrush = "floor";

  // --- Navigation ---
  function switchScreen(screenId) {
    document.querySelectorAll(".screen").forEach(s => s.classList.remove("active"));
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.remove("active"));
    document.getElementById(`screen-${screenId}`).classList.add("active");
    const navBtn = document.querySelector(`.nav-btn[data-screen="${screenId}"]`);
    if (navBtn) navBtn.classList.add("active");
  }

  document.querySelectorAll(".nav-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      if (!btn.disabled) switchScreen(btn.dataset.screen);
    });
  });

  // --- Lobby & Networking ---
  function renderLobbyTables() {
    const container = document.getElementById("tables-container");
    container.innerHTML = "";
    lobbyTables.forEach(t => {
      const isHere = onlineYou.tableId === t.id;
      const card = document.createElement("div");
      card.className = `table-card ${isHere ? "active-table" : ""}`;
      const statusLabel = t.status === "PLAYING" ? `激战中 · 第${t.turn}轮` : (t.status === "GAME_OVER" ? "已结束" : "等待整备");

      const seatsHtml = t.seats.map((s, idx) => `
        <div class="seat-row ${s.occupied ? "occupied" : ""}">
          <span>席位 ${idx + 1}：${s.name}</span>
          <span>${s.occupied ? (s.ready ? "✔ 已就绪" : "整备中") : "空席"}</span>
        </div>
      `).join("");

      card.innerHTML = `
        <div class="table-card-head">
          <span class="table-name">${t.name}</span>
          <span class="table-status ${t.status === "PLAYING" ? "playing" : ""}">${statusLabel}</span>
        </div>
        <div class="hint">沙盘：${t.mapName}</div>
        <div class="table-seats">${seatsHtml}</div>
        <div class="table-actions"></div>
      `;

      const actWrap = card.querySelector(".table-actions");
      if (!Net.isOnline()) {
        const b = document.createElement("button");
        b.className = "btn secondary full-width";
        b.disabled = true;
        b.textContent = "未连接服务器（请运行 node server.js）";
        actWrap.appendChild(b);
      } else if (isHere) {
        const bGo = document.createElement("button");
        bGo.className = "btn primary";
        bGo.style.marginRight = "6px";
        bGo.textContent = t.status === "PLAYING" ? "回到战棋沙盘" : "前往整备卡组";
        bGo.onclick = () => switchScreen(t.status === "PLAYING" ? "battle" : "setup");

        const bLeave = document.createElement("button");
        bLeave.className = "btn secondary";
        bLeave.textContent = "离席";
        bLeave.onclick = () => Net.send({ type: "LEAVE_TABLE" });
        actWrap.appendChild(bGo);
        actWrap.appendChild(bLeave);
      } else {
        const full = t.seats.every(s => s.occupied);
        const bJoin = document.createElement("button");
        bJoin.className = "btn primary full-width";
        bJoin.disabled = full || t.status === "PLAYING";
        bJoin.textContent = full ? "席位已满" : "入座该桌";
        bJoin.onclick = () => {
          Net.send({ type: "JOIN_TABLE", tableId: t.id });
          switchScreen("setup");
        };
        actWrap.appendChild(bJoin);
      }
      container.appendChild(card);
    });
  }

  document.getElementById("btn-save-nickname").addEventListener("click", () => {
    const nick = document.getElementById("player-nickname").value.trim() || "无名旅者";
    if (Net.isOnline()) {
      Net.send({ type: "SET_NAME", name: nick });
    }
    setupLoadouts[0].name = nick;
    renderSetupScreen();
  });

  document.querySelectorAll(".solo-mode-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      if (onlineYou.tableId && Net.isOnline()) {
        Net.send({ type: "LEAVE_TABLE" });
      }
      document.getElementById("setup-mode").value = btn.dataset.mode;
      syncSetupPlayersByMode();
      switchScreen("setup");
    });
  });

  Net.on("STATUS", ({ online, reason }) => {
    const pill = document.getElementById("net-status-pill");
    pill.textContent = reason;
    pill.classList.toggle("online", online);
    document.getElementById("lobby-online-hint").textContent = online
      ? "联机大厅已就绪：Ⅰ号桌与Ⅱ号桌可同时独立开战"
      : "当前为离线浏览（在项目目录执行 node server.js 后访问 http://localhost:3000 即可联机）";
    renderLobbyTables();
  });

  Net.on("LOBBY_STATE", msg => {
    lobbyTables = msg.tables;
    onlineYou = msg.you;
    renderLobbyTables();
    renderSetupScreen();
  });

  Net.on("TABLE_STATE", msg => {
    gameState = msg.state;
    gameState.plannerIndex = msg.seatIdx;
    onlineConfirmed = msg.confirmed || [false, false];
    document.getElementById("nav-battle-btn").disabled = false;
    pendingTool = null;
    switchScreen("battle");
    renderBattleScreen();

    if (gameState.phase === "GAME_OVER") {
      const text = gameState.winner === "DRAW"
        ? "所有冒险者同时倒下，本局判定为平局！"
        : `恭喜 ${gameState.units.find(u => u.id === gameState.winner).name} 成为最后存活者！`;
      showModal("战役终结", text, "", () => {});
    }
  });

  Net.on("ERROR", msg => alert(msg.message));

  // --- Setup Screen ---
  function syncSetupPlayersByMode() {
    const mode = document.getElementById("setup-mode").value;
    const nick = document.getElementById("player-nickname").value.trim() || "冒险者 1";
    if (mode === "pve") {
      setupLoadouts = [
        { name: nick, isAI: false, publicSkills: [], hiddenSkill: null },
        { name: "秘境魔偶", isAI: true, publicSkills: [], hiddenSkill: null }
      ];
    } else if (mode === "pvp2") {
      setupLoadouts = [
        { name: nick, isAI: false, publicSkills: [], hiddenSkill: null },
        { name: "冒险者 2", isAI: false, publicSkills: [], hiddenSkill: null }
      ];
    } else if (mode === "pve3") {
      setupLoadouts = [
        { name: nick, isAI: false, publicSkills: [], hiddenSkill: null },
        { name: "魔偶甲", isAI: true, publicSkills: [], hiddenSkill: null },
        { name: "魔偶乙", isAI: true, publicSkills: [], hiddenSkill: null }
      ];
    }
    activeSetupPlayerIdx = 0;
    setupLoadouts.forEach((_, idx) => autoFillLoadout(idx));
    renderSetupScreen();
  }

  function autoFillLoadout(pIdx) {
    const lo = setupLoadouts[pIdx];
    const normals = SKILL_LIBRARY.filter(s => !s.isAdvanced).map(s => s.id);
    const advs = SKILL_LIBRARY.filter(s => s.isAdvanced).map(s => s.id);
    const pool = [...normals];
    if (advs.length > 0) pool.push(advs[0]);
    pool.sort(() => Math.random() - 0.5);
    lo.publicSkills = pool.slice(0, 4);
    lo.hiddenSkill = pool[4] || normals[0];
  }

  function countAdvancedInLoadout(lo) {
    const all = [...lo.publicSkills, ...(lo.hiddenSkill ? [lo.hiddenSkill] : [])];
    return all.filter(id => {
      const sk = getSkillById(id);
      return sk && sk.isAdvanced;
    }).length;
  }

  function refreshMapDropdown() {
    const sel = document.getElementById("setup-map");
    const maps = getAllMaps();
    const prev = sel.value;
    sel.innerHTML = "";
    maps.forEach(m => {
      const opt = document.createElement("option");
      opt.value = m.id;
      opt.textContent = m.name;
      sel.appendChild(opt);
    });
    if (prev && maps.some(m => m.id === prev)) sel.value = prev;
    const chosen = maps.find(m => m.id === sel.value) || maps[0];
    R.renderMiniMap(document.getElementById("setup-map-preview"), chosen);
  }

  function renderSetupScreen() {
    const isOnlineTable = !!(onlineYou.tableId && Net.isOnline());
    const seatBanner = document.getElementById("online-seat-banner");
    const offlineModeRow = document.getElementById("offline-mode-row");
    const startBtn = document.getElementById("btn-start-match");

    if (isOnlineTable) {
      const t = lobbyTables.find(tb => tb.id === onlineYou.tableId);
      seatBanner.classList.remove("hidden");
      offlineModeRow.classList.add("hidden");
      if (t) {
        seatBanner.innerHTML = `<strong>联机桌位：${t.name}</strong>（你是席位 ${onlineYou.seatIdx + 1}）<br>对方状态：${t.seats[1 - onlineYou.seatIdx].occupied ? (t.seats[1 - onlineYou.seatIdx].ready ? "✔ 已锁定卡组" : "构筑中...") : "等待加入..."}`;
      }
      startBtn.textContent = "准备就绪（锁定卡组）▶";
      activeSetupPlayerIdx = 0;
    } else {
      seatBanner.classList.add("hidden");
      offlineModeRow.classList.remove("hidden");
      startBtn.textContent = "踏入沙盘 ▶";
    }

    // Player tabs
    const tabs = document.getElementById("setup-player-tabs");
    tabs.innerHTML = "";
    if (!isOnlineTable) {
      setupLoadouts.forEach((lo, idx) => {
        const b = document.createElement("button");
        b.className = `player-tab ${idx === activeSetupPlayerIdx ? "active" : ""}`;
        b.textContent = `${lo.name}${lo.isAI ? " (AI)" : ""}`;
        b.addEventListener("click", () => {
          activeSetupPlayerIdx = idx;
          renderSetupScreen();
        });
        tabs.appendChild(b);
      });
    }

    const lo = setupLoadouts[activeSetupPlayerIdx];
    const advCount = countAdvancedInLoadout(lo);
    document.getElementById("loadout-status").innerHTML = `
      <span>当前编辑：<strong>${isOnlineTable ? "你的联机卡组" : lo.name}</strong></span>
      <span>明牌 ${lo.publicSkills.length}/4 · 底牌 ${lo.hiddenSkill ? 1 : 0}/1 · 高级/EX ${advCount}/1</span>
    `;

    // Public slots
    const pubWrap = document.getElementById("public-slots");
    pubWrap.innerHTML = "";
    for (let i = 0; i < 4; i++) {
      const sid = lo.publicSkills[i];
      const sk = sid ? getSkillById(sid) : null;
      const div = document.createElement("div");
      div.className = `skill-slot ${sk ? "filled" : ""}`;
      div.innerHTML = sk
        ? `<div><strong>${sk.title}</strong></div><div class="hint">点击卸下</div>`
        : `<div class="hint">明牌槽 ${i + 1}</div><div class="hint">从下方典籍选择</div>`;
      if (sk) {
        div.addEventListener("click", () => {
          lo.publicSkills.splice(i, 1);
          renderSetupScreen();
        });
      }
      pubWrap.appendChild(div);
    }

    // Hidden slot
    const hidWrap = document.getElementById("hidden-slot");
    hidWrap.innerHTML = "";
    const hSk = lo.hiddenSkill ? getSkillById(lo.hiddenSkill) : null;
    const hDiv = document.createElement("div");
    hDiv.className = `skill-slot hidden-slot ${hSk ? "filled" : ""}`;
    hDiv.innerHTML = hSk
      ? `<div><strong>✦ ${hSk.title}</strong></div><div class="hint">点击卸下</div>`
      : `<div class="hint">底牌槽 (1)</div><div class="hint">待选</div>`;
    if (hSk) {
      hDiv.addEventListener("click", () => {
        lo.hiddenSkill = null;
        renderSetupScreen();
      });
    }
    hidWrap.appendChild(hDiv);

    // Category tabs
    const catWrap = document.getElementById("skill-category-tabs");
    catWrap.innerHTML = "";
    SKILL_CATEGORIES.forEach(cat => {
      const b = document.createElement("button");
      b.className = `cat-btn ${cat.id === activeSkillCategory ? "active" : ""}`;
      b.textContent = cat.label;
      b.addEventListener("click", () => {
        activeSkillCategory = cat.id;
        renderSetupScreen();
      });
      catWrap.appendChild(b);
    });

    // Library (Tarot cards)
    const libGrid = document.getElementById("skill-library-grid");
    libGrid.innerHTML = "";
    const chosenSet = new Set([...lo.publicSkills, ...(lo.hiddenSkill ? [lo.hiddenSkill] : [])]);
    const filteredSkills = activeSkillCategory === "all"
      ? SKILL_LIBRARY
      : SKILL_LIBRARY.filter(s => s.category === activeSkillCategory);

    filteredSkills.forEach(sk => {
      const isChosen = chosenSet.has(sk.id);
      const card = document.createElement("div");
      card.className = `skill-lib-card ${isChosen ? "selected" : ""}`;
      const catIcon = R.CATEGORY_SVGS[sk.category] || "";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
          <strong style="display:flex;align-items:center;gap:6px;">${catIcon} ${sk.title}</strong>
          ${sk.isAdvanced ? `<span class="badge adv">高级</span>` : ""}
        </div>
        <div class="card-side-box">
          <b>正·${sk.sideA.name}</b> (${R.formatCost(sk.sideA.cost)}, 速${sk.sideA.speed})<br>${sk.sideA.description}
        </div>
        <div class="card-side-box">
          <b>反·${sk.sideB.name}</b> (${R.formatCost(sk.sideB.cost)}, 速${sk.sideB.speed})<br>${sk.sideB.description}
        </div>
      `;
      card.addEventListener("click", () => {
        if (isChosen) return;
        if (sk.isAdvanced && advCount >= 1) {
          alert("5张卷轴中最多只能携带 1 张高级/EX 技能！");
          return;
        }
        if (lo.publicSkills.length < 4) {
          lo.publicSkills.push(sk.id);
        } else if (!lo.hiddenSkill) {
          lo.hiddenSkill = sk.id;
        } else {
          alert("5个槽位已满，请先点击上方槽位卸下一张卷轴。");
          return;
        }
        renderSetupScreen();
      });
      libGrid.appendChild(card);
    });
  }

  document.getElementById("setup-mode").addEventListener("change", syncSetupPlayersByMode);
  document.getElementById("setup-map").addEventListener("change", () => {
    refreshMapDropdown();
    if (onlineYou.tableId && Net.isOnline()) {
      const maps = getAllMaps();
      const chosen = maps.find(m => m.id === document.getElementById("setup-map").value);
      if (chosen) Net.send({ type: "SET_MAP", mapId: chosen.id, customMap: chosen });
    }
  });
  document.getElementById("btn-auto-fill").addEventListener("click", () => {
    autoFillLoadout(activeSetupPlayerIdx);
    renderSetupScreen();
  });

  // --- Start Match ---
  function findSpawns(map, count) {
    const spawns = [];
    for (let i = 1; i <= 4; i++) {
      const tag = `spawn${i}`;
      for (let y = 0; y < map.height; y++) {
        for (let x = 0; x < map.width; x++) {
          if (map.tiles[y][x] === tag) spawns.push({ x, y });
        }
      }
    }
    for (let y = 0; y < map.height && spawns.length < count; y++) {
      for (let x = 0; x < map.width && spawns.length < count; x++) {
        if (map.tiles[y][x] !== "wall" && !spawns.some(s => s.x === x && s.y === y)) {
          spawns.push({ x, y });
        }
      }
    }
    return spawns;
  }

  document.getElementById("btn-start-match").addEventListener("click", () => {
    if (onlineYou.tableId && Net.isOnline()) {
      const lo = setupLoadouts[0];
      if (lo.publicSkills.length !== 4 || !lo.hiddenSkill) {
        alert("必须选满 4 个明牌技能和 1 个底牌技能！");
        return;
      }
      Net.send({ type: "READY_LOADOUT", loadout: { publicSkills: lo.publicSkills, hiddenSkill: lo.hiddenSkill } });
      alert("已锁定卡组，等待同桌对手准备完毕后自动进入战棋沙盘！");
      return;
    }

    for (const lo of setupLoadouts) {
      if (lo.publicSkills.length !== 4 || !lo.hiddenSkill) {
        alert(`${lo.name} 必须选满 4 个明牌技能和 1 个底牌技能！`);
        return;
      }
    }
    const maps = getAllMaps();
    const map = maps.find(m => m.id === document.getElementById("setup-map").value) || maps[0];
    const spawns = findSpawns(map, setupLoadouts.length);

    const units = setupLoadouts.map((lo, idx) =>
      createUnit({
        id: `p${idx + 1}`,
        name: lo.name,
        isAI: lo.isAI,
        x: spawns[idx].x,
        y: spawns[idx].y,
        publicSkillIds: lo.publicSkills,
        hiddenSkillId: lo.hiddenSkill
      })
    );

    gameState = createGameState({
      mode: document.getElementById("setup-mode").value,
      map,
      units
    });
    addLog(gameState, `试炼开始！沙盘：${map.name}`, "phase");

    document.getElementById("nav-battle-btn").disabled = false;
    pendingTool = null;
    switchScreen("battle");
    beginPrepForCurrentPlanner();
  });

  // --- Battle Screen Logic ---
  function getCurrentPlanner() {
    if (!gameState) return null;
    return gameState.units[gameState.plannerIndex] || null;
  }

  function getProjectedPos(unit) {
    let pos = { x: unit.x, y: unit.y };
    unit.plannedActions.forEach(act => {
      if (act.kind === "move" || (act.kind === "skill" && act.tx !== undefined && act.isSelfMove)) {
        pos = { x: act.tx, y: act.ty };
      }
    });
    return pos;
  }

  function beginPrepForCurrentPlanner() {
    const u = getCurrentPlanner();
    if (!u) return;
    if (u.isAI) {
      planAIForUnit(gameState, u);
      advancePlannerOrResolveTurn();
      return;
    }
    pendingTool = null;
    renderBattleScreen();
  }

  function advancePlannerOrResolveTurn() {
    if (gameState.mode === "online2p" && Net.isOnline()) {
      const p = getCurrentPlanner();
      if (!p) return;
      Net.send({
        type: "SUBMIT_TURN",
        plannedActions: p.plannedActions,
        plannedSwap: p.plannedSwap
      });
      return;
    }

    let next = gameState.plannerIndex + 1;
    while (next < gameState.units.length && !gameState.units[next].alive) {
      next++;
    }
    if (next < gameState.units.length) {
      gameState.plannerIndex = next;
      const nextUnit = gameState.units[next];
      if (!nextUnit.isAI) {
        showModal(
          "秘密选牌交接",
          `请将操作交给【${nextUnit.name}】规划第 ${gameState.turn} 轮行动（上一位冒险者的指令已隐藏）。`,
          "",
          () => beginPrepForCurrentPlanner()
        );
      } else {
        beginPrepForCurrentPlanner();
      }
    } else {
      resolveFullTurn(gameState);
      renderBattleScreen();

      if (gameState.phase === "GAME_OVER") {
        const msg = gameState.winner === "DRAW"
          ? "所有冒险者同时倒下，本局判定为平局！"
          : `恭喜 ${gameState.units.find(u => u.id === gameState.winner).name} 获胜！`;
        showModal("战役终结", msg, "", () => {});
      } else {
        beginPrepForCurrentPlanner();
      }
    }
  }

  function renderBattleScreen() {
    if (!gameState) return;
    const planner = getCurrentPlanner();
    const isOnlineWait = gameState.mode === "online2p" && onlineConfirmed[gameState.plannerIndex];

    document.getElementById("ui-turn").textContent = gameState.turn;
    document.querySelectorAll("#ui-phase-steps span").forEach(sp => {
      sp.classList.toggle("active", sp.dataset.phase === gameState.phase);
    });

    R.renderUnitsHUD(document.getElementById("units-hud"), gameState, planner ? planner.id : null);
    R.renderCombatLog(document.getElementById("combat-log"), gameState.logs);

    let highlights = { kind: null, cells: [] };
    if (planner && !planner.isAI && !isOnlineWait && pendingTool) {
      const fromPos = getProjectedPos(planner);
      if (pendingTool.kind === "move") {
        highlights = {
          kind: "move",
          cells: getValidMoveTargets(gameState, planner, pendingTool.moveId, fromPos)
        };
      } else if (pendingTool.kind === "skill") {
        highlights = {
          kind: "attack",
          cells: getValidSkillTargets(gameState, planner, pendingTool.sideObj, fromPos)
        };
      }
    }

    R.renderBoard(document.getElementById("battle-board"), gameState, highlights, (x, y) => {
      if (!planner || planner.isAI || isOnlineWait || gameState.phase !== "PREP" || !pendingTool) return;
      const isValid = highlights.cells.some(c => c.x === x && c.y === y);
      if (!isValid) return;

      if (pendingTool.kind === "move") {
        const mv = BASIC_MOVES[pendingTool.moveId];
        planner.plannedActions.push({
          kind: "move",
          moveId: pendingTool.moveId,
          name: mv.name,
          speed: mv.speed,
          apPaid: mv.apCost,
          tx: x,
          ty: y
        });
      } else if (pendingTool.kind === "skill") {
        const { skillId, side, sideObj, check } = pendingTool;
        planner.plannedActions.push({
          kind: "skill",
          skillId,
          side,
          name: sideObj.name,
          speed: sideObj.speed,
          apPaid: check.apPaid,
          isChained: check.isChained,
          isSelfMove: !!(sideObj.displacement && sideObj.displacement.mode === "blink"),
          hpCost: sideObj.cost?.hp || 0,
          staminaCost: sideObj.cost?.stamina || 0,
          manaCost: sideObj.cost?.mana || 0,
          customCost: sideObj.cost?.custom || {},
          chainTag: sideObj.chainTag || null,
          tx: x,
          ty: y
        });
      }
      pendingTool = null;
      renderBattleScreen();
    });

    if (!planner || planner.isAI) return;
    const budget = getRemainingBudget(planner);
    document.getElementById("active-planner-label").textContent = isOnlineWait
      ? `已锁定指令，等待同桌对手出牌...`
      : `秘密整备：${planner.name}（剩余 AP: ${budget.ap} | 体: ${budget.stamina} | 法: ${budget.mana}）`;

    document.getElementById("targeting-hint").textContent = isOnlineWait
      ? "双方确认后将同时掀牌结算"
      : (pendingTool
        ? `请在沙盘高亮格中选择【${pendingTool.kind === "move" ? BASIC_MOVES[pendingTool.moveId].name : pendingTool.sideObj.name}】的目标`
        : "选择基础机动或双面卷轴进行规划");

    if (Tut) Tut.updateBattleTip(gameState, planner, pendingTool, isOnlineWait);

    document.querySelectorAll("#basic-move-buttons .move-btn").forEach(btn => {
      const moveId = btn.dataset.move;
      const chk = canQueueMove(planner, moveId);
      btn.disabled = isOnlineWait || !chk.ok;
      btn.classList.toggle("active", pendingTool && pendingTool.kind === "move" && pendingTool.moveId === moveId);
      btn.onclick = () => {
        pendingTool = { kind: "move", moveId };
        renderBattleScreen();
      };
    });

    const swapBtn = document.getElementById("btn-hidden-swap");
    swapBtn.disabled = isOnlineWait || planner.hiddenSwapUsed || !!planner.plannedSwap;
    swapBtn.textContent = planner.hiddenSwapUsed
      ? "底牌替换已用"
      : (planner.plannedSwap ? `已预约替换槽${planner.plannedSwap.replaceSlotIndex + 1}` : "✦ 预约底牌替换");

    document.getElementById("btn-confirm-plan").disabled = isOnlineWait;
    document.getElementById("btn-clear-queue").disabled = isOnlineWait;

    const skillsList = document.getElementById("battle-skills-list");
    skillsList.innerHTML = "";
    planner.publicSkills.forEach((sid, idx) => {
      const sk = getSkillById(sid);
      if (!sk) return;
      const card = document.createElement("div");
      card.className = "dual-skill-card";
      card.innerHTML = `
        <div class="dual-card-head">
          <span>${idx + 1}. ${sk.title}</span>
          ${sk.isAdvanced ? `<span class="badge adv">高级</span>` : ""}
        </div>
        <div class="sides-pair"></div>
      `;
      const pair = card.querySelector(".sides-pair");
      ["sideA", "sideB"].forEach(sideKey => {
        const sideObj = sk[sideKey];
        const chk = canQueueSkill(planner, sideObj);
        const btn = document.createElement("button");
        btn.className = "side-btn";
        btn.disabled = isOnlineWait || !chk.ok;
        btn.title = chk.ok ? sideObj.description : chk.reason;
        btn.innerHTML = `
          <div class="s-name">${sideKey === "sideA" ? "正" : "反"}·${sideObj.name} ${chk.isChained ? '<span class="badge combo">连携</span>' : ""}</div>
          <div class="s-cost">${R.formatCost(sideObj.cost)} · 速${sideObj.speed}</div>
        `;
        btn.addEventListener("click", () => {
          if (sideObj.targetType === "self") {
            planner.plannedActions.push({
              kind: "skill",
              skillId: sid,
              side: sideKey,
              name: sideObj.name,
              speed: sideObj.speed,
              apPaid: chk.apPaid,
              isChained: chk.isChained,
              hpCost: sideObj.cost?.hp || 0,
              staminaCost: sideObj.cost?.stamina || 0,
              manaCost: sideObj.cost?.mana || 0,
              customCost: sideObj.cost?.custom || {},
              chainTag: sideObj.chainTag || null,
              tx: planner.x,
              ty: planner.y
            });
            pendingTool = null;
            renderBattleScreen();
          } else {
            pendingTool = { kind: "skill", skillId: sid, side: sideKey, sideObj, check: chk };
            renderBattleScreen();
          }
        });
        pair.appendChild(btn);
      });
      skillsList.appendChild(card);
    });

    if (planner.hiddenSkill && planner.hiddenSkill !== "__HIDDEN__" && !planner.hiddenSwapUsed) {
      const hSk = getSkillById(planner.hiddenSkill);
      if (hSk) {
        const hCard = document.createElement("div");
        hCard.className = "dual-skill-card hidden-card";
        hCard.innerHTML = `
          <div class="dual-card-head"><span>✦ 暗置底牌：${hSk.title}</span><span class="hint">未翻面</span></div>
          <div class="hint">点击右上角“预约底牌替换”可在进入交锋时翻面替换1个明牌槽。</div>
        `;
        skillsList.appendChild(hCard);
      }
    }

    const qWrap = document.getElementById("action-queue");
    qWrap.innerHTML = planner.plannedActions.length === 0
      ? `<div class="hint">本轮暂未安排行动（将直接结束整备）</div>`
      : "";
    planner.plannedActions.forEach((act, i) => {
      const item = document.createElement("div");
      item.className = "queue-item";
      item.innerHTML = `
        <span>${i + 1}. <b>${act.name}</b> [速${act.speed}] ${act.isChained ? "🔗连携" : ""} → (${act.tx},${act.ty})</span>
        <span>${act.apPaid}AP</span>
      `;
      qWrap.appendChild(item);
    });
  }

  document.getElementById("btn-clear-queue").addEventListener("click", () => {
    const p = getCurrentPlanner();
    if (!p) return;
    p.plannedActions = [];
    p.plannedSwap = null;
    pendingTool = null;
    renderBattleScreen();
  });

  document.getElementById("btn-confirm-plan").addEventListener("click", () => {
    if (!gameState || gameState.phase !== "PREP") return;
    advancePlannerOrResolveTurn();
  });

  document.getElementById("btn-hidden-swap").addEventListener("click", () => {
    const p = getCurrentPlanner();
    if (!p || p.hiddenSwapUsed) return;
    const extra = document.getElementById("modal-extra");
    extra.innerHTML = "";
    p.publicSkills.forEach((sid, idx) => {
      const sk = getSkillById(sid);
      const b = document.createElement("button");
      b.className = "btn secondary full-width";
      b.style.marginBottom = "6px";
      b.textContent = `替换明牌槽 ${idx + 1}：${sk.title}`;
      b.addEventListener("click", () => {
        p.plannedSwap = { replaceSlotIndex: idx };
        closeModal();
        renderBattleScreen();
      });
      extra.appendChild(b);
    });
    const hSk = getSkillById(p.hiddenSkill);
    showModal(
      "预约底牌翻面替换",
      `进入交锋阶段时，将翻开【${hSk ? hSk.title : "底牌"}】并永久替换下方选中的明牌槽（全局限 1 次）：`,
      null,
      null,
      true
    );
  });

  // --- Modal Helper ---
  let modalConfirmCb = null;
  function showModal(title, body, extraHtml, onConfirm, hideDefaultBtn = false) {
    document.getElementById("modal-title").textContent = title;
    document.getElementById("modal-body").textContent = body;
    if (extraHtml !== null) document.getElementById("modal-extra").innerHTML = extraHtml || "";
    const btn = document.getElementById("modal-confirm");
    btn.style.display = hideDefaultBtn ? "none" : "inline-block";
    modalConfirmCb = onConfirm;
    document.getElementById("modal-overlay").classList.remove("hidden");
  }
  function closeModal() {
    document.getElementById("modal-overlay").classList.add("hidden");
  }
  document.getElementById("modal-confirm").addEventListener("click", () => {
    closeModal();
    if (modalConfirmCb) modalConfirmCb();
  });

  // --- Map Editor ---
  function initEditorMap(w = 7, h = 7) {
    const tiles = Array.from({ length: h }, () => Array.from({ length: w }, () => "floor"));
    tiles[1][1] = "spawn1";
    tiles[h - 2][w - 2] = "spawn2";
    editorMap = {
      id: `custom_${Date.now()}`,
      name: document.getElementById("editor-name").value || "幽暗竞技场",
      width: w,
      height: h,
      tiles
    };
    renderEditorBoard();
  }

  function renderEditorBoard() {
    const board = document.getElementById("editor-board");
    board.innerHTML = "";
    board.style.gridTemplateColumns = `repeat(${editorMap.width}, 54px)`;
    for (let y = 0; y < editorMap.height; y++) {
      for (let x = 0; x < editorMap.width; x++) {
        const t = editorMap.tiles[y][x];
        const cell = document.createElement("div");
        cell.className = `board-cell ${t}`;
        cell.style.width = "54px";
        cell.style.height = "54px";
        cell.innerHTML = `<span class="cell-coord">${x},${y}</span><span class="cell-terrain-icon" style="font-size:16px">${R.TERRAIN_ICONS[t] || ""}</span>`;
        cell.addEventListener("click", () => {
          editorMap.tiles[y][x] = editorBrush;
          renderEditorBoard();
        });
        board.appendChild(cell);
      }
    }
  }

  document.querySelectorAll("#editor-brushes .brush-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      document.querySelectorAll("#editor-brushes .brush-btn").forEach(b => b.classList.remove("active"));
      btn.classList.add("active");
      editorBrush = btn.dataset.tile;
    });
  });

  document.getElementById("btn-editor-resize").addEventListener("click", () => {
    const w = Math.max(5, Math.min(12, parseInt(document.getElementById("editor-width").value, 10) || 7));
    const h = Math.max(5, Math.min(12, parseInt(document.getElementById("editor-height").value, 10) || 7));
    initEditorMap(w, h);
  });

  document.getElementById("btn-editor-save").addEventListener("click", () => {
    editorMap.name = document.getElementById("editor-name").value.trim() || "自定义沙盘";
    saveCustomMap(editorMap);
    refreshMapDropdown();
    alert(`沙盘【${editorMap.name}】已保存至地城库！`);
  });

  document.getElementById("btn-editor-export").addEventListener("click", () => {
    editorMap.name = document.getElementById("editor-name").value.trim() || "自定义沙盘";
    document.getElementById("editor-json").value = JSON.stringify(editorMap, null, 2);
  });

  document.getElementById("btn-editor-import").addEventListener("click", () => {
    try {
      const parsed = JSON.parse(document.getElementById("editor-json").value);
      if (!parsed.width || !parsed.height || !Array.isArray(parsed.tiles)) throw new Error("格式无效");
      editorMap = parsed;
      document.getElementById("editor-name").value = parsed.name || "导入沙盘";
      document.getElementById("editor-width").value = parsed.width;
      document.getElementById("editor-height").value = parsed.height;
      renderEditorBoard();
    } catch (e) {
      alert("JSON 格式错误：" + e.message);
    }
  });

  // --- Tutorial Starter Match ---
  function launchTutorialMatch() {
    if (onlineYou.tableId && Net.isOnline()) {
      Net.send({ type: "LEAVE_TABLE" });
    }
    const maps = getAllMaps();
    const map = maps[0];
    const spawns = findSpawns(map, 2);
    const nick = document.getElementById("player-nickname").value.trim() || "见习冒险者";

    const p1 = createUnit({
      id: "p1",
      name: nick,
      isAI: false,
      x: spawns[0].x,
      y: spawns[0].y,
      publicSkillIds: ["cross_slash", "upper_crescent", "ranger_passive_shoot", "magic_missile_quick_cast"],
      hiddenSkillId: "ex_duel_treasure"
    });
    const p2 = createUnit({
      id: "p2",
      name: "教学木桩魔偶",
      isAI: true,
      x: spawns[1].x,
      y: spawns[1].y,
      publicSkillIds: ["chop_weave_sword", "thrust_cloud_step", "fang_strike_empower", "pure_heart_refine"],
      hiddenSkillId: "halberd_sweep_hook"
    });

    gameState = createGameState({ mode: "pve", map, units: [p1, p2] });
    addLog(gameState, "教学演练开始！已为你配备连携技（十字斩/上挑斩）、游侠箭矢与【高级】底牌。", "phase");

    const bar = document.getElementById("battle-guide-bar");
    if (bar) {
      bar.dataset.dismissed = "0";
      bar.classList.remove("hidden");
    }

    document.getElementById("nav-battle-btn").disabled = false;
    pendingTool = null;
    switchScreen("battle");
    beginPrepForCurrentPlanner();
  }

  document.getElementById("btn-start-tutorial-match").addEventListener("click", launchTutorialMatch);

  // --- Init ---
  document.getElementById("codex-schema").textContent = SKILL_SCHEMA_DOC;
  refreshMapDropdown();
  syncSetupPlayersByMode();
  initEditorMap(7, 7);
  renderLobbyTables();
  Net.connect();
  if (Tut) Tut.init(launchTutorialMatch);
})(window);
