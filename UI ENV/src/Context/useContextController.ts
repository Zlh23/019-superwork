"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {EnvironmentDoc,ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {mergeTypeCatalogs} from "@/shared/bridge/ProjectDocuments/typeRefs";
import {resolveDocumentNavigation} from "./documentNavigation";
import {type FocusInput,type WorkspaceFocus} from "./model";
import {readPersistedFocus,writePersistedFocus} from "./persistContext";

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
  const aspect=documents.find(item=>`__document__:${item.id}`===focus.internalFile);
  if(!aspect) {
    return {...focus,envName:env.name,domain:domain.name,internalFile:documents[0] ? `__document__:${documents[0].id}` : undefined,interface:undefined};
  }
  const iface=focus.interface && aspect.implementedInterfaces.includes(focus.interface) ? focus.interface : undefined;
  return {...focus,envName:env.name,domain:domain.name,internalFile:`__document__:${aspect.id}`,interface:iface};
}

export function useContextController(projects:string[]) {
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(false);
  const [project,setProject]=useState<ProjectSnapshotDTO|null>(null);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState<WorkspaceFocus|null>(null);
  const generation=useRef(0);
  const focusRef=useRef<WorkspaceFocus|null>(null);
  const selectedRef=useRef("");
  useEffect(()=>()=>{generation.current+=1;focusRef.current=null;selectedRef.current="";},[]);
  const requestProjectSnapshot=useCallback(async(name:string)=>{
    const request=++generation.current;
    // Retain saved focus for target project, but clear display immediately
    const saved=(selectedRef.current === name && focusRef.current !== null) ? focusRef.current : readPersistedFocus(name);
    selectedRef.current=name;
    setSelected(name);
    setFocus(null);
    focusRef.current=null;
    setLoading(Boolean(name));
    setError("");
    setProject(null);
    const url=new URL(window.location.href);
    if(name)url.searchParams.set("project",name);else url.searchParams.delete("project");
    window.history.replaceState(null,"",url.pathname+url.search);
    if(!name){setLoading(false);return;}
    try {
      const response=await fetch(`/api/project?${new URLSearchParams({name})}`);
      const data=await response.json();
      if(!response.ok)throw new Error(data.error || "读取失败");
      if(request !== generation.current)return;
      if(data.version !== "Alpha 1.1" || !Array.isArray(data.environments))throw new Error("项目数据版本不匹配，请更新 Backend");
      const validated=validateFocus(data.environments,saved);
      setProject(data);setFocus(validated);focusRef.current=validated;
    } catch(error) {
      if(request === generation.current){setError(error instanceof Error ? error.message : "读取失败");setFocus(null);focusRef.current=null;}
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
    const domain=env?.parts.domains.find(item=>item.name===target.domain);
    const selectedDomain=target.domain && domain ? domain : undefined;
    const aspect=domain?.documents?.find(item=>`__document__:${item.id}`===target.internalFile);
    const selectedAspect=target.internalFile && aspect ? aspect : undefined;
    const selectedInterface=selectedAspect?.implementedInterfaces.includes(target.interface || "")
      ? target.interface
      : selectedAspect?.implementedInterfaces[0];
    const next={
      envName:env.name,
      domain:selectedDomain?.name,
      internalFile:selectedAspect ? `__document__:${selectedAspect.id}` : undefined,
      interface:selectedInterface,
      rev:(focusRef.current?.rev || 0)+1
    };
    focusRef.current=next;setFocus(next);
    if(selectedRef.current)writePersistedFocus(selectedRef.current,next);
  },[project]);
  const documentView=useMemo(()=>resolveDocumentNavigation(project?.environments || [],focus),[project,focus]);
  const types=useMemo(()=>mergeTypeCatalogs(...(project?.environments || []).map(env=>env.types)),[project]);
  return {selected,loading,project,error,focus,documentView,types,setDocsFocus,requestProjectSnapshot};
}
export type ContextController=ReturnType<typeof useContextController>;
