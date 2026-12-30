const code = new URLSearchParams(location.search).get("c") || "";
const dialog = $("#form"), form = $("form", dialog), err = $(".error", form);
const board = new Board($("#posts"), code);
let seen = 0, photo = null;

const refresh = poll(async () => {
  const { data, error } = await server.rpc("read_wall", { p_code: code, p_seen: seen });
  if (error) { if (!seen) $("#empty").textContent = "연결하지 못했습니다. 자동으로 다시 해 봅니다."; throw error; }
  if (!data) {
    $("#empty").hidden = false;
    $("#empty").textContent = "없는 담벼락입니다. 선생님께 QR을 다시 보여 달라고 하세요.";
    $("#write").hidden = true;
    board.update([]);
    return;
  }
  if (!data.title) return;               // 바뀐 것이 없다
  seen = data.version;
  document.title = $("h1").textContent = data.title;
  $("#question").textContent = data.question;
  $("#write").hidden = !data.is_open;
  $("#empty").hidden = data.posts.length > 0;
  $("#empty").textContent = data.is_open ? "아직 글이 없습니다. 첫 글을 붙여 보세요." : "글이 없는 담벼락입니다.";
  board.update(data.posts);
}, 4);

// 사진을 줄인다. 다시 그리는 과정에서 찍은 장소 정보도 사라진다.
async function shrink(file, size, quality) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, size / Math.max(img.width, img.height));
  const c = make("canvas", { width: Math.round(img.width * k), height: Math.round(img.height * k) });
  const g = c.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("blob"))), "image/jpeg", quality));
}

form.photo.addEventListener("change", async () => {
  const file = form.photo.files[0], view = $("#preview");
  photo = null; view.hidden = true; err.textContent = "";
  if (!file) return;
  $("#send").disabled = true;
  try {
    let big = await shrink(file, 1280, 0.72);
    if (big.size > 700_000) big = await shrink(file, 1000, 0.5);
    photo = { big, small: await shrink(file, 480, 0.6) };
    view.src = URL.createObjectURL(photo.small);
    view.hidden = false;
  } catch {
    form.photo.value = "";
    err.textContent = "이 사진은 열 수 없습니다. 화면을 캡처해서 올려 보세요.";
  }
  $("#send").disabled = false;
});

const SAY = {
  WALL_CLOSED: "선생님이 글 받기를 마쳤습니다.",
  WALL_FULL: "담벼락이 가득 찼습니다.",
  TOO_FAST: "글이 한꺼번에 몰렸습니다. 1분 뒤에 다시 붙여 주세요.",
  WALL_NOT_FOUND: "담벼락이 없어졌습니다.",
};
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  err.textContent = "";
  const nickname = form.nickname.value.trim(), body = form.body.value.trim();
  if (!nickname) { err.textContent = "별명을 적어 주세요."; return; }
  if (!body && !photo) { err.textContent = "글을 적거나 사진을 골라 주세요."; return; }
  $("#send").disabled = true; $("#send").textContent = "붙이는 중";
  try {
    let name = null;
    if (photo) {
      name = randomId();
      const up = (n, blob) => server.storage.from("wall").upload(`${code}/${n}.jpg`, blob, { contentType: "image/jpeg", cacheControl: "3600" });
      const done = await Promise.all([up(name, photo.big), up(`${name}_s`, photo.small)]);
      for (const d of done) if (d.error) throw d.error;
    }
    const { data, error } = await server.rpc("add_post", { p_code: code, p_nickname: nickname, p_body: body, p_photo: name });
    if (error) throw error;
    form.body.value = form.photo.value = ""; photo = null; $("#preview").hidden = true;
    dialog.close();
    toast(data === "waiting" ? "보냈습니다. 선생님이 확인하면 보입니다." : "붙였습니다.");
    refresh();
  } catch (x) {
    err.textContent = SAY[x.message] || "붙이지 못했습니다. 쓴 글은 그대로 있으니 다시 눌러 주세요.";
  }
  $("#send").disabled = false; $("#send").textContent = "붙이기";
});

// http 주소에서도 되도록 randomUUID 대신 직접 만든다.
function randomId() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
$("#write").onclick = () => dialog.showModal();
$("#cancel").onclick = () => dialog.close();
