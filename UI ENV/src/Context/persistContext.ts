import type {WorkspaceFocus} from "./model";

const focusKey=(project:string)=>`my-ai-workspace:alpha-1.4:${project}`;
const legacyMainKey=(project:string)=>`my-ai-workspace:alpha-1.4_main:${project}`;

function isFocusShape(value:unknown):value is Omit<WorkspaceFocus,"rev"> {
  if(!value || typeof value !== "object")return false;
  const record=value as Record<string,unknown>;
  return typeof record.envName === "string" && ["domain","internalFile","interface"].every(field=>record[field] === undefined || typeof record[field] === "string");
}

export function readPersistedFocus(project:string):WorkspaceFocus|null {
  try {
    const primary=JSON.parse(localStorage.getItem(legacyMainKey(project)) || "null");
    if(isFocusShape(primary))return {...primary,rev:0};
    const legacy=JSON.parse(localStorage.getItem(focusKey(project)) || "null");
    return isFocusShape(legacy) ? {...legacy,rev:0} : null;
  } catch {return null;}
}

export function writePersistedFocus(project:string,focus:WorkspaceFocus|null) {
  try {
    localStorage.setItem(focusKey(project),JSON.stringify(focus));
  } catch { /* Storage is optional. */ }
}
