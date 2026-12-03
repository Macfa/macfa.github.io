// Publishes drafts the author approved by moving them into drafts/_ready/.
//
// Each draft names its destination in frontmatter:
//   publish_to: tech/<category>   -> content/tech/<category>/<slug>.md
//   publish_to: projects          -> content/projects/<slug>.md
//
// Steps: security scan (scripts/security-scan.mjs) -> move into content/
// (publish_to and security_ok are stripped) -> validate with sync-content
// -> commit only those files -> push. A draft that fails validation is moved to
// drafts/_failed/ with a .log next to it, and content/ is restored.
//
// DRY_RUN=1 only validates paths and frontmatter; nothing is moved or committed.

import { execFileSync } from "node:child_process";
import {
  appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, rmdirSync, writeFileSync,
} from "node:fs";
import { basename, dirname, extname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { RULES, formatFindings, scanText } from "./security-scan.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const readyDir = join(root, "drafts", "_ready");
const failedDir = join(root, "drafts", "_failed");
const logDir = join(root, "logs");
const lockDir = join(root, "logs", "publish.lock");
const dryRun = process.env.DRY_RUN === "1";

mkdirSync(logDir, { recursive: true });

function log(message) {
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  appendFileSync(join(logDir, "publish.log"), `${line}\n`);
}

function notify(title, message) {
  if (dryRun || process.platform !== "darwin") return;
  try {
    execFileSync("osascript", [
      "-e",
      `display notification ${JSON.stringify(message)} with title ${JSON.stringify(title)}`,
    ]);
  } catch {
    // Notifications are best effort.
  }
}

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function resolveTarget(filePath) {
  const source = readFileSync(filePath, "utf8");
  const parsed = matter(source);
  const publishTo = parsed.data.publish_to;
  const slug = basename(filePath, extname(filePath));

  if (typeof publishTo !== "string" || !/^(projects|tech\/[a-z0-9]+(?:-[a-z0-9]+)*)$/.test(publishTo)) {
    throw new Error("frontmatter publish_to must be `projects` or `tech/<category>`");
  }
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error("filename must use lowercase letters, numbers, and hyphens");
  }
  if (typeof parsed.data.title !== "string" || !parsed.data.title.trim()) {
    throw new Error("frontmatter title is required");
  }

  // Remove only the publish-control keys so the rest of the frontmatter stays as written.
  const published = source
    .replace(/^(---\r?\n[\s\S]*?)^publish_to:.*\r?\n/m, "$1")
    .replace(/^(---\r?\n[\s\S]*?)^security_ok:.*\r?\n(?:[ \t]+-.*\r?\n)*/m, "$1");

  // Rule ids the author accepted for this post, e.g. `security_ok: [private-ip]`.
  const acknowledged = [parsed.data.security_ok ?? []].flat().map(String)
    .filter((id) => RULES.some((rule) => rule.id === id && rule.level === "privacy"));
  const findings = scanText(published, { acknowledged });
  if (findings.length) {
    throw new Error(
      `보안 검사 실패 (${findings.length}건). 내용을 고치거나, privacy 항목이 의도된 것이면 ` +
      `frontmatter에 security_ok: [규칙id] 를 넣는다. secret 항목은 예외 불가.\n` +
      formatFindings(findings, basename(filePath)),
    );
  }
  const target = join(root, "content", ...publishTo.split("/"), `${slug}${extname(filePath)}`);
  return { title: parsed.data.title.trim(), published, target };
}

function main() {
  if (!existsSync(readyDir)) return;
  const files = readdirSync(readyDir)
    .filter((name) => /\.mdx?$/.test(name))
    .map((name) => join(readyDir, name));
  if (files.length === 0) return;

  try {
    mkdirSync(lockDir);
  } catch {
    log("another publish run is in progress; skipping");
    return;
  }

  const published = [];
  try {
    // Never sweep unrelated work into a publish commit.
    const branch = git("rev-parse", "--abbrev-ref", "HEAD");
    if (branch !== "main") throw new Error(`blog repo is on '${branch}', expected 'main'`);

    for (const filePath of files) {
      const name = basename(filePath);
      let target;
      let hadTarget = false;
      let previous = null;
      try {
        const resolved = resolveTarget(filePath);
        target = resolved.target;
        const relTarget = relative(root, target);

        if (dryRun) {
          log(`[dry-run] ${name} -> ${relTarget} ("${resolved.title}")`);
          continue;
        }

        hadTarget = existsSync(target);
        previous = hadTarget ? readFileSync(target, "utf8") : null;
        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, resolved.published);

        execFileSync(process.execPath, [join(root, "scripts", "sync-content.mjs")], {
          cwd: root,
          stdio: "pipe",
        });

        rmSync(filePath);
        published.push({ title: resolved.title, relTarget, update: hadTarget });
        log(`${hadTarget ? "updated" : "published"} ${relTarget}`);
      } catch (error) {
        const reason = error.stderr?.toString().trim() || error.message;
        if (target && !dryRun) {
          if (hadTarget) writeFileSync(target, previous);
          else if (existsSync(target)) {
            rmSync(target);
            try { rmdirSync(dirname(target)); } catch { /* not empty */ }
          }
        }
        if (!dryRun) {
          mkdirSync(failedDir, { recursive: true });
          renameSync(filePath, join(failedDir, name));
          writeFileSync(join(failedDir, `${name}.log`), `${reason}\n`);
        }
        log(`FAILED ${name}: ${reason}`);
        notify("블로그 게시 실패", `${name}: ${reason.split("\n")[0]}`);
      }
    }

    if (published.length === 0) return;

    const paths = published.map((post) => post.relTarget);
    const subject = published.length === 1
      ? `${published[0].update ? "docs: update" : "docs: add"} ${published[0].title}`
      : `docs: publish ${published.length} posts`;
    const body = published.map((post) => `- ${post.title} (${post.relTarget})`).join("\n");

    git("add", "--", ...paths);
    git("commit", "-m", subject, "-m", body, "--", ...paths);
    try {
      git("push", "origin", "main");
    } catch {
      git("pull", "--rebase", "--autostash", "origin", "main");
      git("push", "origin", "main");
    }
    log(`pushed: ${subject}`);
    notify("블로그 게시 완료", published.map((post) => post.title).join(", "));
  } catch (error) {
    log(`ERROR ${error.stderr?.toString().trim() || error.message}`);
    notify("블로그 게시 오류", error.message.split("\n")[0]);
    process.exitCode = 1;
  } finally {
    rmdirSync(lockDir);
  }
}

main();
