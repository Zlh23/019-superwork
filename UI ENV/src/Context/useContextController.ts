"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {EnvironmentDoc,ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {resolveDocumentNavigation} from "./documentNavigation";
import {type FocusInput,type WorkspaceFocus} from "./model";
import {readPersistedFocus,writePersistedFocus} from "./persistContext";
import {focusToken} from "./focusToken";

const focusParam="focus";
const obsoleteFocusParams=["focusEnv","focusDomain","focusAspect","focusInterface"] as const;

function readFocusIdFromUrl(url:URL,project:string):string|null {
  if(url.searchParams.get("project")!==project)return null;
  const id=url.searchParams.get(focusParam);
  return id && /^f[a-f0-9]{16}$/.test(id) ? id : null;
}

function focusCode(focus:WorkspaceFocus):string {
  const value=JSON.stringify([focus.envName,focus.domain||"",focus.internalFile||"",focus.interface||""]);
  return focusToken("f",value);
}

function resolveFocusCode(environments:EnvironmentDoc[],id:string):WorkspaceFocus|null {
  for(const env of environments){
    const envFocus:WorkspaceFocus={envName:env.name,rev:0};
    if(focusCode(envFocus)===id)return envFocus;
    for(const domain of env.parts.domains){
      const domainFocus:WorkspaceFocus={envName:env.name,domain:domain.name,rev:0};
      if(focusCode(domainFocus)===id)return domainFocus;
      for(const iface of domain.externalInterfaces||[]){const interfaceFocus={...domainFocus,interface:iface.summary};if(focusCode(interfaceFocus)===id)return interfaceFocus;}
      for(const aspect of (domain.documents||[]).filter(item=>item.aspect!=="Domain")){
        const aspectFocus:WorkspaceFocus={envName:env.name,domain:domain.name,internalFile:`__document__:${aspect.path}`,rev:0};
        if(focusCode(aspectFocus)===id)return aspectFocus;
        for(const iface of aspect.reading?.featureGroups.find(group=>group.title==="Interface")?.features||[]){
          const interfaceFocus={...aspectFocus,interface:iface.summary};
          if(focusCode(interfaceFocus)===id)return interfaceFocus;
        }
      }
    }
  }
  return null;
}

function writeFocusToUrl(url:URL,focus:WorkspaceFocus|null) {
  url.searchParams.delete(focusParam);
  for(const key of obsoleteFocusParams)url.searchParams.delete(key);
  if(!focus)return;
  url.searchParams.set(focusParam,focusCode(focus));
}

/** Drop saved descendants as soon as their parent no longer exists in this project. */
function validateFocus(environments:EnvironmentDoc[],focus:WorkspaceFocus|null):WorkspaceFocus|null {
  if(!focus)return null;
  const env=environments.find(item=>item.name===focus.envName) || environments[0];
  if(!env)return null;
  const domain=env.parts.domains.find(item=>item.name===focus.domain) || env.parts.domains[0];
  if(!domain)return {...focus,envName:env.name,domain:undefined,internalFile:undefined,interface:undefined};
  const documents=(domain.documents || []).filter(item=>item.aspect!=="Domain");
  const directInterface=focus.interface && (domain.externalInterfaces||[]).some(item=>item.summary===focus.interface);
  if(directInterface)return {...focus,envName:env.name,domain:domain.name,internalFile:undefined};
  const aspect=documents.find(item=>`__document__:${item.path}`===focus.internalFile) || documents[0];
  if(!aspect)return {...focus,envName:env.name,domain:domain.name,internalFile:undefined,interface:undefined};
  const interfaces=aspect.reading?.featureGroups.find(group=>group.title==="Interface")?.features||[];
  const iface=focus.interface && interfaces.some(item=>item.summary===focus.interface)
    ? focus.interface
    : interfaces[0]?.summary;
  return {...focus,envName:env.name,domain:domain.name,internalFile:`__document__:${aspect.path}`,interface:iface};
}

function firstFocus(environments:EnvironmentDoc[]):WorkspaceFocus|null {
  const first=environments[0];
  return first ? {envName:first.name,rev:0} : null;
}

function isUnifiedDiagnostics(data:ProjectSnapshotDTO):boolean {
  return Array.isArray(data.errors) && Array.isArray(data.warnings);
}

