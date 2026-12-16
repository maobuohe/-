/**
 * 幽暗秘境 · 联机服务器（纯 Node.js 内置模块，零第三方依赖）
 * 支持多桌（默认 2 桌）同时独立运行对战，并托管静态网页。
 * 启动方式：node server.js
 */
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg"
};

// 加载游戏引擎到服务端（用于权威回合结算与防作弊隐藏选牌）
const vm = require("vm");
const engineSandbox = {
  window: {},
  localStorage: { getItem: () => null, setItem: () => {} },
  console
};
engineSandbox.window = engineSandbox;
for (const rel of [
  "js/data/skills.js",
  "js/data/maps.js",
  "js/engine/models.js",
  "js/engine/combat.js"
]) {
  const code = fs.readFileSync(path.join(ROOT, rel), "utf8");
  vm.runInNewContext(code, engineSandbox, { filename: rel });
}

const { BUILTIN_MAPS } = engineSandbox.GameData;
const { createUnit } = engineSandbox.GameModels;
const { createGameState, addLog, resolveFullTurn } = engineSandbox.CombatEngine;

// --- 两桌独立房间 ---
const tables = [
  createTable("table-1", "Ⅰ号桌 · 幽暗地城", BUILTIN_MAPS[0]),
  createTable("table-2", "Ⅱ号桌 · 石柱迷阵", BUILTIN_MAPS[1])
];

function createTable(id, name, defaultMap) {
  return {
    id,
    name,
    map: defaultMap,
    status: "LOBBY", // LOBBY | PLAYING | GAME_OVER
    seats: [
      { clientId: null, name: "虚位以待", ready: false, loadout: null },
      { clientId: null, name: "虚位以待", ready: false, loadout: null }
    ],
    gameState: null,
    confirmedThisTurn: [false, false]
  };
}

// --- 极简 RFC 6455 WebSocket 实现 ---
const clients = new Map(); // clientId -> { socket, name, tableId, seatIdx }

