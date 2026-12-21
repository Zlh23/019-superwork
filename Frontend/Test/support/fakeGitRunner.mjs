import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const realGit = process.platform === "win32" ? "git.exe" : "git";

export async function runGit(cwd, args, options = {}) {
  const config = JSON.parse(process.env.SUPERWORK_GIT_FAKE || "{}");
  const joined = args.join(" ");

  if (joined === "remote get-url origin" && config.remote !== undefined) {
    return { stdout: config.remote, stderr: "" };
  }
  if (joined === "ls-remote --tags origin" && (config.refs !== undefined || config.refsFile !== undefined)) {
    const refs = config.refsFile ? await readFile(config.refsFile, "utf8") : config.refs;
    return { stdout: refs || "", stderr: "" };
  }
  if (joined.startsWith("cat-file -e") && config.failCatFile) {
    throw new Error("fake git: cat-file -e failed");
  }
  if (joined.startsWith("show ") && config.show !== undefined) {
    return { stdout: config.show, stderr: "" };
  }
  if (config.delegate === false) throw new Error(`fake git: unexpected command ${joined}`);

  const { stdout, stderr } = await execFileAsync(realGit, ["-C", cwd, ...args], {
    encoding: "utf8",
    timeout: options.timeout ?? 12_000,
    maxBuffer: options.maxBuffer ?? 4 * 1024 * 1024,
  });
  return { stdout: String(stdout), stderr: String(stderr) };
}