export function useContextController(projects:string[]) {
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(false);
  const [project,setProject]=useState<ProjectSnapshotDTO|null>(null);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState<WorkspaceFocus|null>(null);
  const [liveRevision,setLiveRevision]=useState(0);
  const generation=useRef(0);
  const focusRef=useRef<WorkspaceFocus|null>(null);
  const selectedRef=useRef("");

  useEffect(()=>()=>{generation.current+=1;focusRef.current=null;selectedRef.current="";},[]);

  const requestProjectSnapshot=useCallback(async(name:string)=>{
    const request=++generation.current;
    const url=new URL(window.location.href);
    const urlProject=url.searchParams.get("project");
    const requestedFocusId=readFocusIdFromUrl(url,name);
    const saved=requestedFocusId ? null : ((selectedRef.current === name && focusRef.current !== null) ? focusRef.current : readPersistedFocus(name));
    selectedRef.current=name;
    setSelected(name);
    setFocus(null);
    focusRef.current=null;
    setLoading(Boolean(name));
    setError("");
    setProject(null);
    if(name)url.searchParams.set("project",name);else url.searchParams.delete("project");
    if(urlProject!==name)writeFocusToUrl(url,null);
    url.searchParams.delete("view");
    window.history.replaceState(null,"",url.pathname+url.search);
    if(!name){setLoading(false);return;}
    try {
      const response=await fetch(`/api/project?${new URLSearchParams({name})}`,{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error || "读取失败");
      if(request !== generation.current)return;
      if(data.version !== "Alpha 1.22.000" || !Array.isArray(data.environments) || !isUnifiedDiagnostics(data))throw new Error("项目数据版本不匹配或缺少统一诊断字段，请更新 Backend");
      const environments=data.environments as EnvironmentDoc[];
      const targetFocus=requestedFocusId ? resolveFocusCode(environments,requestedFocusId) : saved;
      const validated=validateFocus(environments,targetFocus || firstFocus(environments));
      setProject(data);setFocus(validated);focusRef.current=validated;
      const currentUrl=new URL(window.location.href);
      currentUrl.searchParams.delete("view");
      writeFocusToUrl(currentUrl,validated);
      window.history.replaceState(null,"",currentUrl.pathname+currentUrl.search);
      writePersistedFocus(name,validated);
    } catch(err) {
      if(request === generation.current){setError(err instanceof Error ? err.message : "读取失败");setFocus(null);focusRef.current=null;}
    } finally {if(request === generation.current)setLoading(false);}
  },[]);

  const refreshProjectSnapshot=useCallback(async(name=selectedRef.current)=>{
    if(!name||name!==selectedRef.current)return;
    const request=++generation.current;
    const preservedFocus=focusRef.current;
    try {
      const response=await fetch(`/api/project?${new URLSearchParams({name})}`,{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error || "读取失败");
      if(request!==generation.current||name!==selectedRef.current)return;
      if(data.version!=="Alpha 1.22.000"||!Array.isArray(data.environments)||!isUnifiedDiagnostics(data))throw new Error("项目数据版本不匹配或缺少统一诊断字段，请更新 Backend");
      const environments=data.environments as EnvironmentDoc[];
      const validated=validateFocus(environments,preservedFocus||firstFocus(environments));
      setProject(data);setFocus(validated);focusRef.current=validated;
      const url=new URL(window.location.href);
      writeFocusToUrl(url,validated);
      window.history.replaceState(null,"",url.pathname+url.search);
      if(validated)writePersistedFocus(name,validated);
      setError("");
    } catch(err) {
      if(request===generation.current&&name===selectedRef.current)setError(err instanceof Error?err.message:"读取失败");
    }
  },[]);

  useEffect(()=>{
    const requested=new URLSearchParams(window.location.search).get("project");
    // Initial URL selection synchronizes the external browser location with the workspace.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(requested && projects.includes(requested))void requestProjectSnapshot(requested);
  },[projects,requestProjectSnapshot]);

  useEffect(()=>{
    const name=project?.name;
    if(!name||name!==selected||typeof EventSource==="undefined")return;
    const stream=new EventSource(`/api/project/events?${new URLSearchParams({name})}`);
    const handle=(raw:Event)=>{
      let event:{type?:string;project?:string;revision?:number;paths?:string[]};
      try { event=JSON.parse((raw as MessageEvent<string>).data); }
      catch { return; }
      if(event.project!==name)return;
      if(event.type==="catalog-changed"){
        window.dispatchEvent(new window.CustomEvent("alpha-workspace:catalog-changed",{detail:event}));
        return;
      }
      if(event.type!=="snapshot"&&event.type!=="project-changed")return;
      window.dispatchEvent(new window.CustomEvent("alpha-workspace:project-changed",{detail:event}));
      const paths=event.paths||[];
      const harnessOnly=paths.length>0&&paths.every(item=>item===".Alpha_Workspace/harness"||item.startsWith(".Alpha_Workspace/harness/"));
      if(harnessOnly)return;
      setLiveRevision(current=>current+1);
      void refreshProjectSnapshot(name);
    };
    stream.addEventListener("snapshot",handle);
    stream.addEventListener("project-changed",handle);
    stream.addEventListener("catalog-changed",handle);
    return ()=>stream.close();
  },[project?.name,selected,refreshProjectSnapshot]);

  const setDocsFocus=useCallback((target:FocusInput)=>{
    const env=project?.environments.find(item=>item.name===target.envName);
    if(!env)return;
    const next=validateFocus([env],{
      envName:env.name,
      domain:target.domain,
      internalFile:target.internalFile,
      interface:target.interface,
      rev:(focusRef.current?.rev || 0)+1,
    })!;
    focusRef.current=next;setFocus(next);
    if(selectedRef.current) {
      writePersistedFocus(selectedRef.current,next);
      const url=new URL(window.location.href);
      url.searchParams.set("project",selectedRef.current);
      url.searchParams.delete("view");
      writeFocusToUrl(url,next);
      window.history.replaceState(null,"",url.pathname+url.search);
    }
  },[project]);

  const documentView=useMemo(()=>resolveDocumentNavigation(project?.environments || [],focus),[project,focus]);

  return {selected,loading,project,error,focus,documentView,setDocsFocus,requestProjectSnapshot,refreshProjectSnapshot,liveRevision};
}
export type ContextController=ReturnType<typeof useContextController>;