function sendWs(socket, obj) {
  if (!socket || socket.destroyed) return;
  const payload = Buffer.from(JSON.stringify(obj), "utf8");
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function broadcastLobby() {
  const summary = tables.map(t => ({
    id: t.id,
    name: t.name,
    mapName: t.map.name,
    status: t.status,
    turn: t.gameState ? t.gameState.turn : 0,
    seats: t.seats.map(s => ({
      occupied: !!s.clientId,
      name: s.name,
      ready: s.ready
    }))
  }));
  for (const c of clients.values()) {
    sendWs(c.socket, { type: "LOBBY_STATE", tables: summary, you: { id: c.id, tableId: c.tableId, seatIdx: c.seatIdx } });
  }
}

/**
 * 脱敏状态：隐藏对手的秘密行动与未翻面的隐藏技能
 */
function sanitizeStateForSeat(state, viewerSeatIdx) {
  const clone = JSON.parse(JSON.stringify(state));
  clone.units.forEach((u, idx) => {
    if (idx !== viewerSeatIdx) {
      u.plannedActions = [];
      u.plannedSwap = null;
      if (!u.hiddenSwapUsed) {
        u.hiddenSkill = "__HIDDEN__";
      }
    }
  });
  return clone;
}

function broadcastTableState(table) {
  if (!table.gameState) return;
  for (const c of clients.values()) {
    if (c.tableId !== table.id) continue;
    const stateView = sanitizeStateForSeat(table.gameState, c.seatIdx);
    sendWs(c.socket, {
      type: "TABLE_STATE",
      tableId: table.id,
      seatIdx: c.seatIdx,
      confirmed: table.confirmedThisTurn,
      state: stateView
    });
  }
}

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

function tryStartTable(table) {
  if (table.seats.every(s => s.clientId && s.ready && s.loadout)) {
    const spawns = findSpawns(table.map, 2);
    const units = table.seats.map((s, idx) =>
      createUnit({
        id: `p${idx + 1}`,
        name: s.name,
        isAI: false,
        x: spawns[idx].x,
        y: spawns[idx].y,
        publicSkillIds: s.loadout.publicSkills,
        hiddenSkillId: s.loadout.hiddenSkill
      })
    );
    table.gameState = createGameState({ mode: "online2p", map: table.map, units });
    addLog(table.gameState, `联机对局开始！【${table.name}】`, "phase");
    table.status = "PLAYING";
    table.confirmedThisTurn = [false, false];
    broadcastLobby();
    broadcastTableState(table);
  }
}

function handleMessage(client, msg) {
  if (msg.type === "SET_NAME") {
    client.name = String(msg.name || "无名冒险者").slice(0, 16);
    if (client.tableId) {
      const t = tables.find(tb => tb.id === client.tableId);
      if (t && client.seatIdx >= 0) t.seats[client.seatIdx].name = client.name;
    }
    broadcastLobby();
    return;
  }

  if (msg.type === "JOIN_TABLE") {
    const target = tables.find(t => t.id === msg.tableId);
    if (!target) return;
    // 离开旧桌
    leaveCurrentTable(client);
    const seatIdx = target.seats.findIndex(s => !s.clientId);
    if (seatIdx === -1) {
      sendWs(client.socket, { type: "ERROR", message: "该桌位已满，请选择另一桌。" });
      return;
    }
    target.seats[seatIdx] = {
      clientId: client.id,
      name: client.name,
      ready: false,
      loadout: null
    };
    client.tableId = target.id;
    client.seatIdx = seatIdx;
    broadcastLobby();
    if (target.status === "PLAYING") broadcastTableState(target);
    return;
  }

  if (msg.type === "LEAVE_TABLE") {
    leaveCurrentTable(client);
    broadcastLobby();
    return;
  }

  const table = tables.find(t => t.id === client.tableId);
  if (!table || client.seatIdx < 0) return;

  if (msg.type === "SET_MAP" && table.status === "LOBBY") {
    const found = BUILTIN_MAPS.find(m => m.id === msg.mapId);
    if (found) table.map = found;
    else if (msg.customMap) table.map = msg.customMap;
    broadcastLobby();
    return;
  }

  if (msg.type === "READY_LOADOUT" && table.status === "LOBBY") {
    const seat = table.seats[client.seatIdx];
    seat.loadout = msg.loadout;
    seat.ready = true;
    broadcastLobby();
    tryStartTable(table);
    return;
  }

  if (msg.type === "SUBMIT_TURN" && table.status === "PLAYING" && table.gameState) {
    const u = table.gameState.units[client.seatIdx];
    if (!u || !u.alive) return;
    u.plannedActions = Array.isArray(msg.plannedActions) ? msg.plannedActions : [];
    u.plannedSwap = msg.plannedSwap || null;
    table.confirmedThisTurn[client.seatIdx] = true;

    const allReady = table.gameState.units.every((unit, idx) => !unit.alive || table.confirmedThisTurn[idx]);
    if (allReady) {
      resolveFullTurn(table.gameState);
      table.confirmedThisTurn = [false, false];
      if (table.gameState.phase === "GAME_OVER") {
        table.status = "GAME_OVER";
      }
      broadcastLobby();
    }
    broadcastTableState(table);
  }

  if (msg.type === "RESET_TABLE") {
    table.status = "LOBBY";
    table.gameState = null;
    table.confirmedThisTurn = [false, false];
    table.seats.forEach(s => { s.ready = false; s.loadout = null; });
    broadcastLobby();
  }
}

function leaveCurrentTable(client) {
  if (!client.tableId) return;
  const t = tables.find(tb => tb.id === client.tableId);
  if (t && client.seatIdx >= 0) {
    t.seats[client.seatIdx] = { clientId: null, name: "虚位以待", ready: false, loadout: null };
    if (t.seats.every(s => !s.clientId)) {
      t.status = "LOBBY";
      t.gameState = null;
      t.confirmedThisTurn = [false, false];
    }
  }
  client.tableId = null;
  client.seatIdx = -1;
}

// --- HTTP 静态文件服务 ---
const server = http.createServer((req, res) => {
  const urlPath = req.url.split("?")[0];
  const relPath = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const fullPath = path.join(ROOT, relPath);

  if (!fullPath.startsWith(ROOT)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(data);
  });
});

// --- WebSocket 握手与帧解析 ---
server.on("upgrade", (req, socket) => {
  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash("sha1")
    .update(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
    .digest("base64");

  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );

  const clientId = crypto.randomBytes(6).toString("hex");
  const client = { id: clientId, socket, name: `冒险者-${clientId.slice(0, 4)}`, tableId: null, seatIdx: -1 };
  clients.set(clientId, client);
  broadcastLobby();

  let buffer = Buffer.alloc(0);
  socket.on("data", chunk => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const opcode = buffer[0] & 0x0f;
      if (opcode === 0x8) {
        socket.end();
        return;
      }
      const masked = (buffer[1] & 0x80) !== 0;
      let payloadLen = buffer[1] & 0x7f;
      let offset = 2;
      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }
      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null;
      const raw = buffer.subarray(offset + maskLen, offset + maskLen + payloadLen);
      buffer = buffer.subarray(offset + maskLen + payloadLen);

      if (masked && maskKey) {
        for (let i = 0; i < raw.length; i++) raw[i] ^= maskKey[i % 4];
      }
      if (opcode === 0x1) {
        try {
          const msg = JSON.parse(raw.toString("utf8"));
          handleMessage(client, msg);
        } catch (e) {}
      }
    }
  });

  socket.on("close", () => {
    leaveCurrentTable(client);
    clients.delete(clientId);
    broadcastLobby();
  });
  socket.on("error", () => {
    leaveCurrentTable(client);
    clients.delete(clientId);
  });
});

server.listen(PORT, () => {
  console.log(`幽暗秘境双面战棋服务器已启动: http://localhost:${PORT}`);
});
