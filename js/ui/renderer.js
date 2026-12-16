/**
 * 界面渲染模块：开局构筑、战斗棋盘、单位HUD、地图编辑器
 */
(function (global) {
  const CATEGORY_SVGS = {
    sword: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#c2a46b" stroke-width="1.8"><path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/></svg>`,
    archer: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7ac49d" stroke-width="1.8"><path d="M4 20L20 4"/><path d="M15 4h5v5"/><path d="M4 15c2-5 7-9 11-11"/></svg>`,
    spear: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#dfb17a" stroke-width="1.8"><path d="M12 2v20"/><path d="M9 7l3-5 3 5z"/></svg>`,
    mage: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#92b6e3" stroke-width="1.8"><polygon points="12 2 15 9 22 9 16.5 14 18.5 21 12 17 5.5 21 7.5 14 2 9 9 9"/></svg>`,
    ice: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#8ad1d1" stroke-width="1.8"><path d="M12 2v20M2 12h20M5 5l14 14M19 5L5 19"/></svg>`,
    light: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#e5c687" stroke-width="1.8"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/></svg>`
  };

  const UNIT_CRESTS = [
    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l6 4v5c0 4.5-6 8-6 8s-6-3.5-6-8V7l6-4z"/></svg>`,
    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12,3 19,12 12,21 5,12"/></svg>`,
    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/></svg>`,
    `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="12,3 20,19 4,19"/></svg>`
  ];

  const TERRAIN_ICONS = {
    floor: "",
    wall: "❖",
    hazard: "🜂",
    mud: "≈",
    spawn1: "Ⅰ",
    spawn2: "Ⅱ",
    spawn3: "Ⅲ",
    spawn4: "Ⅳ"
  };

  function formatCost(cost) {
    if (!cost) return "0消耗";
    const parts = [];
    if (cost.ap) parts.push(`${cost.ap}AP`);
    if (cost.hp) parts.push(`${cost.hp}血`);
    if (cost.stamina) parts.push(`${cost.stamina}体`);
    if (cost.mana) parts.push(`${cost.mana}法`);
    if (cost.custom) {
      Object.entries(cost.custom).forEach(([k, v]) => parts.push(`${v}${k}`));
    }
    return parts.length ? parts.join(" · ") : "0消耗";
  }

  function renderMiniMap(container, map) {
    container.innerHTML = "";
    container.style.gridTemplateColumns = `repeat(${map.width}, 14px)`;
    const colorMap = {
      floor: "#1b2433",
      wall: "#475569",
      hazard: "#991b1b",
      mud: "#0369a1",
      spawn1: "#2563eb",
      spawn2: "#dc2626",
      spawn3: "#d97706",
      spawn4: "#059669"
    };
    map.tiles.forEach(row => {
      row.forEach(cell => {
        const div = document.createElement("div");
        div.className = "mini-cell";
        div.style.background = colorMap[cell] || "#1b2433";
        container.appendChild(div);
      });
    });
  }

  function renderBoard(container, state, highlights, onCellClick) {
    container.innerHTML = "";
    container.style.gridTemplateColumns = `repeat(${state.map.width}, 58px)`;

    const hlMap = new Map();
    (highlights.cells || []).forEach(c => hlMap.set(`${c.x},${c.y}`, highlights.kind));

    for (let y = 0; y < state.map.height; y++) {
      for (let x = 0; x < state.map.width; x++) {
        const terrain = state.map.tiles[y][x];
        const cell = document.createElement("div");
        cell.className = `board-cell ${terrain}`;
        const hl = hlMap.get(`${x},${y}`);
        if (hl === "move") cell.classList.add("highlight-move");
        if (hl === "attack") cell.classList.add("highlight-attack");

        const coord = document.createElement("span");
        coord.className = "cell-coord";
        coord.textContent = `${x},${y}`;
        cell.appendChild(coord);

        if (TERRAIN_ICONS[terrain]) {
          const icon = document.createElement("span");
          icon.className = "cell-terrain-icon";
          icon.textContent = TERRAIN_ICONS[terrain];
          cell.appendChild(icon);
        }

        const unitIdx = state.units.findIndex(u => u.alive && u.x === x && u.y === y);
        if (unitIdx >= 0) {
          const u = state.units[unitIdx];
          const tok = document.createElement("div");
          tok.className = `token p${unitIdx}`;
          tok.title = `${u.name} (HP ${u.hp}/${u.maxHp})`;
          tok.innerHTML = `${UNIT_CRESTS[unitIdx % 4]}<div class="token-hp">${u.hp}♥</div>`;
          cell.appendChild(tok);
        } else {
          const sum = state.summons.find(s => s.hp > 0 && s.x === x && s.y === y);
          if (sum) {
            const tok = document.createElement("div");
            tok.className = "token summon";
            tok.innerHTML = `<div>${sum.name.slice(0, 1)}</div><div class="token-hp">${sum.hp}♥</div>`;
            cell.appendChild(tok);
          }
        }

        cell.addEventListener("click", () => onCellClick(x, y));
        container.appendChild(cell);
      }
    }
  }

  function renderUnitsHUD(container, state, currentPlannerId) {
    container.innerHTML = "";
    state.units.forEach((u, idx) => {
      const card = document.createElement("div");
      card.className = `unit-card ${u.alive ? "" : "dead"} ${u.id === currentPlannerId ? "active-turn" : ""}`;

      const customPills = Object.entries(u.customResources).map(
        ([, r]) => `<span class="tag-pill">${r.label}: ${r.current}/${r.max}</span>`
      ).join("");

      const exhaustPills = [
        u.staminaExhaustTurns > 0 ? `<span class="badge exhaust">体力枯竭(${u.staminaExhaustTurns})</span>` : "",
        u.manaExhaustTurns > 0 ? `<span class="badge exhaust">法力枯竭(${u.manaExhaustTurns})</span>` : ""
      ].join("");

      const publicSkillNames = u.publicSkills.map(sid => {
        const sk = global.GameData.getSkillById(sid);
        return `<span class="tag-pill">${sk ? sk.title : sid}</span>`;
      }).join("");

      card.innerHTML = `
        <div class="unit-head">
          <span>P${idx + 1} · ${u.name} ${u.alive ? "" : "💀"}</span>
          <span>AP: ${u.ap}</span>
        </div>
        <div class="bar-row">
          <span class="bar-label">血量</span>
          <div class="bar-track"><div class="bar-fill hp" style="width:${(u.hp / u.maxHp) * 100}%"></div></div>
          <span class="bar-val">${u.hp}/${u.maxHp}</span>
        </div>
        <div class="bar-row">
          <span class="bar-label">体力</span>
          <div class="bar-track"><div class="bar-fill stamina" style="width:${(u.stamina / u.maxStamina) * 100}%"></div></div>
          <span class="bar-val">${u.stamina}/${u.maxStamina}</span>
        </div>
        <div class="bar-row">
          <span class="bar-label">法力</span>
          <div class="bar-track"><div class="bar-fill mana" style="width:${(u.mana / u.maxMana) * 100}%"></div></div>
          <span class="bar-val">${u.mana}/${u.maxMana}</span>
        </div>
        <div class="unit-tags">
          ${exhaustPills}
          ${customPills}
          ${publicSkillNames}
          <span class="tag-pill">${u.hiddenSwapUsed ? "隐藏已翻面" : "🔮隐藏未翻面"}</span>
        </div>
      `;
      container.appendChild(card);
    });
  }

  function renderCombatLog(container, logs) {
    container.innerHTML = "";
    logs.slice(-60).forEach(entry => {
      const div = document.createElement("div");
      div.className = `log-entry ${entry.type || ""}`;
      div.textContent = `[T${entry.turn}] ${entry.text}`;
      container.appendChild(div);
    });
    container.scrollTop = container.scrollHeight;
  }

  global.GameRenderer = {
    TERRAIN_ICONS,
    CATEGORY_SVGS,
    formatCost,
    renderMiniMap,
    renderBoard,
    renderUnitsHUD,
    renderCombatLog
  };
})(window);
