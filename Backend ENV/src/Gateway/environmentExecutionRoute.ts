import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { spawn, type ChildProcess } from "node:child_process";
import { safeProjectDir } from "@backend/Workspace/projectPath";

type Stage = "build" | "install" | "start";
type Target = "main" | "demo";
type Script = { script: string; timeoutMs?: number; readinessUrl?: string };
type Execution = { build?: Script; install?: Script; start?: Script; versionCheck?: Script; devStart?: Script; installDirectory?: string };
type Job = {
  id: string; project: string; target: Target; environment: string; stage: Stage; mode: "installed" | "dev";
  status: "running" | "succeeded" | "failed" | "stopped"; output: string; startedAt: string;
  finishedAt?: string; exitCode?: number | null; process: ChildProcess; timer?: NodeJS.Timeout; verifyDirectory?: string; projectVersion?: string;
};

const jobs = new Map<string, Job>();
const MAX_OUTPUT = 120_000;

function json(body: unknown, status = 200) { return Response.json(body, { status, headers: { "cache-control": "no-store" } }); }
function errorMessage(error: unknown) { return error instanceof Error ? error.message : String(error); }
function addOutput(job: Job, chunk: Buffer | string) {
  job.output = (job.output + chunk.toString()).slice(-MAX_OUTPUT);
}
function stopJob(job: Job, terminalStatus: "stopped" | "failed" = "stopped") {
  if (job.status !== "running") return;
  if (job.timer) clearTimeout(job.timer);
  job.status = terminalStatus;
  job.finishedAt = new Date().toISOString();
  if (process.platform === "win32" && job.process.pid) {
    const killer = spawn("taskkill", ["/pid", String(job.process.pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" });
    killer.on("error", () => job.process.kill("SIGTERM"));
  } else {
    try { if (job.process.pid) process.kill(-job.process.pid, "SIGTERM"); else job.process.kill("SIGTERM"); }
    catch { job.process.kill("SIGTERM"); }
  }
}
function safeScript(value: Script | undefined, label: string): Script {
  if (!value || typeof value.script !== "string" || !value.script.trim() || value.script.length > 64_000 || value.script.includes("\0")) {
    throw new Error(`${label}尚未登记有效的 Bash 脚本`);
  }
  return value;
}
function isWithin(base: string, candidate: string) {
  const relative = path.relative(base, candidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
/** Resolve existing path components before appending missing ones, so a symlinked parent cannot hide an outside destination. */
function resolveEnvironmentPath(environmentDirectory: string, relativePath: string): string {
  const base = fs.realpathSync(environmentDirectory);
  const lexical = path.resolve(base, relativePath);
  if (!isWithin(base, lexical)) throw new Error("路径必须位于 Environment 内");
  const parts = path.relative(base, lexical).split(path.sep).filter(Boolean);
  let current = base;
  for (let index = 0; index < parts.length; index++) {
    const next = path.join(current, parts[index]);
    let stat: fs.Stats;
    try { stat = fs.lstatSync(next); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const tail = parts.slice(index).join(path.sep);
      const candidate = path.resolve(current, tail);
      if (!isWithin(base, candidate)) throw new Error("路径解析后越出 Environment");
      return candidate;
    }
    const resolved = fs.realpathSync(next);
    if (!isWithin(base, resolved)) throw new Error("路径解析后越出 Environment（禁止符号链接逃逸）");
    if (index < parts.length - 1 && !fs.statSync(resolved).isDirectory()) throw new Error("Environment 路径的中间部分必须是目录");
    current = resolved;
  }
  return current;
}
function loadContext(project: string, target: Target, environmentName: string, stage?: Stage, mode: "installed" | "dev" = "installed") {
  const projectDir = safeProjectDir(project);
  if (!projectDir || !fs.existsSync(projectDir) || fs.lstatSync(projectDir).isSymbolicLink()) throw new Error("项目不存在或项目名无效");
  const docsDir = path.join(projectDir, ".Alpha_Workspace");
  const docsFile = path.join(docsDir, "project.json");
  if (fs.lstatSync(docsDir).isSymbolicLink() || fs.lstatSync(docsFile).isSymbolicLink()) throw new Error("项目文档路径无效");
  const data = JSON.parse(fs.readFileSync(docsFile, "utf8")) as { versionLabel?: string; environments?: Array<{ name: string; scope?: Target; execution?: Execution }> };
  const environment = data.environments?.find(item => item.name === environmentName && (item.scope || "main") === target);
  if (!environment) throw new Error(`找不到 scope=${target} 的 Environment：${environmentName}`);
  const base = target === "demo" ? path.join(projectDir, ".Demo", environmentName) : path.join(projectDir, environmentName);
  if (!fs.existsSync(base) || !fs.statSync(base).isDirectory()) throw new Error(`Environment 目录不存在：${environmentName}`);
  const realProject = fs.realpathSync(projectDir);
  const realBase = fs.realpathSync(base);
  const expectedParent = target === "demo" ? path.join(realProject, ".Demo") : realProject;
  if (realBase !== path.join(expectedParent, environmentName) || !realBase.startsWith(`${realProject}${path.sep}`)) throw new Error("Environment 目录解析后越出项目边界");
  const command = stage === "start" && mode === "dev" ? environment.execution?.devStart
    : stage === "build" ? environment.execution?.build
    : stage === "install" ? environment.execution?.install
    : stage === "start" ? environment.execution?.start : undefined;
  if (stage && !command) throw new Error(stage === "start" && mode === "dev" ? "Environment 尚未登记 DEV 启动命令" : `Environment 尚未登记“${stage}”命令`);
  return { environment, projectDir: realProject, cwd: realBase, projectVersion: typeof data.versionLabel === "string" ? data.versionLabel.trim() : "" };
}
function serialize(job: Job) {
  const { process: _process, timer: _timer, verifyDirectory: _verifyDirectory, projectVersion: _projectVersion, ...publicJob } = job;
  return publicJob;
}
function startJob(project: string, target: Target, environment: string, stage: Stage, command: Script, environmentDirectory: string, projectDirectory: string, options: { verifyDirectory?: string; installDirectory?: string; projectVersion?: string; mode?: "installed" | "dev" } = {}) {
  for (const [id, job] of jobs) {
    if (job.status !== "running" && job.finishedAt && Date.now() - Date.parse(job.finishedAt) > 60 * 60_000) jobs.delete(id);
  }
  while (jobs.size >= 128) {
    const oldestTerminal = [...jobs.values()].find(job => job.status !== "running");
    if (!oldestTerminal) throw new Error("执行任务数量已达上限，请先停止正在运行的任务");
    jobs.delete(oldestTerminal.id);
  }
  const running = [...jobs.values()].find(job => job.project === project && job.target === target && job.environment === environment && job.status === "running");
  if (running) throw new Error(`该 Environment 已有运行中的任务：${running.stage}（${running.id.slice(0, 8)}）`);
  const script = safeScript(command, `Environment「${environment}」${stage} 脚本`);
  const timeoutMs = Math.max(1000, Math.min(script.timeoutMs ?? (stage === "start" ? 3_600_000 : 15 * 60_000), 3_600_000));
  const child = spawn("bash", ["-c", script.script], { cwd: os.tmpdir(), shell: false, windowsHide: true, detached: process.platform !== "win32", env: {
    ...process.env, CI: "1", ALPHA_WORKSPACE_PROJECT_DIR: projectDirectory, ALPHA_WORKSPACE_ENVIRONMENT_DIR: environmentDirectory,
    ...(options.installDirectory ? { ALPHA_WORKSPACE_INSTALL_DIRECTORY: options.installDirectory } : {}),
    ...(options.projectVersion ? { ALPHA_WORKSPACE_VERSION: options.projectVersion } : {}),
  }, stdio: ["ignore", "pipe", "pipe"] });
  const job: Job = {
    id: crypto.randomUUID(), project, target, environment, stage, mode: options.mode ?? "installed", status: "running",
    output: "", startedAt: new Date().toISOString(), process: child, ...(options.verifyDirectory ? { verifyDirectory: options.verifyDirectory } : {}), ...(options.projectVersion ? { projectVersion: options.projectVersion } : {}),
  };
  jobs.set(job.id, job);
  child.stdout?.on("data", data => addOutput(job, data));
  child.stderr?.on("data", data => addOutput(job, data));
  child.on("error", error => { addOutput(job, `\n执行失败：${error.message}\n`); job.status = "failed"; job.finishedAt = new Date().toISOString(); });
  child.on("close", (code, signal) => {
    if (job.timer) clearTimeout(job.timer);
    if (job.status === "stopped") return;
    job.exitCode = code;
    job.status = code === 0 ? "succeeded" : "failed";
    job.finishedAt = new Date().toISOString();
    if (code === 0 && job.verifyDirectory) {
      try {
        const verifiedDirectory = resolveEnvironmentPath(environmentDirectory, job.verifyDirectory);
        if (!fs.existsSync(verifiedDirectory) || !fs.statSync(verifiedDirectory).isDirectory()) throw new Error("安装命令完成后目标路径不是目录");
        if (!job.projectVersion) throw new Error("项目版本缺失，无法记录安装版本");
        const marker = path.join(verifiedDirectory, ".alpha-workspace-install.json");
        fs.writeFileSync(marker, JSON.stringify({ projectVersion: job.projectVersion, installedAt: new Date().toISOString() }, null, 2) + "\n", { encoding: "utf8", mode: 0o600, flag: "wx" });
      } catch (error) {
        job.status = "failed";
        addOutput(job, `\n安装校验失败：${errorMessage(error)}\n`);
      }
    }
    if (signal) addOutput(job, `\n进程收到信号：${signal}\n`);
  });
  job.timer = setTimeout(() => { addOutput(job, `\n超过 ${timeoutMs} ms，已停止进程。\n`); stopJob(job, "failed"); }, timeoutMs);
  job.timer.unref();
  return job;
}

export function stopAllEnvironmentJobs() {
  for (const job of jobs.values()) stopJob(job);
}

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const project = params.get("project") || "", environment = params.get("environment") || "";
    const target = (params.get("target") || "main") as Target;
    if (!project || !environment || !["main", "demo"].includes(target)) return json({ error: "需要 project、environment 和有效的 target" }, 400);
    const context = loadContext(project, target, environment);
    if (params.get("checkVersion") === "1") {
      const buildVersion = await checkBuildVersion(context.environment.execution, context.cwd, context.projectVersion, context.projectDir);
      const installation = readInstallState(context.environment.execution, context.cwd, context.projectVersion);
      return json({ buildVersion, installation });
    }
    const jobId = params.get("id");
    const result = jobId ? jobs.get(jobId) : [...jobs.values()].filter(job => job.project === project && job.target === target && job.environment === environment).at(-1);
    if (jobId && (!result || result.project !== project || result.target !== target || result.environment !== environment)) return json({ error: "任务不存在" }, 404);
    return json({ job: result ? serialize(result) : null });
  } catch (error) { return json({ error: errorMessage(error) }, 400); }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { project?: string; target?: Target; environment?: string; stage?: Stage; mode?: "installed" | "dev"; scriptHash?: string };
    if (!body || typeof body !== "object" || Array.isArray(body) || Object.keys(body).some(key => !["project", "target", "environment", "stage", "mode", "scriptHash"].includes(key))) {
      return json({ error: "请求只能选择已登记的项目、Environment、阶段和模式；不能提交脚本、参数或工作目录" }, 400);
    }
    const project = body.project || "", target = body.target || "main", environment = body.environment || "";
    if (!project || !environment || !["main", "demo"].includes(target)) return json({ error: "需要 project、environment 和有效的 target" }, 400);
    if (body.stage !== "build" && body.stage !== "install" && body.stage !== "start") return json({ error: "stage 必须是 build、install 或 start" }, 400);
    const mode = body.mode ?? "installed";
    if (mode !== "installed" && mode !== "dev") throw new Error("mode 必须是 installed 或 dev");
    if (mode === "dev" && body.stage !== "start") throw new Error("DEV 模式只用于启动阶段");
    if (typeof body.scriptHash !== "string" || !/^[a-f0-9]{64}$/i.test(body.scriptHash)) throw new Error("请先读取并核对 Backend 返回的脚本预览");
    const context = loadContext(project, target, environment, body.stage, mode);
    const execution = context.environment.execution!;
    const command = safeScript(body.stage === "start" && mode === "dev" ? execution.devStart : execution[body.stage], `Environment「${environment}」${body.stage} 脚本`);
    const currentScriptHash = createHash("sha256").update(command.script, "utf8").digest("hex");
    if (currentScriptHash !== body.scriptHash.toLowerCase()) return json({ error: "Backend 中登记的脚本已变化；请刷新后重新检查原文" }, 409);
    let verifyDirectory: string | undefined;
    let installDirectory: string | undefined;
    if (body.stage === "install" || (body.stage === "start" && mode === "installed")) {
      if (!execution.installDirectory) throw new Error("Environment 尚未登记安装目录");
      const version = await checkBuildVersion(execution, context.cwd, context.projectVersion, context.projectDir);
      if (version.status !== "current") return json({ error: version.message || "构建版本未与项目版本对齐，不能安装或启动", buildVersion: version }, 409);
      installDirectory = resolveEnvironmentPath(context.cwd, execution.installDirectory);
      if (body.stage === "install") verifyDirectory = execution.installDirectory;
      else {
        if (!fs.existsSync(installDirectory) || !fs.statSync(installDirectory).isDirectory()) throw new Error("安装目录不存在或不是目录，请先安装");
        const installation = readInstallState(execution, context.cwd, context.projectVersion);
        if (!installation.installed) return json({ error: installation.message || "请先完成当前项目版本的安装", installation }, 409);
      }
    }
    if (verifyDirectory) {
      const marker = path.join(resolveEnvironmentPath(context.cwd, verifyDirectory), ".alpha-workspace-install.json");
      try { if (fs.existsSync(marker)) fs.unlinkSync(marker); } catch { /* The install process will report path or permission failure. */ }
    }
    const job = startJob(project, target, environment, body.stage, command, context.cwd, context.projectDir, { installDirectory, verifyDirectory, projectVersion: context.projectVersion, mode });
    return json({ job: serialize(job) }, 202);
  } catch (error) { return json({ error: errorMessage(error) }, 400); }
}

function readInstallState(execution: Execution | undefined, environmentCwd: string, projectVersion: string) {
  if (!execution?.installDirectory) return { installed: false, installedVersion: "", message: "未配置安装目录" };
  let resolved: string;
  try { resolved = resolveEnvironmentPath(environmentCwd, execution.installDirectory); }
  catch (error) { return { installed: false, installedVersion: "", message: errorMessage(error) }; }
  const marker = path.join(resolved, ".alpha-workspace-install.json");
  try {
    if (!fs.existsSync(marker) || fs.lstatSync(marker).isSymbolicLink() || !fs.statSync(marker).isFile()) return { installed: false, installedVersion: "", message: "尚未完成安装" };
    const parsed = JSON.parse(fs.readFileSync(marker, "utf8")) as { projectVersion?: unknown };
    const installedVersion = typeof parsed.projectVersion === "string" ? parsed.projectVersion : "";
    return installedVersion === projectVersion
      ? { installed: true, installedVersion, message: "当前项目版本已安装" }
      : { installed: false, installedVersion, message: `已安装版本 ${installedVersion || "未知"} 与当前项目版本不一致` };
  } catch (error) {
    return { installed: false, installedVersion: "", message: `读取安装状态失败：${errorMessage(error)}` };
  }
}

async function checkBuildVersion(execution: Execution | undefined, environmentCwd: string, projectVersion: string, projectDirectory = path.dirname(environmentCwd)) {
  if (!execution?.versionCheck) return { status: "unconfigured" as const, actualVersion: "", expectedVersion: projectVersion, message: "未配置构建版本检测方法" };
  if (!projectVersion) return { status: "unconfigured" as const, actualVersion: "", expectedVersion: "", message: "项目尚未配置 versionLabel" };
  const command = safeScript(execution.versionCheck, "版本检测脚本");
  return new Promise<{ status: "current" | "outdated" | "failed"; actualVersion: string; expectedVersion: string; message: string }>((resolve) => {
    const child = spawn("bash", ["-c", command.script], { cwd: os.tmpdir(), shell: false, windowsHide: true, env: {
      ...process.env, CI: "1", ALPHA_WORKSPACE_VERSION: projectVersion,
      ALPHA_WORKSPACE_PROJECT_DIR: projectDirectory, ALPHA_WORKSPACE_ENVIRONMENT_DIR: environmentCwd,
    }, stdio: ["ignore", "pipe", "pipe"] });
    let output = ""; let errors = ""; let settled = false;
    const finish = (value: { status: "current" | "outdated" | "failed"; actualVersion: string; expectedVersion: string; message: string }) => { if (settled) return; settled = true; clearTimeout(timer); resolve(value); };
    const timer = setTimeout(() => { child.kill("SIGTERM"); finish({ status: "failed", actualVersion: output.trim(), expectedVersion: projectVersion, message: "版本检测超时" }); }, Math.max(1000, Math.min(command.timeoutMs ?? 10_000, 30_000)));
    timer.unref();
    child.stdout?.on("data", data => { output = (output + data.toString()).slice(-4000); });
    child.stderr?.on("data", data => { errors = (errors + data.toString()).slice(-1000); });
    child.on("error", error => finish({ status: "failed", actualVersion: output.trim(), expectedVersion: projectVersion, message: `版本检测失败：${error.message}` }));
    child.on("close", code => {
      const actualVersion = output.trim();
      if (code !== 0) finish({ status: "failed", actualVersion, expectedVersion: projectVersion, message: errors.trim() || `版本检测命令退出码 ${code}` });
      else if (!actualVersion) finish({ status: "failed", actualVersion, expectedVersion: projectVersion, message: "版本检测命令没有输出版本" });
      else if (actualVersion === projectVersion) finish({ status: "current", actualVersion, expectedVersion: projectVersion, message: "构建版本与项目版本一致" });
      else finish({ status: "outdated", actualVersion, expectedVersion: projectVersion, message: `构建版本 ${actualVersion} 与项目版本 ${projectVersion} 不一致` });
    });
  });
}

export async function DELETE(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const id = params.get("id") || "", project = params.get("project") || "", environment = params.get("environment") || "";
    const target = (params.get("target") || "main") as Target;
    const job = jobs.get(id);
    if (!job || job.project !== project || job.environment !== environment || job.target !== target) return json({ error: "任务不存在" }, 404);
    stopJob(job);
    return json({ job: serialize(job) });
  } catch (error) { return json({ error: errorMessage(error) }, 400); }
}
