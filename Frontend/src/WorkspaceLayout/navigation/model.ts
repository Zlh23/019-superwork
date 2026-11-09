export type FocusInput = {envName:string;domain?:string;interface?:string};
export type WorkspaceFocus = FocusInput & {rev:number};
export type WorkspaceEnvironmentNavigation = {name:string;domains:Array<{name:string;interfaces:Array<{id:string}>}>};
