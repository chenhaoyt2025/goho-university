const root = document.querySelector("#communityRoot");
const accountBar = document.querySelector("#accountBar");
const apiState = document.querySelector("#communityApiState");
const params = new URLSearchParams(location.search);
const localHost = ["localhost", "127.0.0.1"].includes(location.hostname);
const apiBase = (params.get("api") || (localHost ? `${location.protocol}//${location.hostname}:8787` : "https://api.goho.party")).replace(/\/$/, "");
const state = { user: null, profile: null, socket: null, arenaFrame: 0, catClashCleanup: null, error: "", notice: "" };

const esc = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const dateText = (value) => value ? new Date(value).toLocaleString() : "";
const apiUrl = (path) => `${apiBase}${path}`;

async function request(path, options = {}) {
  const headers = new Headers(options.headers || {});
  let body = options.body;
  if (body && !(body instanceof FormData) && typeof body !== "string") {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }
  const response = await fetch(apiUrl(path), { ...options, headers, body, credentials: "include" });
  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("json") ? await response.json() : await response.text();
  if (!response.ok) throw new Error(data?.message || data?.error || `Request failed (${response.status})`);
  return data;
}

function route() {
  return decodeURIComponent((location.hash.slice(1) || "home").replace(/^\//, ""));
}
function link(path, label, cls = "") { return `<a class="${cls}" href="#${esc(path)}">${label}</a>`; }
function button(action, label, cls = "community-button") { return `<button class="${cls}" type="button" data-action="${esc(action)}">${label}</button>`; }
function notice() {
  const message = state.error || state.notice;
  if (!message) return "";
  const kind = state.error ? "error" : "success";
  const html = `<div class="community-notice ${kind}" role="status">${esc(message)}</div>`;
  state.error = ""; state.notice = "";
  return html;
}
function avatar(imageKey, name, large = false, compact = false) {
  const src = imageKey ? apiUrl(`/api/media/${encodeURIComponent(imageKey)}`) : "./goho-cat-blue.svg";
  return `<img class="community-avatar${large ? " large" : ""}${compact ? " compact" : ""}" src="${esc(src)}" alt="${esc(name)}" loading="lazy" />`;
}
function updateAccount() {
  accountBar.innerHTML = state.user
    ? `${link("profile", esc(state.profile?.nickname || state.user.name || "Profile"))}<button class="community-button secondary" type="button" data-action="sign-out">Sign out</button>`
    : `${link("login", "Sign in")}${link("login", "Guest", "community-button")}`;
  const current = route().split("/")[0];
  document.querySelectorAll(".community-nav a").forEach((anchor) => anchor.classList.toggle("is-active", anchor.hash === `#${current}`));
}

function setPage(html) {
  stopRealtime();
  root.innerHTML = `${notice()}${html}`;
  updateAccount();
}

function empty(message) { return `<div class="community-empty">${esc(message)}</div>`; }
function safeWhen(value) { return `<time>${esc(dateText(value))}</time>`; }

async function loadHome() {
  let rooms = [];
  let posts = [];
  try {
    const [roomData, postData] = await Promise.all([request("/api/rooms"), request("/api/forum/posts?page=1")]);
    rooms = roomData.rooms || [];
    posts = postData.posts || [];
  } catch (error) { state.error = error.message; }
  setPage(`
    <section class="community-hero">
      <div class="community-card"><p class="community-kicker">GOHO PARTY · COMMUNITY TEST</p><h1>Make noise together.</h1><p>Shared rooms, community posts and browser based multiplayer experiments. Sign in or enter as Guest to keep activity attached to your account.</p><div class="community-actions">${state.user ? link("rooms", "Open rooms", "community-button primary") : link("login", "Enter community", "community-button primary")}${link("forum", "Browse forum", "community-button secondary")}</div></div>
      <div class="community-stat"><strong>${rooms.length}</strong><span>public rooms currently listed</span><strong>${state.user ? esc(state.profile?.nickname || "CONNECTED") : "GUEST"}</strong><span>${state.user ? "identity restored from server session" : "a server saved identity is available"}</span></div>
    </section>
    <div class="community-grid">
      <article class="community-card"><span class="community-tag">REALTIME</span><h3>Chat Rooms</h3><p>Room separated chat, membership and online presence.</p>${link("rooms", "Browse rooms →", "community-button")}</article>
      <article class="community-card"><span class="community-tag">2D CANVAS</span><h3>Social Space</h3><p>Move around a shared map with other connected members.</p>${link("space", "Enter space →", "community-button")}</article>
      <article class="community-card"><span class="community-tag">MULTIPLAYER</span><h3>GOHO Coin Hunt</h3><p>Collect coins together and save the round scores.</p>${link("games", "Open games →", "community-button")}</article>
    </div>
    <div class="community-section-head"><h2>Recent forum posts</h2>${link("forum", "All posts →", "community-button secondary")}</div>
    <div class="community-list">${posts.length ? posts.slice(0,4).map((post) => `<a class="community-row" href="#post/${esc(post.id)}"><div><h3>${esc(post.title)}</h3><p>${esc(post.excerpt || "")}</p><div class="community-row-meta"><span>${esc(post.nickname || "Member")}</span><span>${esc(post.comment_count)} replies</span>${safeWhen(post.created_at)}</div></div><span class="community-tag">${esc(post.category_id)}</span></a>`).join("") : empty("No forum posts yet.")}</div>
    <div class="community-section-head"><h2>Live and voice</h2></div>
    <div class="community-grid two"><article class="community-card"><h3>Live Streaming</h3><p>Rooms and interface are ready. Video provider is not configured.</p>${link("live", "View live rooms →", "community-button")}</article><article class="community-card"><h3>Voice Rooms</h3><p>Microphone and camera controls appear when a real media provider is configured.</p>${link("voice", "View voice rooms →", "community-button")}</article></div>`);
}

function authPage() {
  const guest = state.user?.isAnonymous;
  setPage(`<div class="community-auth-layout"><section class="community-panel"><p class="community-kicker">IDENTITY</p><h1>${guest ? "Upgrade Guest" : "Sign in or create an account"}</h1><p class="community-muted">Guest activities live on the server. Upgrading links those records to your email account.</p><form class="community-form" data-form="auth"><label>Email<input class="community-input" name="email" type="email" autocomplete="email" required /></label><label>Password<input class="community-input" name="password" type="password" minlength="10" autocomplete="${guest ? "new-password" : "current-password"}" required /></label>${guest ? "" : `<label>Nickname<input class="community-input" name="name" maxlength="32" autocomplete="nickname" /></label>`}<div class="community-actions"><button class="community-button primary" type="submit" data-auth-mode="${guest ? "upgrade" : "signin"}">${guest ? "Upgrade and keep my activity" : "Sign in"}</button>${guest ? "" : `<button class="community-button" type="submit" data-auth-mode="signup">Create account</button>`}</div></form>${notice()}</section><aside class="community-panel"><span class="community-tag">GUEST</span><h2>Try it without registration</h2><p class="community-muted">A permanent server identity and random nickname are created. Refreshing restores the same session.</p>${state.user ? `<p class="community-code">${esc(state.user.id)}</p>` : button("guest", "Continue as Guest", "community-button primary")}<p class="community-muted">Email verification and third party sign-in are not enabled in this test phase.</p></aside></div>`);
}

async function roomsPage() {
  try {
    const { rooms } = await request("/api/rooms");
    const cards = rooms.map((room) => `<article class="community-row"><div><h3>${esc(room.name)}</h3><p>${esc(room.description)}</p><div class="community-row-meta"><span>${esc(room.kind)}</span><span>${esc(room.online_count)} online</span><span>${esc(room.member_count)} members</span>${room.game_key ? `<span>${esc(room.game_key)}</span>` : ""}</div></div><a class="community-button" href="#${room.kind === "voice" ? `voice-room/${esc(room.id)}` : `room/${esc(room.id)}`}">Join room</a></article>`).join("");
    setPage(`<div class="community-section-head"><div><p class="community-kicker">ROOMS</p><h1>Public rooms</h1></div></div><section class="community-panel"><div class="community-list">${cards || empty("No rooms yet.")}</div></section><div class="community-section-head"><h2>Create a room</h2></div><form class="community-panel community-form" data-form="create-room"><label>Name<input class="community-input" name="name" required minlength="3" maxlength="48" /></label><label>Description<input class="community-input" name="description" maxlength="240" /></label><label>Type<select class="community-select" name="kind"><option value="chat">Chat</option><option value="space">Social space</option><option value="game">Game</option><option value="voice">Voice room</option></select></label><button class="community-button primary" type="submit">Create room</button></form>`);
  } catch (error) { state.error = error.message; setPage(`<h1>Public rooms</h1>${empty("Could not load rooms.")}`); }
}

async function roomPage(id) {
  if (!state.user) { location.hash = "login"; return; }
  try {
    await request(`/api/rooms/${encodeURIComponent(id)}/join`, { method: "POST", body: {} });
    const [detail, history] = await Promise.all([request(`/api/rooms/${encodeURIComponent(id)}`), request(`/api/rooms/${encodeURIComponent(id)}/messages?limit=50`)]);
    const room = detail.room;
    if (room.kind === "voice") { location.hash = `voice-room/${id}`; return; }
    const canModerate = (detail.members || []).some((member) => member.user_id === state.user.id && member.role === "owner") || state.profile?.role === "admin";
    const olderButton = history.messages.length === 50 ? button(`chat-history:${id}`, "Load older messages", "community-button secondary") : "";
    const renderMessage = (message) => `<p class="community-message"><span class="community-message-head">${avatar(message.avatar_key, message.nickname, false, true)}<strong>${esc(message.nickname)}</strong><time data-cursor="${esc(message.created_at)}">${esc(new Date(message.created_at).toLocaleTimeString())}</time></span><br>${esc(message.body)}</p>`;
    setPage(`<div class="community-section-head"><div><p class="community-kicker">${esc(room.kind)} ROOM</p><h1>${esc(room.name)}</h1><p>${esc(room.description)}</p></div>${button(`leave-room:${id}`, "Leave room", "community-button secondary")}</div><div class="community-chat-layout"><section class="community-panel"><div class="community-toolbar"><span class="community-tag" id="roomConnection"><i class="community-status-dot"></i> CONNECTING</span><span class="community-muted">Recent history · ${history.messages.length}</span></div>${olderButton}<div class="community-chat" id="roomChat">${history.messages.map(renderMessage).join("") || empty("No messages yet. Say hello.")}</div><form class="community-chat-form" data-form="chat" data-room="${esc(id)}"><input class="community-input" name="body" maxlength="2000" placeholder="Write a message" autocomplete="off" required /><button class="community-button primary" type="submit">Send</button></form></section><aside class="community-panel"><h2>Room members</h2><div class="community-member-list" id="roomMembers">${(detail.members || []).map((member) => `<div class="community-member"><span>${avatar(member.avatar_key, member.nickname, false, true)}${esc(member.nickname)}${member.role === "owner" ? " · owner" : ""}</span>${canModerate && member.user_id !== state.user.id ? `<div class="community-actions">${button(`room-moderate:${id}:${member.user_id}:mute`, "Mute 10m", "community-button secondary")}${button(`room-moderate:${id}:${member.user_id}:ban`, "Ban", "community-button danger")}</div>` : ""}</div>`).join("") || empty("No members yet.")}</div></aside></div>`);
    connectRoom(id, "chat");
  } catch (error) { state.error = error.message; setPage(`<h1>Room unavailable</h1>${empty(error.message)}${link("rooms", "Back to rooms", "community-button")}`); }
}

async function forumPage() {
  const query = new URLSearchParams(location.search).get("q") || "";
  const page = Math.max(1, Number(new URLSearchParams(location.search).get("page") || 1));
  try {
    const [data, categories] = await Promise.all([request(`/api/forum/posts?page=${page}&q=${encodeURIComponent(query)}`), request("/api/forum/categories")]);
    const cards = data.posts.map((post) => `<article class="community-row"><div><h3>${link(`post/${post.id}`, esc(post.title))}</h3><p>${esc(post.excerpt || "")}</p><div class="community-row-meta"><span>${esc(post.nickname)}</span><span>${esc(post.comment_count)} comments</span><span>${esc(post.like_count)} likes</span>${safeWhen(post.created_at)}</div></div><span class="community-tag">${esc((categories.categories || []).find((item) => item.id === post.category_id)?.name || post.category_id)}</span></article>`).join("");
    const pagination = data.pages > 1 ? `<div class="community-actions" style="justify-content:center;margin-top:16px">${page > 1 ? button(`forum-page:${page - 1}`, "Previous", "community-button secondary") : ""}<span class="community-tag">Page ${esc(page)} / ${esc(data.pages)}</span>${page < data.pages ? button(`forum-page:${page + 1}`, "Next", "community-button secondary") : ""}</div>` : "";
    setPage(`<div class="community-section-head"><div><p class="community-kicker">FORUM</p><h1>Community posts</h1></div>${state.user ? link("new-post", "New post", "community-button primary") : link("login", "Sign in to post", "community-button")}</div><form class="community-toolbar" data-form="search"><input class="community-search" name="q" value="${esc(query)}" placeholder="Search titles and content" /><button class="community-button" type="submit">Search</button></form><div class="community-list" style="margin-top:12px">${cards || empty("No posts found. Start a conversation.")}</div>${pagination}`);
  } catch (error) { state.error = error.message; setPage(`<h1>Forum</h1>${empty(error.message)}`); }
}

async function newPostPage(editId = "") {
  if (!state.user) { location.hash = "login"; return; }
  try {
    const [categories, existing] = await Promise.all([request("/api/forum/categories"), editId ? request(`/api/forum/posts/${encodeURIComponent(editId)}`) : Promise.resolve(null)]);
    const post = existing?.post;
    setPage(`<div class="community-section-head"><div><p class="community-kicker">FORUM</p><h1>${post ? "Edit post" : "New post"}</h1></div>${link("forum", "Cancel", "community-button secondary")}</div><form class="community-panel community-form" data-form="post" data-id="${esc(editId)}"><label>Category<select class="community-select" name="categoryId">${categories.categories.map((category) => `<option value="${esc(category.id)}" ${post?.category_id === category.id ? "selected" : ""}>${esc(category.name)}</option>`).join("")}</select></label><label>Title<input class="community-input" name="title" maxlength="120" required value="${esc(post?.title || "")}" /></label><label>Post<textarea class="community-textarea" name="body" maxlength="20000" required>${esc(post?.body || "")}</textarea></label><button class="community-button primary" type="submit">${post ? "Save changes" : "Publish post"}</button></form>`);
  } catch (error) { state.error = error.message; setPage(`<h1>New post</h1>${empty(error.message)}`); }
}

async function postPage(id) {
  try {
    const { post, comments } = await request(`/api/forum/posts/${encodeURIComponent(id)}`);
    const isOwner = state.user?.id === post.user_id;
    const commentHtml = comments.map((comment) => `<article class="community-comment${comment.parent_id ? " reply" : ""}"><header><span>${esc(comment.nickname)}</span>${safeWhen(comment.created_at)}</header><p>${esc(comment.body)}</p>${state.user ? `<div class="community-actions"><button class="community-button secondary" data-action="reply-comment" data-post="${esc(id)}" data-parent="${esc(comment.id)}">Reply</button>${comment.user_id === state.user.id ? `<button class="community-button secondary" data-action="edit-comment:${esc(comment.id)}">Edit</button><button class="community-button danger" data-action="delete-comment" data-id="${esc(comment.id)}">Delete</button>` : ""}</div>` : ""}</article>`).join("");
    setPage(`<div class="community-section-head"><div><p class="community-kicker">${esc(post.category_id)}</p><h1>${esc(post.title)}</h1><div class="community-row-meta">${avatar(post.avatar_key, post.nickname)}<span>${esc(post.nickname)}</span>${safeWhen(post.created_at)}</div></div>${link("forum", "Back to forum", "community-button secondary")}</div><article class="community-panel"><div class="community-post-body">${esc(post.body)}</div><div class="community-actions">${button(`like-post:${id}`, `♡ ${esc(post.like_count)} Like`)}${button(`report-post:${id}`, "Report", "community-button secondary")}${isOwner ? `<a class="community-button secondary" href="#edit-post/${esc(id)}">Edit</a><button class="community-button danger" data-action="delete-post" data-id="${esc(id)}">Delete</button>` : ""}</div></article><div class="community-section-head"><h2>Comments · ${comments.length}</h2></div><form class="community-panel community-form" data-form="comment" data-id="${esc(id)}"><input type="hidden" name="parentId" /><label>Write a comment<textarea class="community-textarea" name="body" maxlength="5000" required></textarea></label><button class="community-button primary" type="submit">Comment</button></form><section class="community-panel" style="margin-top:12px"><div id="comments">${commentHtml || empty("No comments yet.")}</div></section>`);
  } catch (error) { state.error = error.message; setPage(`<h1>Post unavailable</h1>${empty(error.message)}`); }
}

async function profilePage() {
  if (!state.user) { location.hash = "login"; return; }
  try {
    const [data, settings] = await Promise.all([request("/api/profile"), request("/api/settings")]);
    const profile = data.profile;
    state.profile = profile;
    setPage(`<div class="community-section-head"><div><p class="community-kicker">ACCOUNT</p><h1>My profile</h1></div><span class="community-tag">${state.user.isAnonymous ? "GUEST" : "REGISTERED"}</span></div><section class="community-panel"><div class="community-actions">${avatar(profile.avatar_key, profile.nickname, true)}<div><h2>${esc(profile.nickname)}</h2><span class="community-code">${esc(state.user.id)}</span></div></div><form class="community-form" data-form="profile" style="margin-top:16px"><label>Nickname<input class="community-input" name="nickname" maxlength="32" minlength="2" required value="${esc(profile.nickname)}" /></label><label>About me<textarea class="community-textarea" name="bio" maxlength="240">${esc(profile.bio || "")}</textarea></label><label>Avatar<input class="community-input" name="avatar" type="file" accept="image/png,image/jpeg,image/webp,image/gif" /></label><button class="community-button primary" type="submit">Save profile</button></form>${state.user.isAnonymous ? `<div class="community-actions">${link("login", "Upgrade Guest account", "community-button")}</div>` : ""}</section><div class="community-section-head"><h2>Your activity</h2></div><div class="community-grid"><article class="community-card"><h3>Posts · ${data.posts.length}</h3>${data.posts.map((item) => link(`post/${item.id}`, esc(item.title))).join("<br>") || `<span class="community-muted">No posts yet.</span>`}</article><article class="community-card"><h3>Comments · ${data.comments.length}</h3>${data.comments.map((item) => `<p>${esc(item.body)}</p>`).join("") || `<span class="community-muted">No comments yet.</span>`}</article><article class="community-card"><h3>Recent chat · ${data.chat.length}</h3>${data.chat.map((item) => `<p>${esc(item.room_name)}: ${esc(item.body)}</p>`).join("") || `<span class="community-muted">No messages yet.</span>`}</article><article class="community-card"><h3>Game records · ${data.games.length}</h3>${data.games.map((item) => `<p>${esc(item.game_key)} · ${esc(item.score)} · ${esc(dateText(item.played_at))}</p>`).join("") || `<span class="community-muted">No scores yet.</span>`}</article><article class="community-card"><h3>Settings</h3><p>${Object.keys(settings.settings || {}).length} saved entries</p><form class="community-form" data-form="settings"><label>Preferences JSON<textarea class="community-textarea" name="settings" spellcheck="false">${esc(JSON.stringify(settings.settings || {}, null, 2))}</textarea></label><button class="community-button" type="submit">Save settings</button></form></article></div>`);
  } catch (error) { state.error = error.message; setPage(`<h1>Profile</h1>${empty(error.message)}`); }
}

async function arenaPage(mode, roomId) {
  if (!state.user) { location.hash = "login"; return; }
  try {
    await request(`/api/rooms/${roomId}/join`, { method: "POST", body: {} });
    const { room } = await request(`/api/rooms/${roomId}`);
    setPage(`<div class="community-section-head"><div><p class="community-kicker">${mode === "game" ? "MULTIPLAYER GAME" : "SOCIAL SPACE"}</p><h1>${mode === "game" ? "GOHO Coin Hunt" : "GOHO Social Space"}</h1><p>${esc(room.name)} · WASD or arrow keys to move</p></div>${mode === "game" ? button("start-game", "Start round", "community-button primary") : link("rooms", "Rooms", "community-button secondary")}</div><section class="community-panel"><div class="community-toolbar"><span class="community-tag" id="arenaConnection">CONNECTING</span><span class="community-tag" id="arenaScore">SCORE 0</span><span class="community-tag" id="arenaCoins">COINS —</span></div><p class="community-arena-help">Click the map to focus it, then use WASD or arrow keys. ${mode === "game" ? "Move over coins to collect them; the server validates collection and saves scores." : "Everyone in this space sees the same room."}</p><canvas class="community-arena" id="arenaCanvas" width="1000" height="650" tabindex="0" aria-label="Multiplayer 2D map"></canvas><div id="arenaPlayers" class="community-member-list"></div></section>`);
    connectArena(roomId, mode);
  } catch (error) { state.error = error.message; setPage(`<h1>Space unavailable</h1>${empty(error.message)}${link("rooms", "Back to rooms", "community-button")}`); }
}

async function livePage() {
  try {
    const data = await request("/api/live/rooms");
    const cards = (data.rooms || []).map((room) => `<a class="community-row" href="#live-room/${esc(room.id)}"><div><h3>${esc(room.title)}</h3><p>${esc(room.description)}</p><div class="community-row-meta"><span>${esc(room.host_name)}</span><span>${esc(room.status)}</span></div></div><span class="community-tag">${esc(room.provider)}</span></a>`).join("");
    setPage(`<div class="community-section-head"><div><p class="community-kicker">MEDIA</p><h1>Live Streaming</h1></div></div><div class="community-notice">${data.media.configured ? "A media service is configured, but this test interface does not start a stream." : "Media service not configured. No placeholder video is being presented as a live stream."}</div><div class="community-list">${cards || empty("No live rooms yet.")}</div>${state.user ? `<div class="community-section-head"><h2>Create a live room</h2></div><form class="community-panel community-form" data-form="live"><label>Title<input class="community-input" name="title" minlength="3" maxlength="80" required /></label><label>Description<input class="community-input" name="description" maxlength="500" /></label><button class="community-button" type="submit">Create offline room</button></form>` : ""}`);
  } catch (error) { state.error = error.message; setPage(`<h1>Live</h1>${empty(error.message)}`); }
}

async function liveRoomPage(id) {
  try {
    const data = await request("/api/live/rooms");
    const room = data.rooms.find((item) => item.id === id);
    if (!room) throw new Error("Live room not found.");
    setPage(`<div class="community-section-head"><div><p class="community-kicker">${esc(room.status)}</p><h1>${esc(room.title)}</h1><p>${esc(room.description)}</p></div>${link("live", "All live rooms", "community-button secondary")}</div><div class="community-grid two"><section class="community-panel"><div class="community-video-placeholder"><strong>MEDIA PROVIDER NOT CONFIGURED</strong><span>No video or audio is playing.</span></div></section><aside class="community-panel"><h2>Audience chat</h2><p class="community-muted">Chat is not connected until the media provider and live room transport are configured.</p><span class="community-tag">${esc(room.host_name)}</span></aside></div>`);
  } catch (error) { state.error = error.message; setPage(`<h1>Live room</h1>${empty(error.message)}`); }
}

async function voicePage() {
  try {
    const data = await request("/api/voice/rooms");
    const cards = data.rooms.map((room) => `<article class="community-row"><div><h3>${esc(room.title)}</h3><p>${esc(room.description)}</p><div class="community-row-meta"><span>${esc(room.provider)}</span></div></div><a class="community-button" href="#voice-room/${esc(room.id)}">Open room</a></article>`).join("");
    setPage(`<div class="community-section-head"><div><p class="community-kicker">MEDIA</p><h1>Voice Rooms</h1></div></div><div class="community-notice">${data.media.configured ? "Provider settings detected; connection adapter still needs implementation." : "Media service not configured. Microphone and camera are not being captured or transmitted."}</div><div class="community-list">${cards || empty("No voice rooms yet.")}</div>`);
  } catch (error) { state.error = error.message; setPage(`<h1>Voice rooms</h1>${empty(error.message)}`); }
}

async function voiceRoomPage(id) {
  if (!state.user) { location.hash = "login"; return; }
  try {
    const data = await request(`/api/voice/rooms/${encodeURIComponent(id)}`);
    const room = data.room;
    const controls = `<div class="community-actions"><button class="community-button secondary" type="button" disabled aria-disabled="true">Microphone unavailable</button><button class="community-button secondary" type="button" disabled aria-disabled="true">Camera unavailable</button></div>`;
    const members = (data.participants || []).map((person) => `<div class="community-member">${esc(person.nickname || "Member")}</div>`).join("");
    setPage(`<div class="community-section-head"><div><p class="community-kicker">VOICE ROOM · PRESENCE ONLY</p><h1>${esc(room.title)}</h1><p>${esc(room.description)}</p></div>${link("voice", "All voice rooms", "community-button secondary")}</div><div class="community-notice">${data.media.configured ? "Media transport adapter is not implemented. No microphone or camera data is transmitted." : "Media service not configured. This page only synchronizes room presence; microphone and camera are not captured or transmitted."}</div><div class="community-chat-layout"><section class="community-panel"><div class="community-toolbar"><span class="community-tag" id="roomConnection"><i class="community-status-dot"></i> CONNECTING</span><span class="community-tag"><span id="voiceParticipantCount">${esc(data.participantCount || 0)}</span> online</span></div><h2>Audio and video</h2>${controls}<p class="community-muted">${data.joined ? "You are in this room's participant list." : "Join to appear in the participant list."}</p>${button(data.joined ? `voice-leave:${id}` : `voice-join:${id}`, data.joined ? "Leave room" : "Join room", data.joined ? "community-button secondary" : "community-button primary")}</section><aside class="community-panel"><h2>Participants</h2><div class="community-member-list" id="roomMembers">${members || empty("No one is currently connected.")}</div></aside></div>`);
    if (data.joined) connectRoom(id, "voice");
  } catch (error) { state.error = error.message; setPage(`<h1>Voice room unavailable</h1>${empty(error.message)}${link("voice", "Back to voice rooms", "community-button")}`); }
}

async function adminPage() {
  if (!state.user) { location.hash = "login"; return; }
  try {
    const [stats, users, rooms, reports] = await Promise.all([request("/api/admin/stats"), request("/api/admin/users"), request("/api/admin/rooms"), request("/api/admin/reports")]);
    setPage(`<div class="community-section-head"><div><p class="community-kicker">SERVER-VERIFIED ROLE</p><h1>Administration</h1></div></div><div class="community-metric-grid">${Object.entries({ USERS: stats.users, ROOMS: stats.rooms, POSTS: stats.posts, REPORTS: stats.openReports }).map(([key,value]) => `<div class="community-metric">${key}<strong>${esc(value)}</strong></div>`).join("")}</div><div class="community-section-head"><h2>Users</h2></div><section class="community-panel community-table-wrap"><table class="community-table"><thead><tr><th>Identity</th><th>Email</th><th>Mode</th><th>Role</th><th>Status</th><th></th></tr></thead><tbody>${users.users.map((user) => `<tr><td>${esc(user.nickname || user.name)}<br><small>${esc(user.id)}</small></td><td>${esc(user.email)}</td><td>${user.isAnonymous ? "Guest" : "Account"}</td><td>${esc(user.role || "member")}</td><td>${esc(user.status || "active")}</td><td>${user.id === state.user.id ? "—" : button(`toggle-ban:${user.id}:${user.status === "banned" ? "active" : "banned"}`, user.status === "banned" ? "Unban" : "Ban", "community-button danger")}</td></tr>`).join("")}</tbody></table></section><div class="community-section-head"><h2>Rooms</h2></div><div class="community-list">${rooms.rooms.map((room) => `<div class="community-row"><div><h3>${esc(room.name)}</h3><p>${esc(room.kind)} · ${esc(room.online_count || 0)} online · ${esc(room.member_count)} members</p></div><span class="community-code">${esc(room.id)}</span></div>`).join("")}</div><div class="community-section-head"><h2>Reports</h2></div><div class="community-list">${reports.reports.map((report) => `<div class="community-row"><div><h3>${esc(report.target_type)} · ${esc(report.status)}</h3><p>${esc(report.reason)}</p><div class="community-row-meta">${safeWhen(report.created_at)}<span>${esc(report.target_id)}</span></div></div>${report.status === "closed" ? "" : button(`review-report:${report.id}`, "Close", "community-button")}</div>`).join("") || empty("No reports.")}</div>`);
  } catch (error) { state.error = error.message; setPage(`<h1>Administration</h1>${empty("Admin routes require a server granted administrator role. " + error.message)}`); }
}

async function render() {
  if (state.socket) { try { state.socket.close(); } catch {} state.socket = null; }
  if (state.arenaFrame) cancelAnimationFrame(state.arenaFrame);
  const value = route();
  if (value === "home") return loadHome();
  if (value === "login") return authPage();
  if (value === "profile") return profilePage();
  if (value === "rooms") return roomsPage();
  if (value.startsWith("room/")) return roomPage(value.slice(5));
  if (value === "forum") return forumPage();
  if (value === "new-post") return newPostPage();
  if (value.startsWith("edit-post/")) return newPostPage(value.slice(10));
  if (value.startsWith("post/")) return postPage(value.slice(5));
  if (value === "space") return arenaPage("space", "social-space");
  if (value === "games") return gamesPage();
  if (value === "cat-clash") return catClashPage();
  if (value === "coin-hunt") return arenaPage("game", "coin-hunt");
  if (value === "live") return livePage();
  if (value.startsWith("live-room/")) return liveRoomPage(value.slice(10));
  if (value === "voice") return voicePage();
  if (value.startsWith("voice-room/")) return voiceRoomPage(value.slice(11));
  if (value === "admin") return adminPage();
  setPage(`<h1>Not found</h1>${link("home", "Community home", "community-button")}`);
}

async function gamesPage() {
  let records = [];
  if (state.user) {
    try { records = (await request("/api/games/history")).records || []; } catch { /* login still available */ }
  }
  setPage(`<div class="community-section-head"><div><p class="community-kicker">GAME MODULES</p><h1>Mini Games</h1></div></div><div class="community-grid two"><article class="community-card"><span class="community-tag">PLAYABLE · MULTIPLAYER</span><h2>GOHO Cat Clash</h2><p>Run up, bump rival cats off a floating arena, and race back after respawning.</p>${link("cat-clash", "Enter the arena", "community-button primary")}</article><article class="community-card"><span class="community-tag">PLAYABLE · MULTIPLAYER</span><h2>GOHO Coin Hunt</h2><p>Join the shared room, move your avatar, collect coins and compete for the highest score.</p>${link("coin-hunt", "Play Coin Hunt", "community-button")}</article><article class="community-card"><span class="community-tag">REGISTRY</span><h2>Game module interface</h2><p>Games connect to the same account, room membership, WebSocket state and score records.</p><span class="community-code">registerGame({ key, title, roomKind, render, onEvent })</span></article></div><div class="community-section-head"><h2>My game history</h2></div><div class="community-list">${records.map((record) => `<article class="community-row"><div><h3>${esc(record.game_key)}</h3><div class="community-row-meta"><span>Score ${esc(record.score)}</span><span>${esc(record.room_name)}</span>${safeWhen(record.played_at)}</div></div></article>`).join("") || empty(state.user ? "No completed rounds yet." : "Sign in or enter as Guest to save scores.")}</div>`);
}

async function catClashPage() {
  setPage(`<section class="cat-clash-page"><div class="cat-clash-heading"><div><p class="community-kicker">GOHO PARTY · GAME 001</p><h1>GOHO Cat Clash</h1><p>Run up, collide, and stay on the platform.</p></div><div class="cat-clash-status" id="catClashStatus">CONNECTING</div></div><div id="catClashMount"></div></section>`);
  try {
    const module = await import("./cat-clash.js?v=5");
    if (!document.querySelector("#catClashMount")) return;
    state.catClashCleanup = module.mountCatClash(document.querySelector("#catClashMount"));
  } catch (error) {
    const mount = document.querySelector("#catClashMount");
    if (mount) mount.innerHTML = `<div class="community-notice error">Game renderer could not start: ${esc(error.message)}</div>`;
  }
}

function connectRoom(roomId, mode) {
  const target = new URL(`/api/rooms/${encodeURIComponent(roomId)}/ws`, apiBase);
  target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(target);
  state.socket = socket;
  socket.addEventListener("open", () => { const status = document.querySelector("#roomConnection"); if (status) status.innerHTML = `<i class="community-status-dot"></i> CONNECTED`; });
  socket.addEventListener("close", () => { const status = document.querySelector("#roomConnection"); if (status) status.textContent = "DISCONNECTED"; });
  socket.addEventListener("message", (event) => {
    let data; try { data = JSON.parse(event.data); } catch { return; }
    if (data.type === "chat:message") appendMessage(data.message);
    if (data.type === "presence:update") {
      const users = data.users || [];
      const unique = [...new Map(users.map((user) => [user.userId, user])).values()];
      const list = document.querySelector("#roomMembers");
      if (list) list.innerHTML = unique.map((user) => `<div class="community-member"><span>${avatar(user.avatarKey, user.nickname, false, true)}${esc(user.nickname)}</span></div>`).join("") || empty("No one is currently connected.");
      const count = document.querySelector("#voiceParticipantCount");
      if (count) count.textContent = String(unique.length);
    }
    if (data.type === "error") showNotice(data.message, true);
  });
}

function appendMessage(message) {
  const box = document.querySelector("#roomChat");
  if (!box) return;
  if (box.querySelector(".community-empty")) box.innerHTML = "";
  const item = document.createElement("p");
  item.className = "community-message";
  item.innerHTML = `<span class="community-message-head">${avatar(message.avatarKey, message.nickname, false, true)}<strong>${esc(message.nickname)}</strong><time>${esc(new Date(message.createdAt).toLocaleTimeString())}</time></span><br>${esc(message.body)}`;
  box.append(item); box.scrollTop = box.scrollHeight;
}

function connectArena(roomId, mode) {
  const canvas = document.querySelector("#arenaCanvas");
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx) return;
  const target = new URL(`/api/rooms/${encodeURIComponent(roomId)}/ws`, apiBase);
  target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
  const socket = new WebSocket(target);
  state.socket = socket;
  const players = new Map();
  let coins = [];
  let active = false;
  let score = 0;
  let x = 500; let y = 325;
  socket.addEventListener("open", () => { const status = document.querySelector("#arenaConnection"); if (status) status.textContent = "CONNECTED"; });
  socket.addEventListener("close", () => { const status = document.querySelector("#arenaConnection"); if (status) status.textContent = "DISCONNECTED"; });
  socket.addEventListener("message", (event) => {
    let data; try { data = JSON.parse(event.data); } catch { return; }
    if (data.type === "system:ready") { x = data.player.x; y = data.player.y; players.set(data.player.userId, data.player); }
    if (data.type === "presence:update") { for (const person of data.users || []) players.set(person.userId, person); for (const id of players.keys()) if (!(data.users || []).some((person) => person.userId === id)) players.delete(id); }
    if (data.type === "player:moved") players.set(data.player.userId, data.player);
    if (data.type === "game:state") { active = Boolean(data.state?.active); coins = data.state?.coins || []; for (const player of data.players || []) players.set(player.userId, player); }
    if (data.type === "game:coin") { coins = coins.filter((coin) => coin.id !== data.coinId); const me = players.get(state.user?.id); if (data.userId === state.user?.id) score = data.score; const label = document.querySelector("#arenaScore"); if (label && data.userId === state.user?.id) label.textContent = `SCORE ${score}`; const count = document.querySelector("#arenaCoins"); if (count) count.textContent = `COINS ${data.remaining}`; }
    if (data.type === "game:finished") { active = false; showNotice(`Round complete. ${data.scores?.map((item) => `${item.nickname}: ${item.score}`).join(" · ") || "Scores saved."}`); }
    if (data.type === "error") showNotice(data.message, true);
    draw();
  });
  function draw() {
    if (!canvas.isConnected) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "rgba(130,216,255,.07)"; ctx.lineWidth = 1;
    for (let gx = 0; gx <= canvas.width; gx += 50) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, canvas.height); ctx.stroke(); }
    for (let gy = 0; gy <= canvas.height; gy += 50) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(canvas.width, gy); ctx.stroke(); }
    if (mode === "game") for (const coin of coins) { ctx.beginPath(); ctx.arc(coin.x, coin.y, 7, 0, Math.PI * 2); ctx.fillStyle = "#ffcf78"; ctx.shadowColor = "#ffb84e"; ctx.shadowBlur = 14; ctx.fill(); ctx.shadowBlur = 0; }
    for (const person of players.values()) {
      ctx.beginPath(); ctx.arc(person.x, person.y, person.userId === state.user?.id ? 13 : 11, 0, Math.PI * 2); ctx.fillStyle = person.userId === state.user?.id ? "#8ce1ff" : "#9affcc"; ctx.fill();
      ctx.font = "12px DM Mono, monospace"; ctx.textAlign = "center"; ctx.fillStyle = "#e8f5ff"; ctx.fillText(person.nickname, person.x, person.y - 19);
    }
    state.arenaFrame = requestAnimationFrame(draw);
  }
  canvas.addEventListener("pointerdown", () => canvas.focus());
  const keyHandler = (event) => {
    if (!canvas.isConnected || document.activeElement !== canvas || !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "w", "a", "s", "d", "W", "A", "S", "D", " "].includes(event.key)) return;
    event.preventDefault();
    const step = event.shiftKey ? 24 : 12;
    if (event.key === "ArrowUp" || event.key.toLowerCase() === "w") y -= step;
    if (event.key === "ArrowDown" || event.key.toLowerCase() === "s") y += step;
    if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") x -= step;
    if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") x += step;
    x = Math.max(20, Math.min(980, x)); y = Math.max(20, Math.min(630, y));
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: "player:move", x, y }));
      if (mode === "game" && active) socket.send(JSON.stringify({ type: "game:collect" }));
    }
  };
  document.addEventListener("keydown", keyHandler);
  window.addEventListener("hashchange", () => document.removeEventListener("keydown", keyHandler), { once: true });
  state.arenaFrame = requestAnimationFrame(draw);
}

