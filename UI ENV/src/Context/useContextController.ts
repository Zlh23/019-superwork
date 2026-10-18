"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {EnvironmentDoc,ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {resolveDocumentNavigation} from "./documentNavigation";
import {type FocusInput,type WorkspaceFocus} from "./model";
import {readPersistedFocus,writePersistedFocus} from "./persistContext";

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
  let first=0x811c9dc5,second=0x9e3779b9;
  for(let index=0;index<value.length;index++){
    const codeUnit=value.charCodeAt(index);
    first=Math.imul(first^codeUnit,0x01000193);
    second=Math.imul(second^codeUnit,0x85ebca6b);
  }
  return `f${(first>>>0).toString(16).padStart(8,"0")}${(second>>>0).toString(16).padStart(8,"0")}`;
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
        for(const iface of aspect.implementedInterfaces){
          const interfaceFocus={...aspectFocus,interface:iface};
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
  const env=environments.find(item=>item.name===focus.envName);
  if(!env) {
    const first=environments[0];
    return first ? {...focus,envName:first.name,domain:undefined,internalFile:undefined,interface:undefined} : null;
  }
  if(!focus.domain)return {...focus,envName:env.name,internalFile:undefined,interface:undefined};

  const domain=env.parts.domains.find(item=>item.name===focus.domain);
  if(!domain) {
    const first=env.parts.domains[0];
    return {...focus,envName:env.name,domain:first?.name,internalFile:undefined,interface:undefined};
  }
  if(!focus.internalFile)return {...focus,envName:env.name,domain:domain.name,interface:undefined};

  const documents=domain.documents || [];
  const aspect=documents.find(item=>`__document__:${item.path}`===focus.internalFile);
  if(!aspect) {
    return {...focus,envName:env.name,domain:domain.name,internalFile:documents[0] ? `__document__:${documents[0].path}` : undefined,interface:undefined};
  }
  const iface=focus.interface && aspect.implementedInterfaces.includes(focus.interface) ? focus.interface : undefined;
  return {...focus,envName:env.name,domain:domain.name,internalFile:`__document__:${aspect.path}`,interface:iface};
}

export function useContextController(projects:string[]) {
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(false);
  const [project,setProject]=useState<ProjectSnapshotDTO|null>(null);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState<WorkspaceFocus|null>(null);
  const [workbenchView,setWorkbenchView]=useState<WorkbenchView>("main");
  const [viewReady,setViewReady]=useState(false);
  const generation=useRef(0);
  const focusRef=useRef<WorkspaceFocus|null>(null);
  const selectedRef=useRef("");
  const viewRef=useRef<WorkbenchView>("main");

  // Read view mode from URL after mount (window exists in browser)
  useEffect(()=>{
    const url=new URL(window.location.href);
    const view=readViewFromUrl(url);
    viewRef.current=view;
    // The browser URL is external state and is only available after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setWorkbenchView(view);
    setViewReady(true);
  },[]);

  useEffect(()=>()=>{generation.current+=1;focusRef.current=null;selectedRef.current="";viewRef.current="main";},[]);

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
      const response=await fetch(`/api/project?${new URLSearchParams({name})}`);
      const data=await response.json();
      if(!response.ok)throw new Error(data.error || "读取失败");
      if(request !== generation.current)return;
      if(data.version !== "Alpha 1.1" || !Array.isArray(data.environments))throw new Error("项目数据版本不匹配，请更新 Backend");
      const targetView=viewRef.current;
      const scopedEnvironments=data.environments.filter((item:EnvironmentDoc)=>item.scope===viewToScope(targetView));
      const targetFocus=targetView===requestView ? (requestedFocusId ? resolveFocusCode(scopedEnvironments,requestedFocusId) : saved) : readPersistedFocus(name,targetView);
      const validated=validateFocus(scopedEnvironments,targetFocus);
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
    const domain=env.parts.domains.find(item=>item.name===target.domain);
    const selectedDomain=target.domain ? domain : undefined;
    const aspect=domain?.documents?.find(item=>`__document__:${item.path}`===target.internalFile);
    const selectedAspect=target.internalFile ? aspect : undefined;
    const selectedInterface=selectedAspect?.implementedInterfaces.includes(target.interface || "")
      ? target.interface
      : selectedAspect?.implementedInterfaces[0];
    const next={
      envName:env.name,
      domain:selectedDomain?.name,
      internalFile:selectedAspect ? `__document__:${selectedAspect.path}` : undefined,
      interface:selectedInterface,
      rev:(focusRef.current?.rev || 0)+1
    };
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
    const validated=project ? validateFocus(scopedEnvironments,saved) : saved;
    focusRef.current=validated;
    setFocus(validated);
    if(selectedRef.current && project)writePersistedFocus(selectedRef.current,view,validated);
    const url=new URL(window.location.href);
    writeViewToUrl(url,view);
    writeFocusToUrl(url,validated);
    window.history.replaceState(null,"",url.pathname+url.search);
  },[project]);

  return {selected,loading,project,error,focus,documentView,workbenchView,viewReady,setWorkbenchView:setWorkbenchViewWithUrl,setDocsFocus,requestProjectSnapshot};
}
export type ContextController=ReturnType<typeof useContextController>;
