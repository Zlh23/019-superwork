import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function loadLocalEnvironment(): void {
  const envFile = resolve(dirname(fileURLToPath(import.meta.url)), "../../.env.local");
  try {
    process.loadEnvFile(envFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}
