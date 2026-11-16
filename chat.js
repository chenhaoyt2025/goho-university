const panel = document.getElementById("liveChat");
const status = document.getElementById("chatConnectionStatus");
const messages = document.getElementById("chatMessages");
const emptyState = document.getElementById("chatEmptyState");
const form = document.getElementById("chatCompose");
const input = document.getElementById("chatInput");
const sendButton = document.getElementById("chatSendButton");

if (panel && status && messages && form && input && sendButton) {
  const localHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const socketUrl = localHost
    ? "ws://127.0.0.1:8787/api/chat/ws"
    : "wss://goho-party-api.noisehoho.workers.dev/api/chat/ws";
  const messageById = new Map();
  let socket;
  let reconnectTimer;
  let connectTimeout;
  let reconnectAttempt = 0;
  let connectionId = "";
  let leavingPage = false;

  function setConnectionState(label, mode = "") {
    status.textContent = label;
    panel.classList.toggle("is-connected", mode === "connected");
    panel.classList.toggle("is-error", mode === "error");
    const ready = mode === "connected";
    input.disabled = !ready;
    sendButton.disabled = !ready;
  }

  function setEmptyState(text) {
    if (!messageById.size && emptyState) {
      emptyState.textContent = text;
      if (!emptyState.isConnected) messages.replaceChildren(emptyState);
    }
  }

  function normalizeMessage(message) {
    return {
      id: message.id,
      senderId: message.senderId ?? message.sender_id,
      senderName: message.senderName ?? message.sender_name ?? "Guest",
      body: message.body,
      createdAt: message.createdAt ?? message.created_at
    };
  }

  function addMessages(batch) {
    for (const rawMessage of batch) {
      const message = normalizeMessage(rawMessage);
      if (message.id && typeof message.body === "string") messageById.set(message.id, message);
    }
    const sorted = [...messageById.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
      .slice(-60);
    messageById.clear();
    for (const message of sorted) messageById.set(message.id, message);

    messages.replaceChildren();
    for (const message of sorted) {
      const row = document.createElement("li");
      row.className = `live-chat-message${message.senderId === connectionId ? " is-self" : ""}`;

      const head = document.createElement("div");
      head.className = "live-chat-message-head";
      const name = document.createElement("span");
      name.textContent = message.senderName;
      const time = document.createElement("time");
      time.className = "live-chat-time";
      const date = new Date(message.createdAt);
      time.textContent = Number.isNaN(date.getTime()) ? "" : new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(date);
      head.append(name, time);

      const body = document.createElement("div");
      body.className = "live-chat-message-body";
      body.textContent = message.body;
      row.append(head, body);
      messages.append(row);
    }
    if (!sorted.length && emptyState) {
      emptyState.textContent = "还没有消息";
      messages.append(emptyState);
    }
    messages.scrollTop = messages.scrollHeight;
  }

  function connect() {
    clearTimeout(reconnectTimer);
    clearTimeout(connectTimeout);
    if (leavingPage || document.visibilityState === "hidden") return;
    if (socket && (socket.readyState === WebSocket.OPEN || socket.readyState === WebSocket.CONNECTING)) return;

    setConnectionState(reconnectAttempt ? "RECONNECTING" : "CONNECTING");
    setEmptyState(reconnectAttempt ? "连接中断，正在重连…" : "正在连接聊天室…");
    try {
      socket = new WebSocket(socketUrl);
    } catch {
      setConnectionState("OFFLINE", "error");
      setEmptyState("连接失败，正在重试…");
      scheduleReconnect();
      return;
    }
    const currentSocket = socket;
    connectTimeout = window.setTimeout(() => {
      if (socket === currentSocket && currentSocket.readyState === WebSocket.CONNECTING) currentSocket.close();
    }, 15000);

    currentSocket.addEventListener("open", () => {
      if (socket !== currentSocket) return;
      clearTimeout(connectTimeout);
      reconnectAttempt = 0;
      setConnectionState("ONLINE", "connected");
      setEmptyState("已连接，正在载入消息…");
    });

    currentSocket.addEventListener("message", (event) => {
      if (socket !== currentSocket) return;
      let payload;
      try { payload = JSON.parse(event.data); } catch { return; }
      if (payload.type === "chat:ready") {
        connectionId = payload.connectionId;
        setConnectionState("ONLINE", "connected");
        return;
      }
      if (payload.type === "chat:history" && Array.isArray(payload.messages)) {
        addMessages(payload.messages);
        return;
      }
      if (payload.type === "chat:message" && payload.message) {
        addMessages([payload.message]);
        return;
      }
      if (payload.type === "chat:error") {
        status.textContent = "TRY AGAIN";
        window.setTimeout(() => {
          if (currentSocket.readyState === WebSocket.OPEN) status.textContent = "ONLINE";
        }, 1400);
      }
    });

    currentSocket.addEventListener("error", () => {
      if (socket !== currentSocket) return;
      clearTimeout(connectTimeout);
      setConnectionState("OFFLINE", "error");
      setEmptyState("连接失败，正在重试…");
    });
    currentSocket.addEventListener("close", () => {
      if (socket !== currentSocket) return;
      clearTimeout(connectTimeout);
      connectionId = "";
      if (leavingPage || document.visibilityState === "hidden") return;
      setConnectionState("RECONNECTING", "error");
      setEmptyState("连接中断，正在重连…");
      scheduleReconnect();
    });
  }

  function scheduleReconnect() {
    if (leavingPage || document.visibilityState === "hidden") return;
    clearTimeout(reconnectTimer);
    reconnectAttempt = Math.min(reconnectAttempt + 1, 5);
    reconnectTimer = window.setTimeout(connect, Math.min(1000 * 2 ** reconnectAttempt, 10000));
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body || socket?.readyState !== WebSocket.OPEN || body.length > 300) return;
    socket.send(JSON.stringify({ type: "chat:send", body }));
    input.value = "";
  });

  window.addEventListener("pagehide", () => {
    leavingPage = true;
    clearTimeout(reconnectTimer);
    clearTimeout(connectTimeout);
    if (socket && socket.readyState < WebSocket.CLOSING) socket.close(1000, "page hidden");
  });

  window.addEventListener("pageshow", () => {
    leavingPage = false;
    if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) connect();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING)) connect();
  });

  window.addEventListener("online", () => {
    if (!socket || socket.readyState === WebSocket.CLOSED || socket.readyState === WebSocket.CLOSING) connect();
  });

  connect();
}
