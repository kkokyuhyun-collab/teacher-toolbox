// 모든 화면이 함께 쓰는 것
const server = supabase.createClient(MY.serverUrl, MY.serverKey);
const $ = (s, root = document) => root.querySelector(s);
document.documentElement.style.setProperty("--mine", MY.color);

// 화면 조각을 만든다. 글은 항상 textContent로 넣어, 학생이 쓴 코드가 실행되지 않게 한다.
function make(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v === true) el.setAttribute(k, "");
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  for (const c of children) if (c != null) el.append(c);
  return el;
}

const photoUrl = (code, photo, small) =>
  server.storage.from("wall").getPublicUrl(`${code}/${photo}${small ? "_s" : ""}.jpg`).data.publicUrl;
const studentUrl = (code) => new URL(`w.html?c=${code}`, location.href).href;

let toastTimer;
function toast(text) {
  let t = $("#toast");
  if (!t) { t = make("div", { id: "toast", role: "status" }); document.body.append(t); }
  t.textContent = text;
  t.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("on"), 3200);
}

// 글을 벽에 붙인다. 이미 붙은 글은 그대로 두고 달라진 것만 고친다.
class Board {
  constructor(el, code, tools) {
    this.el = el; this.code = code; this.tools = tools; this.cards = new Map(); this.posts = [];
    let last = 0;
    new ResizeObserver(() => { const n = this.count(); if (n !== last) { last = n; this.layout(); } }).observe(el);
  }
  count() { return Math.max(1, Math.floor((this.el.clientWidth + 14) / 254)); }
  update(posts) {
    const ids = new Set(posts.map((p) => p.id));
    for (const [id, c] of this.cards) if (!ids.has(id)) { c.el.remove(); this.cards.delete(id); }
    for (const p of posts) {
      const c = this.cards.get(p.id);
      if (c && c.hidden === p.hidden) continue;
      const el = this.card(p);
      if (c) c.el.replaceWith(el);
      else if (this.posts.length) el.classList.add("new");
      this.cards.set(p.id, { el, hidden: p.hidden });
    }
    this.posts = posts;
    this.layout();
  }
  card(p) {
    const tint = [...p.nickname].reduce((a, c) => a + c.codePointAt(0), 0) % 5;
    const el = make("article", { class: `post t${tint}${p.hidden ? " hidden" : ""}` });
    if (p.photo) {
      const open = make("button", { class: "photo", type: "button", "aria-label": `${p.nickname}의 사진 크게 보기`,
        onclick: () => showPhoto(photoUrl(this.code, p.photo), p.nickname) });
      open.append(make("img", { src: photoUrl(this.code, p.photo, true), alt: `${p.nickname}의 사진`, loading: "lazy" }));
      el.append(open);
    }
    if (p.body) el.append(make("p", {}, p.body));
    const foot = make("footer", {}, make("span", {}, p.nickname));
    if (this.tools) foot.append(this.tools(p));
    el.append(foot);
    return el;
  }
  layout() {
    const n = this.count();
    while (this.el.children.length > n) this.el.lastChild.remove();
    while (this.el.children.length < n) this.el.append(make("div", { class: "col" }));
    const cols = [...this.el.children], h = cols.map(() => 0);
    const want = cols.map(() => []);
    for (const p of this.posts) {
      const i = h.indexOf(Math.min(...h));
      want[i].push(this.cards.get(p.id).el);
      h[i] += 60 + (p.photo ? 190 : 0) + Math.ceil(p.body.length / 15) * 26;
    }
    want.forEach((els, i) => els.forEach((el, k) => {
      if (cols[i].children[k] !== el) cols[i].insertBefore(el, cols[i].children[k] || null);
    }));
  }
}

function showPhoto(src, who) {
  const d = make("dialog", { class: "viewer", "aria-label": `${who}의 사진` });
  d.append(make("img", { src, alt: `${who}의 사진` }), make("button", { class: "btn", type: "button", onclick: () => d.close() }, "닫기"));
  d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
  d.addEventListener("close", () => d.remove());
  document.body.append(d);
  d.showModal();
}

// 몇 초마다 확인한다. 화면을 안 보고 있으면 쉬고, 오류가 나면 간격을 늘린다.
function poll(fn, seconds = 4) {
  let wait = seconds, timer;
  const tick = async () => {
    clearTimeout(timer);
    if (!document.hidden) {
      try { await fn(); wait = seconds; } catch { wait = Math.min(wait * 2, 60); }
    }
    timer = setTimeout(tick, (wait + Math.random()) * 1000);
  };
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  tick();
  return tick;
}
