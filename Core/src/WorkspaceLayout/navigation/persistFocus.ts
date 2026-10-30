import type {WorkspaceFocus} from "./model";

const focusKey=(project:string)=>`superwork:focus:v1:${project}`;

function isFocusShape(value:unknown):value is Omit<WorkspaceFocus,"rev"> {
  if(!value || typeof value !== "object")return false;
  const record=value as Record<string,unknown>;
  return typeof record.envName === "string" && ["domain","interface"].every(field=>record[field] === undefined || typeof record[field] === "string");
}

export function readPersistedFocus(project:string):WorkspaceFocus|null {
  try {
    const key=focusKey(project);
    const raw=localStorage.getItem(key);
    if(!raw)return null;
    const value=JSON.parse(raw) as unknown;
    return isFocusShape(value)?{...value,rev:0}:null;
  } catch {return null;}
}

export function writePersistedFocus(project:string,focus:WorkspaceFocus|null) {
  try {
    localStorage.setItem(focusKey(project),JSON.stringify(focus));
  } catch { /* Storage is optional. */ }
}
