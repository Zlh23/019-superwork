export type StartupInfo = { port: number; directory: string; command: string; managedByWorkbench: boolean; previewUrl?: string };
export type FloatingPreviewTarget = { environmentName: string; previewUrl: string };
export type FloatingPreviewWindow = FloatingPreviewTarget & { id: number; minimized: boolean };

export const environmentStartupInfo: Record<string, StartupInfo> = {
  "Backend ENV": { port: 9765, directory: "Backend ENV", command: "npm run dev", managedByWorkbench: true },
  "UI ENV": { port: 9664, directory: "UI ENV", command: "npm run dev", managedByWorkbench: false, previewUrl: "http://127.0.0.1:9664/" },
  "Diagram Demo Environment": { port: 9674, directory: ".Demo/Diagram Demo Environment", command: "npm run dev", managedByWorkbench: true, previewUrl: "http://127.0.0.1:9674/" },
};
