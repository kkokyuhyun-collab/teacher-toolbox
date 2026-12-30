const login = $("#login"), home = $("#home");
document.title = MY.title;
$("h1", login).textContent = $("h1", home).textContent = MY.title;
$("#today").textContent = `${MY.owner} 선생님, ${new Date().toLocaleDateString("ko-KR", { month: "long", day: "numeric", weekday: "long" })}입니다.`;

async function show() {
  const { data } = await server.auth.getSession();
  login.hidden = !!data.session;
  home.hidden = !data.session;
  if (data.session) hang();
}

// 설정에 적은 도구를 판에 건다.
async function hang() {
  const box = $("#tools");
  box.replaceChildren();
  for (const [group, tools] of Map.groupBy(MY.tools, (t) => t.group)) {
    const list = make("ul");
    for (const t of tools) {
      const outside = t.href.startsWith("http");
      list.append(make("li", { class: outside ? "tag" : "tool" },
        make("a", { href: t.href, target: outside && "_blank", rel: outside && "noopener noreferrer" },
          t.art ? make("i", { class: `art ${t.art}`, "aria-hidden": "true" }, make("b"), make("b"), make("b"), make("b"), make("b")) : null,
          make("strong", {}, t.name), t.note ? make("span", {}, t.note) : null)));
    }
    box.append(make("section", {}, make("h2", {}, group), list));
  }
}

$("form", login).addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, btn = $("button", f), err = $(".error", f);
  btn.disabled = true; err.textContent = "";
  const { error } = await server.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
  btn.disabled = false;
  if (error) {
    err.textContent = error.status === 400 ? "이메일이나 비밀번호가 맞지 않습니다." : "서버에 연결하지 못했습니다. 잠시 뒤 다시 눌러 주세요.";
    return;
  }
  f.reset();
  show();
});
$("#logout").addEventListener("click", async () => { await server.auth.signOut(); show(); });
show();
