import { access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const requiredPackages = [
  ["Frontend", "next"],
  ["Backend", "tsx"],
  ["Backend", "mcp-handler"],
];
for (const [environment, dependency] of requiredPackages) {
  const entry = path.join(projectRoot, environment, "node_modules", dependency);
  try {
    await access(entry);
  } catch {
    throw new Error(`缺少 ${environment} 的 ${dependency} 依赖；请分别运行 npm --prefix Frontend install 和 npm --prefix Backend install。`);
  }
}
