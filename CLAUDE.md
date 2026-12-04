@AGENTS.md

# 글 작성 규칙

- 새 글과 수정 모두 `content/`에서 바로 작성한다. 복사본·초안 폴더를 따로 두지 않는다.
  - 경로: `content/tech/<category>/<slug>.md`, `content/projects/<slug>.md` (파일 이름은 소문자·숫자·하이픈)
  - 커밋하지 않은 새 파일·변경이 곧 초안이다. push 전에는 블로그에 나가지 않는다.
    미리보기는 `npm run dev`, 변경 확인은 `git status content/`, `git diff content/`.
  - 게시: 작성자가 요청하면 Claude가 `node scripts/publish.mjs content/<경로>.md` 를 실행한다
    (보안 검사 → 검증 → 그 파일만 commit → push). 작성자에게 명령 입력을 넘기지 않는다. 기록은 `logs/publish.log`.
  - 금지 (`.claude/hooks/guard-content.py`가 차단): `content/` 글 이동·삭제,
    `content/` 변경을 git add/commit/restore/checkout/stash, `git add -A`·`git add .`·`git commit -a`.
    코드 커밋은 항상 파일을 지정한다.
- `drafts/`는 예전 초안 보관용이다. 작성자가 지목하지 않는 한 건드리지 않는다. (`npm run dev:drafts`로 미리보기만 가능)
- 작성자가 지목하지 않은 글은 건드리지 않는다.
- 블로그 기능(코드)을 바꿔서 게시된 글의 보이는 모양이 달라지면, 그 글 수정을 먼저(또는 함께) 게시한다.
  코드만 먼저 push해서 게시된 글이 깨진 채로 보이게 하지 않는다.
- 보안 검사 (`scripts/security-scan.mjs`)
  - 게시 전(`publish.mjs`)과 커밋 전(`.githooks/pre-commit`): `content/`의 글 전체를 검사한다.
    secret(API 키·토큰·개인키·비밀번호·URL 계정 정보)은 무조건 차단.
    privacy(사설 IP·이메일·전화번호·로컬 사용자 경로)는 의도된 경우 frontmatter `security_ok: [규칙id]`로 허용한다.
    (`security_ok`는 게시할 때 지워진다)
  - push 전: `.githooks/pre-push`가 push되는 변경에서 secret을 검사한다. 두 hook 모두 새로 clone하면 `git config core.hooksPath .githooks` 필요.
  - 글을 쓸 때부터 실제 IP·계정·개인 경로는 예시값으로 바꿔 적는다.
