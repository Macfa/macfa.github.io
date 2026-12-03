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
