import type {WorkspaceFocus} from "./model";

// Main uses legacy key for backward compatibility; Demo uses new scoped key
const mainKey=(project:string)=>`my-ai-workspace:alpha-1.4:${project}`;
const demoKey=(project:string)=>`my-ai-workspace:alpha-1.4:demo:${project}`;

export function readPersistedFocus(project:string,scope:string):WorkspaceFocus|null {
  try {
    if(scope==="main"){
      // Try new key first, fall back to legacy key
      const newValue=JSON.parse(localStorage.getItem(demoKey(project).replace(":demo:","_main:")) || "null");
      if(newValue && typeof newValue.envName === "string" && ["domain","internalFile","interface"].every(field=>newValue[field] === undefined || typeof newValue[field] === "string")){
        return {...newValue,rev:0};
      }
      const legacyValue=JSON.parse(localStorage.getItem(mainKey(project)) || "null");
      return legacyValue && typeof legacyValue.envName === "string" && ["domain","internalFile","interface"].every(field=>legacyValue[field] === undefined || typeof legacyValue[field] === "string") ? {...legacyValue,rev:0} : null;
    }else{
      const value=JSON.parse(localStorage.getItem(demoKey(project)) || "null");
      return value && typeof value.envName === "string" && ["domain","internalFile","interface"].every(field=>value[field] === undefined || typeof value[field] === "string") ? {...value,rev:0} : null;
    }
  } catch {return null;}
}

export function writePersistedFocus(project:string,scope:string,focus:WorkspaceFocus|null) {
  try {
    if(scope==="main"){
      localStorage.setItem(mainKey(project),JSON.stringify(focus));
    }else{
      localStorage.setItem(demoKey(project),JSON.stringify(focus));
    }
  } catch { /* Storage is optional. */ }
}
