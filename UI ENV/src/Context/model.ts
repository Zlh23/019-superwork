import type { ProjectSnapshotDTO } from "@/shared/bridge/appBridge";
export type WorkspaceProject = ProjectSnapshotDTO;
export type FocusInput = {envName:string;domain?:string;internalFile?:string;interface?:string};
export type WorkspaceFocus = FocusInput & {rev:number};
