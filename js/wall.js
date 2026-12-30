const id = new URLSearchParams(location.search).get("id");
const fail = (error) => { if (error) { toast("처리하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요."); throw error; } };

// 지우기 전에 한 번 묻는다.
function ask(title, text) {
  const d = $("#ask");
  $("h2", d).textContent = title; $("p", d).textContent = text;
  d.showModal();
  return new Promise((done) => {
    d.onclose = () => done(d.returnValue === "yes");
    d.returnValue = "";
    for (const b of d.querySelectorAll("button")) b.onclick = () => d.close(b.value);
  });
}

async function start() {
  const { data } = await server.auth.getSession();
  if (!data.session) return location.replace("index.html");
  if (id) showBoard(); else showList();
}

// 목록과 새로 만들기 ------------------------------------------------
async function showList() {
  $("#list").hidden = false;
  const { data, error } = await server.from("walls")
    .select("id, title, is_open, created_at, posts(count)").order("created_at", { ascending: false });
  fail(error);
  $("#walls").replaceChildren(...(data.length ? data.map((w) => make("li", {},
    make("a", { href: `wall.html?id=${w.id}` },
      make("strong", {}, w.title),
      make("span", {}, `글 ${w.posts[0].count}개`),
      make("span", {}, w.is_open ? "글 받는 중" : "마감"),
      make("time", {}, new Date(w.created_at).toLocaleDateString("ko-KR", { month: "long", day: "numeric" }))))) :
    [make("li", { class: "none" }, "아직 없습니다. 제목을 적고 만들면 학생에게 보여 줄 QR이 나옵니다.")]));
}
$("#create").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = $("button", f);
  btn.disabled = true;
  const { data, error } = await server.from("walls")
    .insert({ title: f.title.value.trim(), question: f.question.value.trim(), approve: f.approve.checked })
    .select("id").single();
  btn.disabled = false;
  fail(error);
  location.href = `wall.html?id=${data.id}`;
});

// 담벼락 하나 --------------------------------------------------------
async function showBoard() {
  let wall, posts = [], seen = 0;
  const first = await server.from("walls").select("*").eq("id", id).maybeSingle();
  if (!first.data) return location.replace("wall.html");
  wall = first.data;
  $("#board").hidden = false;

  const link = studentUrl(wall.code), qr = qrcode(0, "M");
  qr.addData(link); qr.make();
  $("#qr").innerHTML = $("#bigqr").innerHTML = qr.createSvgTag({ scalable: true, margin: 2 });
  $("#qr").onclick = () => {
    const d = make("dialog", { class: "viewer bigqr", "aria-label": "학생이 들어올 QR" }, $("#qr svg").cloneNode(true),
      make("button", { class: "btn", type: "button", onclick: () => d.close() }, "닫기"));
    d.addEventListener("close", () => d.remove());
    document.body.append(d); d.showModal();
  };

  const setPost = async (p, hidden) => { fail((await server.from("posts").update({ hidden }).eq("id", p.id)).error); refresh(); };
  const board = new Board($("#posts"), wall.code, (p) => make("span", { class: "tools" },
    make("button", { type: "button", onclick: () => setPost(p, !p.hidden) }, p.hidden ? "보이기" : "숨기기"),
    make("button", { type: "button", onclick: async () => {
      if (!(await ask("이 글을 지울까요?", "글과 사진이 모두 사라지고 되돌릴 수 없습니다."))) return;
      if (p.photo) fail((await server.storage.from("wall").remove([`${wall.code}/${p.photo}.jpg`, `${wall.code}/${p.photo}_s.jpg`])).error);
      fail((await server.from("posts").delete().eq("id", p.id)).error);
      refresh();
    } }, "지우기")));

  const load = async () => {
    const w = await server.from("walls").select("*").eq("id", id).single();
    if (w.error) throw w.error;
    if (w.data.version === seen) return;
    const p = await server.from("posts").select("*").eq("wall_id", id).order("created_at");
    if (p.error) throw p.error;
    wall = w.data; posts = p.data; seen = wall.version;
    draw();
  };
  const draw = () => {
    document.title = $("#board h1").textContent = wall.title;
    $("#question").textContent = wall.question;
    const waiting = posts.filter((p) => p.hidden).length;
    $("#state").textContent = `글 ${posts.length - waiting}개${waiting ? `, 숨은 글 ${waiting}개` : ""}${wall.is_open ? "" : ", 마감됨"}`;
    $("#open").textContent = wall.is_open ? "그만 받기" : "다시 받기";
    $("#approve").textContent = wall.approve ? "바로 보여 주기" : "확인하고 보여 주기";
    $("#empty").hidden = posts.length > 0;
    board.update(posts);
  };
  const refresh = poll(load, 3);

  const change = async (what, said) => { fail((await server.from("walls").update(what).eq("id", id)).error); toast(said); refresh(); };
  $("#open").onclick = () => change({ is_open: !wall.is_open }, wall.is_open ? "이제 학생이 글을 올릴 수 없습니다." : "학생이 다시 글을 올릴 수 있습니다.");
  $("#approve").onclick = () => change({ approve: !wall.approve }, wall.approve ? "새 글이 바로 보입니다." : "새 글은 숨겨진 채로 들어옵니다.");
  $("#full").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
  $("#copy").onclick = async () => {
    try { await navigator.clipboard.writeText(link); toast("학생용 주소를 복사했습니다."); } catch { prompt("이 주소를 복사하세요.", link); }
  };
  $("#save").onclick = () => {
    // 엑셀이 글을 수식으로 읽지 않게 막는다.
    const cell = (v) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replaceAll('"', '""')}"`;
    const rows = [["시각", "별명", "글", "사진", "숨김"], ...posts.map((p) => [new Date(p.created_at).toLocaleString("ko-KR"),
      p.nickname, p.body, p.photo ? photoUrl(wall.code, p.photo) : "", p.hidden ? "숨김" : ""])];
    const url = URL.createObjectURL(new Blob(["\ufeff" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" }));
    make("a", { href: url, download: `${wall.title.replace(/[\\/:*?"<>|]/g, " ")}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $("#remove").onclick = async () => {
    if (!(await ask("담벼락을 통째로 지울까요?", `글 ${posts.length}개와 사진이 모두 사라지고 되돌릴 수 없습니다.`))) return;
    // 올리다 만 사진까지 남기지 않으려고 폴더를 뒤져서 지운다.
    for (;;) {
      const { data, error } = await server.storage.from("wall").list(wall.code, { limit: 100 });
      fail(error);
      if (!data.length) break;
      const gone = await server.storage.from("wall").remove(data.map((f) => `${wall.code}/${f.name}`));
      fail(gone.error);
      if (!gone.data.length) break;
    }
    fail((await server.from("walls").delete().eq("id", id)).error);
    location.replace("wall.html");
  };
}
start();
