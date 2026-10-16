export const DIVIDER_SIZE_PX=8;
export const MAIN_SPLIT_DEFAULT=.72, MAIN_SPLIT_MIN=.45, MAIN_SPLIT_MAX=.85;
export const DOCUMENT_SPLIT_DEFAULT=.45, DOCUMENT_SPLIT_MIN=.25, DOCUMENT_SPLIT_MAX=.7;
export const ENV_SPLIT_DEFAULT=.3, ENV_SPLIT_MIN=.16, ENV_SPLIT_MAX=.65;
export const DESIGN_SPLIT_DEFAULT=.65, DESIGN_SPLIT_MIN=.25, DESIGN_SPLIT_MAX=.8;
const clamp=(value:number,min:number,max:number,fallback:number)=>Number.isFinite(value)?Math.max(min,Math.min(max,value)):fallback;
export const clampMainSplit=(value:number)=>clamp(value,MAIN_SPLIT_MIN,MAIN_SPLIT_MAX,MAIN_SPLIT_DEFAULT);
export const clampDocumentSplit=(value:number)=>clamp(value,DOCUMENT_SPLIT_MIN,DOCUMENT_SPLIT_MAX,DOCUMENT_SPLIT_DEFAULT);
export const clampEnvSplit=(value:number)=>clamp(value,ENV_SPLIT_MIN,ENV_SPLIT_MAX,ENV_SPLIT_DEFAULT);
export const clampDesignSplit=(value:number)=>clamp(value,DESIGN_SPLIT_MIN,DESIGN_SPLIT_MAX,DESIGN_SPLIT_DEFAULT);
export const splitRatioFromDividerCenter=(offset:number,width:number)=>(offset-DIVIDER_SIZE_PX/2)/(width-DIVIDER_SIZE_PX);
export type PersistedLayoutState={mainSplit:number;documentSplit:number;envSplit:number;designSplit:number};
const key="my-ai-workspace:alpha-1.1:layout";
export function readPersistedLayout():PersistedLayoutState|null {
  try {const value=JSON.parse(localStorage.getItem(key) || "null");return value ? {
    mainSplit:clampMainSplit(value.mainSplit),documentSplit:clampDocumentSplit(value.documentSplit),envSplit:clampEnvSplit(value.envSplit),designSplit:clampDesignSplit(value.designSplit),
  } : null;} catch {return null;}
}
export function writePersistedLayout(patch:Partial<PersistedLayoutState>) {
  try {localStorage.setItem(key,JSON.stringify({...readPersistedLayout(),...patch}));} catch {/* Storage is optional. */}
}
