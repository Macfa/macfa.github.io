#!/usr/bin/env python3
"""PreToolUse guard for the blog.

Claude writes posts in drafts/ first; nothing goes into content/ directly.
  - content/tech, content/projects : published posts. Writing, moving or deleting
                                     there is denied.
  - drafts/_ready                  : moving a draft here publishes it (launchd watcher).
                                     Claude does this move when the author asks to
                                     publish; it is the only allowed way in.
                                     Writing new files there directly is denied.
Reading, listing and copying *out of* those places is allowed.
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
    "블로그 규칙: Claude는 글을 바로 게시할 수 없다. "
    "새 글과 기존 글 수정은 macfa-blog/drafts/<tech/카테고리 또는 projects>/ 에 초안으로 작성하고 "
    "frontmatter에 publish_to를 넣는다. 게시는 작성자가 요청하면 초안을 drafts/_ready/ 로 mv 해서 한다."
)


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
            if any(is_protected(a, cwd) for a in args):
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
        if is_protected(path, cwd, raw=False):
            deny()
    elif tool == "Bash":
        if bash_writes_protected(tool_input.get("command", ""), cwd):
            deny()


main()
