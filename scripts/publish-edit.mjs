// Publishes in-place edits of already published posts.
//
// A published post is edited directly in content/; the uncommitted change is its draft.
// When the author asks to publish it:
//   node scripts/publish-edit.mjs content/tech/<category>/<slug>.md [...more]
//
// Steps: security scan (scripts/security-scan.mjs) -> validate with sync-content
// -> commit only the named files -> push. Nothing is committed if any step fails.
// DRY_RUN=1 runs the checks only.

import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";
import { formatFindings, scanText } from "./security-scan.mjs";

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
  log(`FAILED edit: ${message}`);
  process.exit(1);
}

const args = process.argv.slice(2);
if (args.length === 0) fail("usage: node scripts/publish-edit.mjs content/<path>.md [...]");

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
  if ("publish_to" in parsed.data || "security_ok" in parsed.data) {
    fail(`${rel}: publish_to / security_ok are draft-only keys; remove them`);
  }
  const findings = scanText(source);
  if (findings.length) {
    fail(`보안 검사 실패 (${findings.length}건)\n${formatFindings(findings, basename(full))}`);
  }
  return { rel, title: String(parsed.data.title ?? basename(full)).trim() };
});

try {
  execFileSync(process.execPath, [join(root, "scripts", "sync-content.mjs")], { cwd: root, stdio: "pipe" });
} catch (error) {
  fail(`content validation: ${error.stderr?.toString().trim() || error.message}`);
}

if (dryRun) {
  log(`[dry-run] edit ok: ${posts.map((post) => post.rel).join(", ")}`);
  process.exit(0);
}

const paths = posts.map((post) => post.rel);
const subject = posts.length === 1 ? `docs: update ${posts[0].title}` : `docs: update ${posts.length} posts`;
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
