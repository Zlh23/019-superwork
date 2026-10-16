import type {WorkspaceFocus} from "./model";
const key=(project:string)=>`my-ai-workspace:alpha-1.1:${project}`;
export function readPersistedFocus(project:string):WorkspaceFocus|null {
  try {
    const value=JSON.parse(localStorage.getItem(key(project)) || "null");
    return value && typeof value.envName === "string" && ["domain","internalFile","interface"].every(field=>value[field] === undefined || typeof value[field] === "string") ? {...value,rev:0} : null;
  } catch {return null;}
}
export function writePersistedFocus(project:string,focus:WorkspaceFocus|null) {
  try {localStorage.setItem(key(project),JSON.stringify(focus));} catch { /* Storage is optional. */ }
}
