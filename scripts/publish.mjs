// Publishes posts written or edited directly in content/.
//
// New posts and edits both live in content/tech/<category>/ or content/projects/;
// an uncommitted file (new or changed) is the draft. When the author asks to publish:
//   node scripts/publish.mjs content/tech/<category>/<slug>.md [...more]
//
// Steps: security scan (scripts/security-scan.mjs; privacy rules may be accepted with
// frontmatter `security_ok: [rule-id]`, which is stripped here) -> validate with
// sync-content -> commit only the named files -> push. Nothing is committed if a check fails.
// DRY_RUN=1 runs the checks only and changes nothing.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { RULES, formatFindings, scanText } from "./security-scan.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const postRoots = [join(root, "content", "tech"), join(root, "content", "projects")];
const dryRun = process.env.DRY_RUN === "1";

function git(...args) {
  return execFileSync("git", args, { cwd: root, encoding: "utf8" }).trim();
}

function log(message) {
  mkdirSync(join(root, "logs"), { recursive: true });
  const line = `[${new Date().toISOString()}] ${message}`;
  console.log(line);
  appendFileSync(join(root, "logs", "publish.log"), `${line}\n`);
}

function fail(message) {
  log(`FAILED publish: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0) fail("usage: node scripts/publish.mjs content/<path>.md [...]");

const branch = git("rev-parse", "--abbrev-ref", "HEAD");
if (branch !== "main") fail(`blog repo is on '${branch}', expected 'main'`);

const posts = args.map((arg) => {
  const full = resolve(process.cwd(), arg);
  const rel = relative(root, full);
  if (!postRoots.some((dir) => full.startsWith(dir + sep)) || !/\.mdx?$/.test(full)) {
    fail(`${arg}: not a post under content/tech or content/projects`);
  }
  if (!existsSync(full)) fail(`${rel}: file not found`);
  if (!git("status", "--porcelain", "--", rel)) fail(`${rel}: no uncommitted changes`);

  const source = readFileSync(full, "utf8");
  const parsed = matter(source);
  if (typeof parsed.data.title !== "string" || !parsed.data.title.trim()) fail(`${rel}: frontmatter title is required`);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*\.mdx?$/.test(basename(full))) {
    fail(`${rel}: filename must use lowercase letters, numbers, and hyphens`);
  }

  // Strip the publish-control keys (security_ok, and publish_to left over from old drafts).
  const published = source
    .replace(/^(---\r?\n[\s\S]*?)^publish_to:.*\r?\n/m, "$1")
    .replace(/^(---\r?\n[\s\S]*?)^security_ok:.*\r?\n(?:[ \t]+-.*\r?\n)*/m, "$1");
  const acknowledged = [parsed.data.security_ok ?? []].flat().map(String)
    .filter((id) => RULES.some((rule) => rule.id === id && rule.level === "privacy"));
  const findings = scanText(published, { acknowledged });
  if (findings.length) {
    fail(
      `보안 검사 실패 (${findings.length}건). 내용을 고치거나, privacy 항목이 의도된 것이면 ` +
      `frontmatter에 security_ok: [규칙id] 를 넣는다. secret 항목은 예외 불가.\n` +
      formatFindings(findings, basename(full)),
    );
  }
  const isNew = !git("ls-files", "--", rel);
  return { full, rel, source, published, isNew, title: parsed.data.title.trim() };
});

// Write the stripped files only after every post passed the scan.
if (!dryRun) for (const post of posts) if (post.published !== post.source) writeFileSync(post.full, post.published);

try {
  execFileSync(process.execPath, [join(root, "scripts", "sync-content.mjs")], { cwd: root, stdio: "pipe" });
} catch (error) {
  fail(`content validation: ${error.stderr?.toString().trim() || error.message}`);
}

if (dryRun) {
  log(`[dry-run] ok: ${posts.map((post) => post.rel).join(", ")}`);
  process.exit(0);
}

const paths = posts.map((post) => post.rel);
const subject = posts.length === 1
  ? `${posts[0].isNew ? "docs: add" : "docs: update"} ${posts[0].title}`
  : `docs: publish ${posts.length} posts`;
const body = posts.map((post) => `- ${post.title} (${post.rel})`).join("\n");

git("add", "--", ...paths);
git("commit", "-m", subject, "-m", body, "--", ...paths);
try {
  git("push", "origin", "main");
} catch {
  git("pull", "--rebase", "--autostash", "origin", "main");
  git("push", "origin", "main");
}
log(`pushed: ${subject}`);
