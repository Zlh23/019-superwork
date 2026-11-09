import { spawnSync } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkTestRunForTag } from "./test-run-gate.mjs";

const coreRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const projectRoot = path.dirname(coreRoot);

function git(args, options = {}) {
  const result = spawnSync("git", args, { cwd: projectRoot, encoding: "utf8", ...options });
  if (result.error) throw result.error;
  return result;
}

function abort(message) {
  console.error(`Tag 发布已阻止：${message}`);
  process.exit(1);
}

if (process.argv.length !== 2) abort("Tag 名称应预先写入当前 Plan 的 tag 字段；发布命令不再接受临时 Tag 参数");
let roadmap;
try {
  roadmap = JSON.parse(await readFile(path.join(projectRoot, ".Superwork", "roadmap.json"), "utf8"));
} catch (error) {
  abort(`无法读取当前 Plan 的 Tag：${error instanceof Error ? error.message : String(error)}`);
}
const tag = roadmap?.launchPlans?.current?.tag;
if (!tag) abort("当前 Plan 尚未指定 Tag；请先设置 launchPlans.current.tag，再提交并发布");
if (!/^alpha-\d+\.\d+$/u.test(tag)) abort(`当前 Plan 的 Tag 格式无效：${tag}；格式必须是 alpha-数字.数字，例如 alpha-1.25`);
if (git(["check-ref-format", `refs/tags/${tag}`]).status !== 0) abort(`Tag 名称无效：${tag}`);
if (git(["show-ref", "--quiet", "--verify", `refs/tags/${tag}`]).status === 0) abort(`本地 Tag 已存在：${tag}`);
const remoteTags = git(["ls-remote", "--tags", "origin", "refs/tags/" + tag, "refs/tags/" + tag + "^{}"]);
if (remoteTags.status !== 0) abort("无法检查 GitHub origin 上的 Tag；确认 origin 和仓库访问正常后重试");
if (remoteTags.stdout.trim()) abort(`GitHub 上已存在 Tag：${tag}`);

const status = git(["status", "--porcelain"]);
if (status.status !== 0) abort("无法读取 Git 工作区状态");
if (status.stdout.trim()) abort("工作区必须先提交并保持干净，避免把未验证代码标记为发布版本");

const headResult = git(["rev-parse", "HEAD"]);
if (headResult.status !== 0) abort("无法读取当前 Git commit");
const head = headResult.stdout.trim();
const runStartedAt = new Date().toISOString();

const commands = [
  ["npm", ["run", "typecheck"]],
  ["npm", ["run", "lint"]],
  ["npm", ["test"]],
];
for (const [command, args] of commands) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd: coreRoot, stdio: "inherit", shell: process.platform === "win32" });
  if (result.error) abort(`无法启动 ${command}：${result.error.message}`);
  if (result.status !== 0) abort(`${command} ${args.join(" ")} 未通过`);
}

let reports;
try {
  const directory = path.join(coreRoot, "test-results", "superwork-runs", path.basename(projectRoot));
  const files = (await readdir(directory)).filter(file => file.endsWith(".json"));
  reports = await Promise.all(files.map(async file => JSON.parse(await readFile(path.join(directory, file), "utf8"))));
} catch (error) {
  abort(`无法读取本次测试运行报告：${error instanceof Error ? error.message : String(error)}`);
}
const report = reports.filter(item => item.commit === head && item.startedAt >= runStartedAt)
  .sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
if (!report) abort("本次 npm test 没有生成当前 commit 的自动测试报告");
const blockers = checkTestRunForTag(report, head);
if (blockers.length) {
  console.error(`Tag 发布已阻止：自动测试报告有 ${blockers.length} 个问题。`);
  for (const blocker of blockers.slice(0, 30)) console.error(`  - ${blocker}`);
  process.exit(1);
}
console.log(`自动测试报告通过：${report.summary.passed} 项，commit ${head.slice(0, 12)}，run ${report.runId}`);

if (git(["rev-parse", "HEAD"]).stdout.trim() !== head || git(["status", "--porcelain"]).stdout.trim()) abort("检查期间 Git 内容发生变化，请重新审查后再创建 Tag");

const created = git(["tag", "-a", tag, "-m", `Release ${tag}`, head]);
if (created.status !== 0) abort(`创建本地 Tag 失败：${created.stderr.trim()}`);
const pushed = git(["push", "origin", `refs/tags/${tag}`], { stdio: "inherit" });
if (pushed.status !== 0) {
  git(["tag", "-d", tag], { stdio: "ignore" });
  abort("推送 Tag 失败；已删除本次创建的本地 Tag");
}
console.log(`\nTag ${tag} 已推送到 GitHub (${head.slice(0, 12)})`);
