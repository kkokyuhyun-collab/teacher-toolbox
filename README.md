# 나만의 교사 도구함

수업과 업무에 쓰는 도구를 모아 두는 개인용 웹앱입니다. 첫 도구로 학생들의 글과 사진을 모으는 담벼락이 들어 있습니다.

## 내 것으로 바꾸기
1. Supabase에 무료 프로젝트를 만들고, SQL Editor에서 `supabase/setup.sql`을 실행합니다.
2. Authentication > Sign In / Providers에서 **Allow new users to sign up을 끕니다.** 켜 두면 아무나 가입할 수 있습니다.
3. Authentication > Users에서 내 계정을 만듭니다.
4. `js/config.js`에 내 프로젝트 주소와 공개 키(`sb_publishable_`)를 넣습니다. 비밀 키(`sb_secret_`)는 넣지 않습니다.

학생 명단, 성적, 상담 기록은 넣지 마세요.

## 함께 쓴 것
supabase-js(MIT), qrcode-generator(MIT), Pretendard(SIL OFL 1.1)
