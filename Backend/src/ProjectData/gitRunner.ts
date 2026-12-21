import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { pathToFileURL } from "node:url";
import path from "node:path";

const execFileAsync = promisify(execFile);

export type GitResult = { stdout: string; stderr: string };

export async function runGit(cwd: string, args: string[], options: { timeout?: number; maxBuffer?: number } = {}): Promise<GitResult> {
  const runner = process.env.SUPERWORK_GIT_RUNNER;
  if (runner) {
    const module = await import(pathToFileURL(path.resolve(runner)).href) as {
      runGit?: (cwd: string, args: string[], options?: { timeout?: number; maxBuffer?: number }) => Promise<GitResult>;
    };
    if (typeof module.runGit !== "function") throw new Error(`SUPERWORK_GIT_RUNNER 模块未导出 runGit: ${runner}`);
    return module.runGit(cwd, args, options);
  }
  const command = process.platform === "win32" ? "git.exe" : "git";
  const { stdout, stderr } = await execFileAsync(command, ["-C", cwd, ...args], {
    encoding: "utf8",
    timeout: options.timeout ?? 12_000,
    maxBuffer: options.maxBuffer ?? 4 * 1024 * 1024,
  });
  return { stdout: String(stdout), stderr: String(stderr) };
}
