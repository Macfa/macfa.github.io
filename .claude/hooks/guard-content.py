#!/usr/bin/env python3
"""PreToolUse guard for the blog.

All posts live in content/tech and content/projects. A new or changed file that is
not committed yet is the draft; scripts/publish.mjs commits and pushes it when the
author asks (the .githooks/pre-commit security scan runs on that commit).
  - Writing or editing a post file there is allowed.
  - Moving or deleting posts there is denied.
  - git commands that would stage, commit or throw away uncommitted post changes are
    denied, so drafts are never published or lost by accident.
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
]
RAW_MARKERS = re.compile(r"content/(tech|projects)(/|\b|$)")

REASON = (
    "블로그 규칙: 글(새 글·수정)은 macfa-blog/content/tech/<카테고리>/ 또는 content/projects/ 에서 "
    "Write/Edit로 바로 작성한다. 커밋 전 상태가 초안이다. 게시는 작성자가 요청할 때만 "
    "`node scripts/publish.mjs <content 경로>` 로 한다. content/ 글의 이동·삭제, "
    "content/ 변경을 git add/commit/restore/checkout/stash 하는 것, git add -A·commit -a 같은 "
    "일괄 명령은 금지 — 코드 커밋은 파일을 지정해서 한다."
)

CONTENT_POSTS = [
    os.path.join(BLOG, "content", "tech"),
    os.path.join(BLOG, "content", "projects"),
]


def is_post_file(path, cwd):
    """A post file (new or existing) under content/tech or content/projects: writable."""
    if not path:
        return False
    full = os.path.realpath(os.path.join(cwd, os.path.expanduser(path)))
    return full.endswith((".md", ".mdx")) and not os.path.isdir(full) \
        and any(full.startswith(p + os.sep) for p in CONTENT_POSTS)


CONTENT_MARK = re.compile(r"(^|/)content(/|$)|^\.$|^:/")


def git_risks_content(args):
    """git subcommands that would stage, commit or discard uncommitted post edits."""
    if not args:
        return False
    sub, rest = args[0], args[1:]
    # Drop option values that are not paths (commit messages, message files).
    cleaned, skip = [], False
    for a in rest:
        if skip:
            skip = False
            continue
        if a in ("-m", "--message", "-F", "--file", "-C", "-c", "--author", "--date"):
            skip = True
            continue
        if a.startswith(("--message=", "--file=", "--author=", "--date=")):
            continue
        cleaned.append(a)
    rest = cleaned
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
            if any(is_protected(a, cwd) and not is_post_file(a, cwd) for a in args):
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
        if is_protected(path, cwd, raw=False) and not is_post_file(path, cwd):
            deny()
    elif tool == "Bash":
        if bash_writes_protected(tool_input.get("command", ""), cwd):
            deny()


main()
