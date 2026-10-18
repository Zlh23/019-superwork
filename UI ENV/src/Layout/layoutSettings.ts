export const DIVIDER_SIZE_PX=8;
export const MAIN_SPLIT_DEFAULT=.72;
export const DOCUMENT_SPLIT_DEFAULT=.45;
export const ENV_SPLIT_DEFAULT=.3, ENV_SPLIT_MIN=.16, ENV_SPLIT_MAX=.65;
export type HorizontalPaneWidths=[number,number,number];
const clamp=(value:number,min:number,max:number,fallback:number)=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
export const clampEnvSplit=(value:number)=>clamp(value,ENV_SPLIT_MIN,ENV_SPLIT_MAX,ENV_SPLIT_DEFAULT);
export type PersistedLayoutState={mainSplit:number;documentSplit:number;envSplit:number;interfaceSplit:number;interfaceHeight:number};
const key="my-ai-workspace:alpha-1.1:layout";
export function readPersistedLayout():PersistedLayoutState|null {
  try {const value=JSON.parse(localStorage.getItem(key) || "null");return value ? {
    mainSplit:clamp(value.mainSplit,.01,.99,MAIN_SPLIT_DEFAULT),documentSplit:clamp(value.documentSplit,.01,.99,DOCUMENT_SPLIT_DEFAULT),envSplit:clampEnvSplit(value.envSplit),
    interfaceSplit:clamp(value.interfaceSplit,.22,.78,.42),interfaceHeight:clamp(value.interfaceHeight,.18,.62,.22),
  } : null;} catch {return null;}
}
export function writePersistedLayout(patch:Partial<PersistedLayoutState>) {
  try {localStorage.setItem(key,JSON.stringify({...readPersistedLayout(),...patch}));} catch {/* Storage is optional. */}
}
