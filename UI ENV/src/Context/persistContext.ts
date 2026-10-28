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
    const key=focusKey(project);
    const parse=(storageKey:string) => {
      const raw=localStorage.getItem(storageKey);
      if(!raw)return null;
      try{return JSON.parse(raw) as unknown;}catch{return null;}
    };
    const current=parse(key);
    if(isFocusShape(current)) {
      try{localStorage.removeItem(legacyMainKey(project));}catch{/* Storage cleanup is optional. */}
      return {...current,rev:0};
    }
    const old=parse(legacyMainKey(project));
    if(!isFocusShape(old)) {
      try{localStorage.removeItem(legacyMainKey(project));}catch{/* Storage cleanup is optional. */}
      return null;
    }
    try{localStorage.setItem(key,JSON.stringify(old));}catch{/* The in-memory value is still usable. */}
    try{localStorage.removeItem(legacyMainKey(project));}catch{/* Storage cleanup is optional. */}
    return {...old,rev:0};
  } catch {return null;}
}

export function writePersistedFocus(project:string,focus:WorkspaceFocus|null) {
  try {
    localStorage.setItem(focusKey(project),JSON.stringify(focus));
    localStorage.removeItem(legacyMainKey(project));
  } catch { /* Storage is optional. */ }
}
