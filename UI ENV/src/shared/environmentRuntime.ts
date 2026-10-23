export type StartupInfo = { port: number; directory: string; command: string; managedByWorkbench: boolean; previewUrl?: string };
export type WorkbenchExecutionStage = "build" | "install" | "start";
export type WorkbenchExecutionJob = { id: string; stage: WorkbenchExecutionStage; mode?: "installed" | "dev"; status: "running" | "succeeded" | "failed" | "stopped"; output: string; startedAt: string; finishedAt?: string; exitCode?: number | null };
export type WorkbenchConsoleSnapshot = { environmentName: string; job: WorkbenchExecutionJob | null; error?: string };
export type FloatingPreviewTarget = { environmentName: string; previewUrl: string };
export type FloatingPreviewWindow = FloatingPreviewTarget & { id: number; minimized: boolean };

const WORKBENCH_CONSOLE_REQUEST = "alpha-workbench-console-request";
const WORKBENCH_CONSOLE_SNAPSHOT = "alpha-workbench-console-snapshot";

export function requestWorkbenchConsole(environmentName: string, stage: WorkbenchExecutionStage, action: "run" | "stop", jobId?: string, mode: "installed" | "dev" = "installed", scriptHash?: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(WORKBENCH_CONSOLE_REQUEST, { detail: { environmentName, stage, action, jobId, mode, scriptHash } }));
}

export function listenForWorkbenchConsoleRequest(listener: (request: { environmentName: string; stage: WorkbenchExecutionStage; action: "run" | "stop"; jobId?: string; mode?: "installed" | "dev"; scriptHash?: string }) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handle = (event: Event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (!detail || typeof detail !== "object") return;
    const request = detail as { environmentName?: unknown; stage?: unknown; action?: unknown; jobId?: unknown; mode?: unknown; scriptHash?: unknown };
    if (typeof request.environmentName !== "string" || !["build", "install", "start"].includes(String(request.stage))) return;
    if (request.action !== "run" && request.action !== "stop") return;
    const action = request.action;
    listener({ environmentName: request.environmentName, stage: request.stage as WorkbenchExecutionStage, action, ...(typeof request.jobId === "string" ? { jobId: request.jobId } : {}), ...(request.mode === "dev" ? { mode: "dev" as const } : {}), ...(typeof request.scriptHash === "string" ? { scriptHash: request.scriptHash } : {}) });
  };
  window.addEventListener(WORKBENCH_CONSOLE_REQUEST, handle);
  return () => window.removeEventListener(WORKBENCH_CONSOLE_REQUEST, handle);
}

export function publishWorkbenchConsoleSnapshot(snapshot: WorkbenchConsoleSnapshot): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(WORKBENCH_CONSOLE_SNAPSHOT, { detail: snapshot }));
}

export function listenForWorkbenchConsoleSnapshot(listener: (snapshot: WorkbenchConsoleSnapshot) => void): () => void {
  if (typeof window === "undefined") return () => undefined;
  const handle = (event: Event) => {
    const snapshot = (event as CustomEvent<WorkbenchConsoleSnapshot>).detail;
    if (snapshot && typeof snapshot.environmentName === "string") listener(snapshot);
  };
  window.addEventListener(WORKBENCH_CONSOLE_SNAPSHOT, handle);
  return () => window.removeEventListener(WORKBENCH_CONSOLE_SNAPSHOT, handle);
}

export const environmentStartupInfo: Record<string, StartupInfo> = {
  "Backend ENV": { port: 9765, directory: "Backend ENV", command: "npm run dev", managedByWorkbench: true },
  "UI ENV": { port: 9664, directory: "UI ENV", command: "npm run dev", managedByWorkbench: false, previewUrl: "http://127.0.0.1:9664/" },
  "Diagram Demo Environment": { port: 9674, directory: ".Demo/Diagram Demo Environment", command: "npm run dev", managedByWorkbench: true, previewUrl: "http://127.0.0.1:9674/" },
};
