/**
 * 联机客户端：连接多桌 WebSocket 服务器（file:// 本地打开时自动切换为离线单机模式）
 */
(function (global) {
  let ws = null;
  let connected = false;
  let listeners = {};

  function on(event, cb) {
    listeners[event] = listeners[event] || [];
    listeners[event].push(cb);
  }

  function emit(event, data) {
    (listeners[event] || []).forEach(cb => cb(data));
  }

  function connect() {
    if (location.protocol === "file:") {
      emit("STATUS", { online: false, reason: "本地文件模式（启动 node server.js 后可联机两桌对战）" });
      return;
    }
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}`;
    try {
      ws = new WebSocket(url);
      ws.onopen = () => {
        connected = true;
        emit("STATUS", { online: true, reason: "已连接联机大厅" });
      };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          emit(msg.type, msg);
        } catch (e) {}
      };
      ws.onclose = () => {
        connected = false;
        emit("STATUS", { online: false, reason: "与服务器断开连接" });
      };
      ws.onerror = () => {
        connected = false;
        emit("STATUS", { online: false, reason: "联机服务未开启（当前为单机模式）" });
      };
    } catch (e) {
      emit("STATUS", { online: false, reason: "单机模式" });
    }
  }

  function send(obj) {
    if (ws && connected && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(obj));
      return true;
    }
    return false;
  }

  global.NetClient = {
    connect,
    send,
    on,
    isOnline: () => connected
  };
})(window);
