import path from "node:path";
import { fileURLToPath } from "node:url";
import nextEnv from "@next/env";

const backendRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryRoot = path.dirname(backendRoot);
nextEnv.loadEnvConfig(backendRoot);
process.env.SUPERWORK_PROJECTS_ROOT ||= path.dirname(repositoryRoot);
process.env.SUPERWORK_TEST_RESULTS_ROOT ||= path.join(repositoryRoot, "Frontend", "test-results");
await import("../scripts/ensure-021-native-addon.mjs");
await import("./server.ts");
