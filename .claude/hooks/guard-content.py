#!/usr/bin/env python3
"""PreToolUse guard for the blog.

  - drafts/                        : new posts. Moving one into drafts/_ready publishes it
                                     (launchd watcher -> content/).
  - content/tech, content/projects : published posts. Editing an existing post in place is
                                     allowed: the uncommitted change is the draft. Creating,
                                     moving or deleting posts there is denied.
                                     Committing a change there happens only through
                                     scripts/publish-edit.mjs (when the author asks), so git
                                     commands that would stage, commit or throw away those
                                     changes are denied.
  - drafts/_ready                  : writing new files there directly is denied.
"""
import json
import os
import re
import shlex
import sys

BLOG = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", ".."))
PROTECTED = [
    os.path.join(BLOG, "content", "tech"),
    os.path.join(BLOG, "content", "projects"),
    os.path.join(BLOG, "drafts", "_ready"),
]
RAW_MARKERS = re.compile(r"(content/(tech|projects)|drafts/_ready)(/|\b|$)")

REASON = (
    "블로그 규칙: 새 글은 macfa-blog/drafts/ 에 쓰고, 게시 요청 시 drafts/_ready/ 로 mv 한다. "
    "게시된 글은 content/ 의 기존 파일을 Edit로 바로 고치고(새로 만들기·이동·삭제 금지), "
    "게시 요청 시 `node scripts/publish-edit.mjs <content 경로>` 로만 커밋·push 한다. "
    "content/ 변경을 git add/commit/restore/checkout/stash 하거나 git add -A, commit -a 처럼 "
    "한꺼번에 올리는 명령은 금지 — 파일을 지정해서 커밋한다."
)

CONTENT_POSTS = [
    os.path.join(BLOG, "content", "tech"),
    os.path.join(BLOG, "content", "projects"),
]


def is_existing_post(path, cwd):
    """An existing published post: editable in place."""
    if not path:
        return False
    full = os.path.realpath(os.path.join(cwd, os.path.expanduser(path)))
    return os.path.isfile(full) and any(full.startswith(p + os.sep) for p in CONTENT_POSTS)


CONTENT_MARK = re.compile(r"(^|/)content(/|$)|^\.$|^:/")


def git_risks_content(args):
    """git subcommands that would stage, commit or discard uncommitted post edits."""
    if not args:
        return False
    sub, rest = args[0], args[1:]
    flags = [a for a in rest if a.startswith("-")]
    paths = [a for a in rest if not a.startswith("-")]
    touches = any(CONTENT_MARK.search(a) for a in paths)
    if sub == "add":
        return touches or any(f in ("-A", "--all", "-u", "--update") for f in flags) or "." in paths
    if sub == "commit":
        return touches or any(f in ("-a", "--all") or (f.startswith("-") and not f.startswith("--") and "a" in f[1:] and "m" in f[1:]) for f in flags)
    if sub in ("restore", "checkout"):
        return touches
    if sub == "stash":
        return True
    if sub == "reset":
        return "--hard" in flags
    if sub == "clean":
        return True
    return False


def is_protected(path, cwd, raw=True):
    """raw: also match the path text, for Bash commands whose cwd may have changed (cd ... &&)."""
    if not path:
        return False
    full = os.path.realpath(os.path.join(cwd, os.path.expanduser(path)))
    if any(full == p or full.startswith(p + os.sep) for p in PROTECTED):
        return True
    # Text match only for relative paths (cwd may have changed via `cd ... &&`).
    return raw and not os.path.isabs(os.path.expanduser(path)) and bool(RAW_MARKERS.search(path))


def is_ready_dir(path, cwd):
    full = os.path.realpath(os.path.join(cwd, os.path.expanduser(path)))
    ready = os.path.join(BLOG, "drafts", "_ready")
    if full == ready or full.startswith(ready + os.sep):
        return True
    return not os.path.isabs(path) and bool(re.search(r"(^|/)drafts/_ready(/|$)", path))


def is_draft(path, cwd):
    """A draft under drafts/ (not already in _ready / _failed)."""
    full = os.path.realpath(os.path.join(cwd, os.path.expanduser(path)))
    drafts = os.path.join(BLOG, "drafts") + os.sep
    if full.startswith(drafts):
        rest = full[len(drafts):]
    elif not os.path.isabs(path) and re.search(r"(^|/)drafts/", path):
        rest = re.split(r"(?:^|/)drafts/", path, maxsplit=1)[1]
    else:
        return False
    return not rest.startswith(("_ready", "_failed")) and rest.endswith((".md", ".mdx"))


def deny():
    print(json.dumps({
        "hookSpecificOutput": {
            "hookEventName": "PreToolUse",
            "permissionDecision": "deny",
            "permissionDecisionReason": REASON,
        }
    }))
    sys.exit(0)


def bash_writes_protected(command, cwd):
    # Redirections and tee into a protected path.
    for match in re.finditer(r">>?\s*([^\s;&|]+)", command):
        if is_protected(match.group(1).strip("'\""), cwd):
            return True

    for segment in re.split(r"&&|\|\||;|\||\n", command):
        try:
            argv = shlex.split(segment)
        except ValueError:
            argv = segment.split()
        if not argv:
            continue
        while argv and re.match(r"^[A-Za-z_][A-Za-z0-9_]*=", argv[0]):
            argv = argv[1:]  # leading VAR=value
        if argv and argv[0] in ("sudo", "command", "env"):
            argv = argv[1:]
        if not argv:
            continue
        cmd = os.path.basename(argv[0])
        args = [a for a in argv[1:] if not a.startswith("-")]

        if cmd == "git":
            gargs = argv[1:]
            while gargs and gargs[0] in ("-C", "-c"):
                gargs = gargs[2:]
            if git_risks_content(gargs):
                return True
        if cmd == "git" and args[:1] in (["mv"], ["rm"]):
            cmd, args = "git-" + args[0], args[1:]

        if cmd == "mv" and len(args) >= 2 and is_ready_dir(args[-1], cwd) \
                and all(is_draft(a, cwd) for a in args[:-1]):
            continue  # publish: draft -> _ready
        if cmd in ("mv", "git-mv"):
            # Moving a file *out of* a protected place also changes it.
            if any(is_protected(a, cwd) for a in args):
                return True
        elif cmd in ("cp", "rsync", "ln", "install", "ditto"):
            if args and is_protected(args[-1], cwd):
                return True
        elif cmd in ("rm", "git-rm", "touch", "tee", "truncate", "rmdir", "unlink", "chmod"):
            if any(is_protected(a, cwd) for a in args):
                return True
        elif cmd in ("sed", "perl", "gsed") and any(a.startswith("-i") or a == "-pi" for a in argv[1:]):
            if any(is_protected(a, cwd) and not is_existing_post(a, cwd) for a in args):
                return True
    return False


def main():
    try:
        data = json.load(sys.stdin)
    except ValueError:
        return
    tool = data.get("tool_name", "")
    tool_input = data.get("tool_input") or {}
    cwd = data.get("cwd") or os.getcwd()

    if tool in ("Write", "Edit", "MultiEdit", "NotebookEdit"):
        path = tool_input.get("file_path") or tool_input.get("notebook_path")
        if is_protected(path, cwd, raw=False) and not is_existing_post(path, cwd):
            deny()
    elif tool == "Bash":
        if bash_writes_protected(tool_input.get("command", ""), cwd):
            deny()


main()
