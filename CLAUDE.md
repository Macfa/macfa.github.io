@AGENTS.md

# 글 작성 규칙

- 글은 바로 게시하지 않는다. 새 글과 기존 글 수정 모두 `drafts/`에 초안으로 작성한다.
  - 경로는 `content/`와 같은 구조: `drafts/tech/<category>/<slug>.md`, `drafts/projects/<slug>.md`
  - frontmatter에 게시 위치를 넣는다: `publish_to: tech/<category>` 또는 `publish_to: projects`
  - 기존 글을 고칠 때는 `content/`의 파일을 `drafts/`로 복사해서 고친다.
- `content/tech`, `content/projects`에 직접 쓰기·이동·삭제는 금지. `drafts/_ready/`에 파일을 직접 만드는 것도 금지. (`.claude/hooks/guard-content.py`가 차단)
- 미리보기: `npm run dev:drafts` (초안 추가·이름 변경 시 서버 재시작 필요)
- 게시: 작성자가 검토 후 게시를 요청하면 Claude가 초안을 `drafts/_ready/`로 `mv` 한다. (작성자에게 명령 입력을 넘기지 않는다)
  launchd 감시(`scripts/install-publish-watcher.sh`)가
  `scripts/publish-ready.mjs`를 실행해 `content/`로 옮기고 검증 → 해당 파일만 commit → `main`에 push 한다.
  - 실패한 초안은 `drafts/_failed/`에 `.log`와 함께 남는다. 기록은 `logs/publish.log`.
- 보안 검사 (`scripts/security-scan.mjs`)
  - 게시 전: 글 전체를 검사한다. secret(API 키·토큰·개인키·비밀번호·URL 계정 정보)은 무조건 차단.
    privacy(사설 IP·이메일·전화번호·로컬 사용자 경로)는 의도된 경우 frontmatter `security_ok: [규칙id]`로 허용한다.
    (`security_ok`는 게시할 때 지워진다)
  - push 전: `.githooks/pre-push`가 push되는 변경에서 secret을 검사한다. 새로 clone하면 `git config core.hooksPath .githooks` 필요.
  - 초안을 쓸 때부터 실제 IP·계정·개인 경로는 예시값으로 바꿔 적는다.