function stopRealtime() {
  if (state.catClashCleanup) { state.catClashCleanup(); state.catClashCleanup = null; }
  if (state.arenaFrame) cancelAnimationFrame(state.arenaFrame);
  state.arenaFrame = 0;
  if (state.socket) { try { state.socket.close(); } catch {} state.socket = null; }
}

function showNotice(message, isError = false) {
  const existing = root.querySelector(".community-notice.live");
  if (existing) existing.remove();
  const node = document.createElement("div");
  node.className = `community-notice live${isError ? " error" : " success"}`;
  node.textContent = message;
  root.prepend(node);
}

async function loadSession() {
  try {
    const data = await request("/api/me");
    state.user = data.user; state.profile = data.profile;
    apiState.textContent = "TEST API · ONLINE";
  } catch {
    state.user = null; state.profile = null;
    try { await request("/api/health"); apiState.textContent = "TEST API · ONLINE"; }
    catch { apiState.textContent = "TEST API · OFFLINE"; }
  }
}

root.addEventListener("click", async (event) => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  try {
    if (action === "guest") {
      await request("/api/auth/sign-in/anonymous", { method: "POST", body: {} });
      await loadSession(); state.notice = "Guest session restored from GOHO PARTY TEST API."; location.hash = "home"; return;
    }
    if (action === "sign-out") {
      await request("/api/auth/sign-out", { method: "POST", body: {} });
      state.user = null; state.profile = null; state.notice = "Signed out."; location.hash = "home"; updateAccount(); await render(); return;
    }
    if (action === "start-game") {
      state.socket?.send(JSON.stringify({ type: "game:start" })); return;
    }
    if (action.startsWith("like-post:")) {
      const id = action.split(":")[1]; await request(`/api/forum/posts/${encodeURIComponent(id)}/like`, { method: "POST", body: {} }); await render(); return;
    }
    if (action.startsWith("report-post:")) {
      const reason = prompt("Why are you reporting this post?"); if (!reason) return;
      const id = action.split(":")[1]; await request(`/api/forum/posts/${encodeURIComponent(id)}/report`, { method: "POST", body: { reason } }); showNotice("Report submitted."); return;
    }
    if (action === "delete-post") {
      if (!confirm("Delete this post?")) return;
      await request(`/api/forum/posts/${encodeURIComponent(target.dataset.id)}`, { method: "DELETE" }); state.notice = "Post deleted."; location.hash = "forum"; return;
    }
    if (action === "delete-comment") {
      if (!confirm("Delete this comment?")) return;
      await request(`/api/forum/comments/${encodeURIComponent(target.dataset.id)}`, { method: "DELETE" }); await render(); return;
    }
    if (action.startsWith("edit-comment:")) {
      const id = action.slice("edit-comment:".length);
      const body = prompt("Edit your comment:");
      if (body === null) return;
      await request(`/api/forum/comments/${encodeURIComponent(id)}`, { method: "PUT", body: { body } });
      await render();
      return;
    }
    if (action === "reply-comment") {
      const form = root.querySelector('[data-form="comment"]');
      if (form) { form.querySelector('[name="parentId"]').value = target.dataset.parent; form.querySelector("textarea").focus(); }
      return;
    }
    if (action.startsWith("toggle-ban:")) {
      const [, userId, status] = action.split(":");
      await request(`/api/admin/users/${encodeURIComponent(userId)}/status`, { method: "PATCH", body: { status } }); await render(); return;
    }
    if (action.startsWith("review-report:")) {
      const reportId = action.split(":")[1]; await request("/api/admin/reports/review", { method: "POST", body: { reportId, status: "closed" } }); await render(); return;
    }
    if (action.startsWith("voice-join:")) {
      const id = action.slice("voice-join:".length);
      await request(`/api/voice/rooms/${encodeURIComponent(id)}/join`, { method: "POST", body: {} });
      if (route() === `voice-room/${id}`) await render();
      else location.hash = `voice-room/${id}`;
      return;
    }
    if (action.startsWith("voice-leave:")) {
      const id = action.slice("voice-leave:".length);
      await request(`/api/voice/rooms/${encodeURIComponent(id)}/leave`, { method: "POST", body: {} });
      location.hash = "voice";
      return;
    }
    if (action.startsWith("forum-page:")) {
      const page = action.slice("forum-page:".length);
      const query = new URLSearchParams(location.search).get("q") || "";
      location.search = `?q=${encodeURIComponent(query)}&page=${encodeURIComponent(page)}`;
      return;
    }
    if (action.startsWith("room-moderate:")) {
      const [, roomId, userId, moderationAction] = action.split(":");
      await request(`/api/rooms/${encodeURIComponent(roomId)}/moderation`, { method: "POST", body: { userId, action: moderationAction, minutes: 10 } });
      state.notice = moderationAction === "mute" ? "Member muted for 10 minutes." : "Member banned from this room.";
      await render();
      return;
    }
    if (action.startsWith("leave-room:")) {
      const id = action.slice("leave-room:".length);
      await request(`/api/rooms/${encodeURIComponent(id)}/leave`, { method: "POST", body: {} });
      location.hash = "rooms";
      return;
    }
    if (action.startsWith("chat-history:")) {
      const roomId = action.slice("chat-history:".length);
      const box = document.querySelector("#roomChat");
      if (!box || target.disabled) return;
      target.disabled = true;
      const firstMessage = box.querySelector(".community-message");
      const firstTime = firstMessage?.querySelector("time");
      const cursor = firstTime?.dataset.cursor;
      if (!cursor) { target.remove(); return; }
      const oldHeight = box.scrollHeight;
      const data = await request(`/api/rooms/${encodeURIComponent(roomId)}/messages?limit=50&before=${encodeURIComponent(cursor)}`);
      const rows = data.messages || [];
      const html = rows.map((message) => `<p class="community-message"><span class="community-message-head">${avatar(message.avatar_key, message.nickname, false, true)}<strong>${esc(message.nickname)}</strong><time data-cursor="${esc(message.created_at)}">${esc(new Date(message.created_at).toLocaleTimeString())}</time></span><br>${esc(message.body)}</p>`).join("");
      if (html) box.insertAdjacentHTML("afterbegin", html);
      box.scrollTop = box.scrollHeight - oldHeight;
      const nextCursor = rows[0]?.created_at;
      if (!nextCursor || rows.length < 50) target.remove();
      else target.disabled = false;
      const newFirstTime = box.querySelector(".community-message time");
      if (newFirstTime && nextCursor) newFirstTime.dataset.cursor = nextCursor;
      return;
    }
  } catch (error) { showNotice(error.message, true); }
});

