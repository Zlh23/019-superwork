"use client";
import {useCallback,useEffect,useMemo,useRef,useState,useSyncExternalStore} from "react";
import type {EnvironmentDoc,ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {resolveDocumentNavigation} from "./documentNavigation";
import {type FocusInput,type WorkspaceFocus} from "./model";
import {readPersistedFocus,writePersistedFocus} from "./persistContext";
import {focusToken} from "./focusToken";

function subscribeNothing(){return ()=>{};}
function clientTrue(){return true;}
function serverFalse(){return false;}

const focusParam="focus";
const obsoleteFocusParams=["focusEnv","focusDomain","focusAspect","focusInterface"] as const;
const viewParam="view";

export type WorkbenchView="main"|"demo";
function viewToScope(view:WorkbenchView):string{return view;}
function readViewFromUrl(url:URL):WorkbenchView{
  const view=url.searchParams.get(viewParam);
  return view==="demo" ? "demo" : "main";
}
function writeViewToUrl(url:URL,view:WorkbenchView){
  if(view==="demo"){url.searchParams.set(viewParam,"demo");}else{url.searchParams.delete(viewParam);}
}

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
      for(const aspect of domain.documents||[]){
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
  const documents=domain.documents || [];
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

export function useContextController(projects:string[]) {
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(false);
  const [project,setProject]=useState<ProjectSnapshotDTO|null>(null);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState<WorkspaceFocus|null>(null);
  const [workbenchView,setWorkbenchView]=useState<WorkbenchView>("main");
  /** Client-only flag via useSyncExternalStore so SSR and hydration snapshots stay false/identical. */
  const isClient=useSyncExternalStore(subscribeNothing,clientTrue,serverFalse);
  const generation=useRef(0);
  const focusRef=useRef<WorkspaceFocus|null>(null);
  const selectedRef=useRef("");
  const viewRef=useRef<WorkbenchView>("main");
  const urlViewSynced=useRef(false);

  // After hydration, sync Main/Demo from the browser URL without changing the SSR/hydrate tree.
  useEffect(()=>{
    if(!isClient||urlViewSynced.current)return;
    urlViewSynced.current=true;
    const url=new URL(window.location.href);
    const view=readViewFromUrl(url);
    viewRef.current=view;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Browser URL is external state available only on the client.
    setWorkbenchView(view);
  },[isClient]);

  useEffect(()=>()=>{generation.current+=1;focusRef.current=null;selectedRef.current="";viewRef.current="main";urlViewSynced.current=false;},[]);

  const requestProjectSnapshot=useCallback(async(name:string)=>{
    const request=++generation.current;
    const url=new URL(window.location.href);
    const urlProject=url.searchParams.get("project");
    const requestView=viewRef.current;
    const requestedFocusId=readFocusIdFromUrl(url,name);
    const saved=requestedFocusId ? null : ((selectedRef.current === name && focusRef.current !== null) ? focusRef.current : readPersistedFocus(name,requestView));
    selectedRef.current=name;
    setSelected(name);
    setFocus(null);
    focusRef.current=null;
    setLoading(Boolean(name));
    setError("");
    setProject(null);
    if(name)url.searchParams.set("project",name);else url.searchParams.delete("project");
    if(urlProject!==name)writeFocusToUrl(url,null);
    writeViewToUrl(url,requestView);
    window.history.replaceState(null,"",url.pathname+url.search);
    if(!name){setLoading(false);return;}
    try {
      const response=await fetch(`/api/project?${new URLSearchParams({name})}`,{cache:"no-store"});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error || "读取失败");
      if(request !== generation.current)return;
      if(data.version !== "Alpha 1.10.000" || !Array.isArray(data.environments) || !data.diagnosticsByTarget || !["main","demo"].every(target=>Array.isArray(data.diagnosticsByTarget[target as "main"|"demo"]?.warnings)&&Array.isArray(data.diagnosticsByTarget[target as "main"|"demo"]?.errors)))throw new Error("项目数据版本不匹配或缺少 Main/Demo 独立警告，请更新 Backend");
      const targetView=viewRef.current;
      const scopedEnvironments=data.environments.filter((item:EnvironmentDoc)=>item.scope===viewToScope(targetView));
      const targetFocus=targetView===requestView ? (requestedFocusId ? resolveFocusCode(scopedEnvironments,requestedFocusId) : saved) : readPersistedFocus(name,targetView);
      const validated=validateFocus(scopedEnvironments,targetFocus || firstFocus(scopedEnvironments));
      setProject(data);setFocus(validated);focusRef.current=validated;
      const currentUrl=new URL(window.location.href);
      writeViewToUrl(currentUrl,targetView);
      writeFocusToUrl(currentUrl,validated);
      window.history.replaceState(null,"",currentUrl.pathname+currentUrl.search);
      writePersistedFocus(name,targetView,validated);
    } catch(err) {
      if(request === generation.current){setError(err instanceof Error ? err.message : "读取失败");setFocus(null);focusRef.current=null;}
    } finally {if(request === generation.current)setLoading(false);}
  },[]);

  useEffect(()=>{
    const requested=new URLSearchParams(window.location.search).get("project");
    // Initial URL selection synchronizes the external browser location with the workspace.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if(requested && projects.includes(requested))void requestProjectSnapshot(requested);
  },[projects,requestProjectSnapshot]);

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
      writePersistedFocus(selectedRef.current,viewRef.current,next);
      const url=new URL(window.location.href);
      url.searchParams.set("project",selectedRef.current);
      writeViewToUrl(url,viewRef.current);
      writeFocusToUrl(url,next);
      window.history.replaceState(null,"",url.pathname+url.search);
    }
  },[project]);

  const documentView=useMemo(()=>resolveDocumentNavigation(project?.environments.filter((item:EnvironmentDoc)=>item.scope===viewToScope(workbenchView)) || [],focus),[project,focus,workbenchView]);

  const setWorkbenchViewWithUrl=useCallback((view:WorkbenchView)=>{
    if(view===viewRef.current)return;
    const previousView=viewRef.current;
    if(selectedRef.current && focusRef.current){
      writePersistedFocus(selectedRef.current,previousView,focusRef.current);
    }
    viewRef.current=view;
    setWorkbenchView(view);
    const scopedEnvironments=project?.environments.filter((item:EnvironmentDoc)=>item.scope===viewToScope(view)) || [];
    const saved=selectedRef.current ? readPersistedFocus(selectedRef.current,view) : null;
    const validated=project ? validateFocus(scopedEnvironments,saved || firstFocus(scopedEnvironments)) : saved;
    focusRef.current=validated;
    setFocus(validated);
    if(selectedRef.current && project)writePersistedFocus(selectedRef.current,view,validated);
    const url=new URL(window.location.href);
    writeViewToUrl(url,view);
    writeFocusToUrl(url,validated);
    window.history.replaceState(null,"",url.pathname+url.search);
  },[project]);

  return {selected,loading,project,error,focus,documentView,workbenchView,setWorkbenchView:setWorkbenchViewWithUrl,setDocsFocus,requestProjectSnapshot};
}
export type ContextController=ReturnType<typeof useContextController>;
