import type {WorkspaceProject, FocusInput} from "@/Context/model";
export type PendingDesign = {kind:string;name:string;file:string;markdown:string};
export function resolvePendingNavigation(project:WorkspaceProject | null, item:PendingDesign): {focus:FocusInput | null;stage?:string} {
  const file=item.file.replace(/\\/g,"/");
  const owners=(project?.environments || []).flatMap(env=>env.parts.domains.flatMap(domain=>(domain.documents || []).filter(document=>document.path.replace(/\\/g,"/")===file).map(document=>({env,domain,document}))));
  if(owners.length>1) return {focus:null};
  if(owners.length===1) {
    const {env,domain,document}=owners[0];
    return {focus:{envName:env.name,domain:domain.name,internalFile:`__document__:${document.id}`},stage:undefined};
  }
  const parts=file.split("/");
  const env=project?.environments.find(env=>{
    if(!env.file) return parts[0].replace(/^_/, "").replace(/-/g," ")===env.name;
    const envFile=env.file.replace(/\\/g,"/");
    const directory=envFile.split("/").slice(0,-1).join("/");
    return file===envFile || !!directory && file.startsWith(directory+"/");
  });
  const domain=env?.parts.domains.find(domain=>domain.name===parts[parts.length-2]);
  return {focus:env ? {envName:env.name,domain:domain?.name || "",internalFile:""} : null,stage:item.kind==="stage" || item.kind==="control" ? item.name : undefined};
}

export function matchesPendingLocation(location:{stage?:string;envName?:string;domain?:string;internalFile?:string}, target:{focus:FocusInput|null;stage?:string}):boolean {
 if(target.stage) return location.stage===target.stage;
 const focus=target.focus;
 if(!focus) return false;
 return location.envName===focus.envName && (location.domain || "")===(focus.domain || "") && (location.internalFile || "")===(focus.internalFile || "");
}