root.addEventListener("submit", async (event) => {
  const form = event.target.closest("form[data-form]");
  if (!form) return;
  event.preventDefault();
  const formData = new FormData(form);
  const value = (key) => String(formData.get(key) || "");
  try {
    if (form.dataset.form === "auth") {
      const mode = event.submitter?.dataset.authMode || "signin";
      const body = { email: value("email"), password: value("password") };
      if (mode === "signup" || mode === "upgrade") await request("/api/auth/sign-up/email", { method: "POST", body: { ...body, name: value("name") || state.profile?.nickname || value("email").split("@")[0] } });
      else await request("/api/auth/sign-in/email", { method: "POST", body });
      await loadSession(); state.notice = mode === "upgrade" ? "Account upgraded. Guest activity is linked to this account." : "Signed in."; location.hash = "profile"; return;
    }
    if (form.dataset.form === "create-room") {
      const room = await request("/api/rooms", { method: "POST", body: { name: value("name"), description: value("description"), kind: value("kind") } });
      location.hash = `${room.room.kind === "voice" ? "voice-room" : "room"}/${room.room.id}`; return;
    }
    if (form.dataset.form === "chat") {
      if (!state.socket || state.socket.readyState !== WebSocket.OPEN) throw new Error("Room connection is not ready.");
      state.socket.send(JSON.stringify({ type: "chat:send", body: value("body") })); form.reset(); return;
    }
    if (form.dataset.form === "search") { location.search = `?q=${encodeURIComponent(value("q"))}`; return; }
    if (form.dataset.form === "post") {
      const body = { categoryId: value("categoryId"), title: value("title"), body: value("body") };
      if (form.dataset.id) await request(`/api/forum/posts/${encodeURIComponent(form.dataset.id)}`, { method: "PUT", body });
      else { const result = await request("/api/forum/posts", { method: "POST", body }); location.hash = `post/${result.id}`; return; }
      location.hash = `post/${form.dataset.id}`; return;
    }
    if (form.dataset.form === "comment") {
      await request(`/api/forum/posts/${encodeURIComponent(form.dataset.id)}/comments`, { method: "POST", body: { body: value("body"), parentId: value("parentId") || null } }); await render(); return;
    }
    if (form.dataset.form === "profile") {
      await request("/api/profile", { method: "PUT", body: { nickname: value("nickname"), bio: value("bio") } });
      const image = formData.get("avatar");
      if (image instanceof File && image.size) { const avatarData = new FormData(); avatarData.set("avatar", image); await request("/api/profile/avatar", { method: "POST", body: avatarData }); }
      await loadSession(); state.notice = "Profile saved."; await render(); return;
    }
    if (form.dataset.form === "settings") {
      let settings;
      try { settings = JSON.parse(value("settings")); }
      catch { throw new Error("Settings must be valid JSON."); }
      await request("/api/settings", { method: "PUT", body: { settings } });
      state.notice = "Settings saved.";
      await profilePage();
      return;
    }
    if (form.dataset.form === "live") {
      const room = await request("/api/live/rooms", { method: "POST", body: { title: value("title"), description: value("description") } });
      location.hash = `live-room/${room.id}`; return;
    }
  } catch (error) { showNotice(error.message, true); }
});

async function initialize() {
  try { await request("/api/health"); apiState.textContent = "TEST API · ONLINE"; }
  catch { apiState.textContent = "TEST API · OFFLINE"; }
  await loadSession();
  updateAccount();
  await render();
}

window.addEventListener("hashchange", () => { void render(); });
void initialize();
