// Security/privacy scan for posts and pushes.
//
//   node scripts/security-scan.mjs <file...>     scan whole files with every rule
//   node scripts/security-scan.mjs --push <range> scan lines added in a git range
//                                                 (secret rules only; used by pre-push)
//   node scripts/security-scan.mjs --staged       scan staged posts under content/tech and
//                                                 content/projects with every rule (pre-commit)
//
// Two levels:
//   secret  - credentials and keys. Always blocks.
//   privacy - private IPs, emails, phone numbers, local user paths. Blocks a post
//             unless its frontmatter acknowledges the rule id, e.g.
//               security_ok: [private-ip]
//             (scripts/publish.mjs strips security_ok before committing)

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const PLACEHOLDER = /(x{4,}|\*{4,}|<[^>]+>|your[_-]|example|changeme|placeholder|dummy|sample|\.\.\.|\$\{|process\.env)/i;

export const RULES = [
  { id: "private-key", level: "secret", label: "개인키", re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/ },
  { id: "aws-key", level: "secret", label: "AWS 액세스 키", re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { id: "github-token", level: "secret", label: "GitHub 토큰", re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/ },
  { id: "slack-token", level: "secret", label: "Slack 토큰", re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { id: "api-key", level: "secret", label: "API 키 (OpenAI/Anthropic 등)", re: /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{20,}/ },
  { id: "google-key", level: "secret", label: "Google API 키", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { id: "jwt", level: "secret", label: "JWT", re: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
  { id: "url-credentials", level: "secret", label: "URL에 포함된 계정 정보", re: /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@'"]+:[^\s/@'"]+@[^\s'"]+/i },
  {
    id: "hardcoded-secret",
    level: "secret",
    label: "하드코딩된 비밀번호/토큰",
    re: /\b(?:password|passwd|pwd|secret|api[_-]?key|access[_-]?key|auth[_-]?token|token|client[_-]?secret)\b\s*[:=]\s*["']([^"'\s]{8,})["']/i,
    skip: (match) => PLACEHOLDER.test(match[1]),
  },
  {
    id: "private-ip",
    level: "privacy",
    label: "사설 IP 주소",
    re: /\b(?:10\.(?:\d{1,3}\.){2}\d{1,3}|172\.(?:1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3})\b/,
  },
  {
    id: "email",
    level: "privacy",
    label: "이메일 주소",
    re: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
    skip: (match) => /@(?:example\.(?:com|org|net)|anthropic\.com|users\.noreply\.github\.com)$/i.test(match[0]) || /^noreply@/i.test(match[0]),
  },
  { id: "phone", level: "privacy", label: "전화번호", re: /\b01[016789]-?\d{3,4}-?\d{4}\b/ },
  { id: "local-path", level: "privacy", label: "로컬 사용자 경로", re: /(?:\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\/|C:\\Users\\[^\\\s]+\\)/ },
];

function mask(text) {
  return text.length <= 12 ? text : `${text.slice(0, 6)}…${text.slice(-3)}`;
}

/** Returns findings [{rule, level, label, line, excerpt}] for one text. */
export function scanText(text, { levels = ["secret", "privacy"], acknowledged = [] } = {}) {
  const findings = [];
  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const rule of RULES) {
      if (!levels.includes(rule.level) || acknowledged.includes(rule.id)) continue;
      const match = line.match(rule.re);
      if (!match || rule.skip?.(match)) continue;
      findings.push({
        rule: rule.id,
        level: rule.level,
        label: rule.label,
        line: index + 1,
        excerpt: rule.level === "secret" ? mask(match[0]) : match[0],
      });
    }
  });
  return findings;
}

export function formatFindings(findings, name) {
  return findings
    .map((f) => `${name}:${f.line}  [${f.level}/${f.rule}] ${f.label}: ${f.excerpt}`)
    .join("\n");
}

function scanPushRange(range) {
  // Lines added in the range, per file (secret rules only: code may legitimately contain IPs etc.).
  const diff = execFileSync("git", ["diff", "--unified=0", "--no-color", range], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const findings = [];
  let file = "";
  let lineNo = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      file = line.replace(/^\+\+\+ (b\/)?/, "");
    } else if (line.startsWith("@@")) {
      lineNo = Number(/\+(\d+)/.exec(line)?.[1] ?? 0);
    } else if (line.startsWith("+")) {
      for (const f of scanText(line.slice(1), { levels: ["secret"] })) {
        findings.push(`${file}:${lineNo}  [${f.level}/${f.rule}] ${f.label}: ${f.excerpt}`);
      }
      lineNo += 1;
    }
  }
  return findings;
}

function scanStagedPosts() {
  const staged = execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z"], { encoding: "utf8" })
    .split("\0")
    .filter((path) => /^content\/(tech|projects)\/.+\.mdx?$/.test(path));
  const report = [];
  for (const path of staged) {
    const text = execFileSync("git", ["show", `:${path}`], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    const okLine = /^security_ok:\s*\[([^\]]*)\]/m.exec(text);
    const acknowledged = okLine ? okLine[1].split(",").map((id) => id.trim()).filter(Boolean) : [];
    const found = scanText(text, { acknowledged: acknowledged.filter((id) => RULES.some((r) => r.id === id && r.level === "privacy")) });
    if (found.length) report.push(formatFindings(found, path));
  }
  return report;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let report = [];
  if (args[0] === "--push") {
    report = scanPushRange(args[1]);
  } else if (args[0] === "--staged") {
    report = scanStagedPosts();
  } else {
    for (const file of args) {
      const found = scanText(readFileSync(file, "utf8"));
      if (found.length) report.push(formatFindings(found, file));
    }
  }
  if (report.length) {
    console.error(`보안 검사에서 문제가 발견되었습니다:\n${report.join("\n")}`);
    process.exit(1);
  }
  console.log("보안 검사 통과");
}
