@AGENTS.md

# 글 작성 규칙

- **새 글**은 `drafts/`에 초안으로 작성한다.
  - 경로는 `content/`와 같은 구조: `drafts/tech/<category>/<slug>.md`, `drafts/projects/<slug>.md`
  - frontmatter에 게시 위치를 넣는다: `publish_to: tech/<category>` 또는 `publish_to: projects`
  - 게시: 작성자가 요청하면 Claude가 초안을 `drafts/_ready/`로 `mv` 한다. (작성자에게 명령 입력을 넘기지 않는다)
    launchd 감시(`scripts/install-publish-watcher.sh`)가
    `scripts/publish-ready.mjs`를 실행해 `content/`로 옮기고 검증 → 해당 파일만 commit → `main`에 push 한다.
  - 실패한 초안은 `drafts/_failed/`에 `.log`와 함께 남는다. 기록은 `logs/publish.log`.
- **게시된 글 수정**은 `content/`의 그 파일을 바로 고친다. 복사본을 만들지 않는다.
  - push 전까지 커밋하지 않은 변경이 곧 초안이다. 미리보기는 `npm run dev`, 변경 확인은 `git diff content/`.
  - 게시: 작성자가 요청하면 `node scripts/publish-edit.mjs content/<경로>.md` (보안 검사 → 검증 → 그 파일만 commit → push).
  - `content/`에 새 글 만들기·이동·삭제, `content/` 변경을 git add/commit/restore/checkout/stash 하는 것은 금지.
    `git add -A`, `git add .`, `git commit -a`도 금지 — 커밋은 항상 파일을 지정한다. (`.claude/hooks/guard-content.py`가 차단)
- 작성자가 지목하지 않은 초안·글은 건드리지 않는다.
- 블로그 기능(코드)을 바꿔서 게시된 글의 보이는 모양이 달라지면, 그 글 수정을 먼저(또는 함께) 게시한다.
  코드만 먼저 push해서 게시된 글이 깨진 채로 보이게 하지 않는다.
- 보안 검사 (`scripts/security-scan.mjs`)
  - 게시 전: 글 전체를 검사한다. secret(API 키·토큰·개인키·비밀번호·URL 계정 정보)은 무조건 차단.
    privacy(사설 IP·이메일·전화번호·로컬 사용자 경로)는 의도된 경우 frontmatter `security_ok: [규칙id]`로 허용한다.
    (`security_ok`는 게시할 때 지워진다)
  - push 전: `.githooks/pre-push`가 push되는 변경에서 secret을 검사한다. 새로 clone하면 `git config core.hooksPath .githooks` 필요.
  - 초안을 쓸 때부터 실제 IP·계정·개인 경로는 예시값으로 바꿔 적는다.
