// 내 도구함 설정. 이 파일만 고치면 내 것이 된다.
const MY = {
  title: "나만의 교사 도구함",
  owner: "김교사",
  color: "#0b6b57",   // 도구함의 바탕색. 흰 글자가 잘 보이게 진한 색으로 고른다.

  // Supabase에서 복사한 주소와 공개 키(sb_publishable_ 로 시작).
  // sb_secret_ 으로 시작하는 비밀 키는 절대 여기에 넣지 않는다.
  serverUrl: "https://rdtnxfjprbolpqaakzxm.supabase.co",
  serverKey: "sb_publishable_CRloleWeJ9zdg7nlGpYzCA_5GxrAcvv",

  // 도구함에 걸 것. group이 같은 것끼리 모인다.
  tools: [
    { group: "수업", name: "담벼락", note: "학생들의 글과 사진을 한 화면에 모은다", href: "wall.html", art: "notes" },
    { group: "바로가기", name: "구글 클래스룸", href: "https://classroom.google.com" },
    { group: "바로가기", name: "나이스 교육정보 개방 포털", href: "https://open.neis.go.kr" },
    { group: "바로가기", name: "에듀넷", href: "https://www.edunet.net" },
  ],
};
