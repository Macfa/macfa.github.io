#!/usr/bin/env python3
"""PreToolUse guard for the blog.

Claude writes posts in drafts/ only. Two places belong to the author:
  - content/tech, content/projects : published posts
  - drafts/_ready                  : the author's approval step (moving a draft
                                     here publishes it automatically)
Any tool call that would create, change, move or delete files there is denied.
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
    "frontmatter에 publish_to를 넣는다. 게시 승인(drafts/_ready/ 로 이동)은 작성자만 한다."
)


def is_protected(path, cwd, raw=True):
    """raw: also match the path text, for Bash commands whose cwd may have changed (cd ... &&)."""
    if not path:
        return False
    full = os.path.realpath(os.path.join(cwd, os.path.expanduser(path)))
    if any(full == p or full.startswith(p + os.sep) for p in PROTECTED):
        return True
    return raw and bool(RAW_MARKERS.search(path))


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

        if cmd in ("mv", "git-mv"):
            # Moving a file *out of* a protected place also changes it.
            if any(is_protected(a, cwd) for a in args):
                return True
        elif cmd in ("cp", "rsync", "ln", "install", "ditto"):
            if args and is_protected(args[-1], cwd):
                return True
        elif cmd in ("rm", "git-rm", "touch", "tee", "truncate", "mkdir", "rmdir", "unlink", "chmod"):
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
