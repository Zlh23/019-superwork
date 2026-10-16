"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {ProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {mergeTypeCatalogs} from "@/shared/bridge/ProjectDocuments/typeRefs";
import {resolveDocumentNavigation} from "./documentNavigation";
import {type FocusInput,type WorkspaceFocus} from "./model";
import {readPersistedFocus,writePersistedFocus} from "./persistContext";
export function useContextController(projects:string[]) {
  const [selected,setSelected]=useState("");
  const [loading,setLoading]=useState(false);
  const [project,setProject]=useState<ProjectSnapshotDTO|null>(null);
  const [error,setError]=useState("");
  const [focus,setFocus]=useState<WorkspaceFocus|null>(null);
  const generation=useRef(0);
  const focusRef=useRef<WorkspaceFocus|null>(null);
  const selectedRef=useRef("");
  useEffect(()=>()=>{generation.current+=1;},[]);
  const requestProjectSnapshot=useCallback(async(name:string)=>{
    const request=++generation.current;
    const saved=selectedRef.current === name ? focusRef.current : readPersistedFocus(name);
    selectedRef.current=name;
    setSelected(name);setLoading(Boolean(name));setError("");setProject(null);
    const url=new URL(window.location.href);
    if(name)url.searchParams.set("project",name);else url.searchParams.delete("project");
    window.history.replaceState(null,"",url.pathname+url.search);
    if(!name){setFocus(null);focusRef.current=null;return;}
    try {
      const response=await fetch(`/api/project?${new URLSearchParams({name})}`);
      const data=await response.json();
      if(!response.ok)throw new Error(data.error || "读取失败");
      if(request !== generation.current)return;
      if(data.version !== "Alpha 1.1" || !Array.isArray(data.environments))throw new Error("项目数据版本不匹配，请更新 Backend");
      setProject(data);setFocus(saved);focusRef.current=saved;
    } catch(error) {
      if(request === generation.current)setError(error instanceof Error ? error.message : "读取失败");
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
    const domain=env?.parts.domains.find(item=>item.name===target.domain);
    const aspect=domain?.documents?.find(item=>`__document__:${item.id}`===target.internalFile);
    const next={...target,interface:target.interface || aspect?.implementedInterfaces[0] || "",rev:(focusRef.current?.rev || 0)+1};
    focusRef.current=next;setFocus(next);
    if(selectedRef.current)writePersistedFocus(selectedRef.current,next);
  },[project]);
  const documentView=useMemo(()=>resolveDocumentNavigation(project?.environments || [],focus),[project,focus]);
  const types=useMemo(()=>mergeTypeCatalogs(...(project?.environments || []).map(env=>env.types)),[project]);
  return {selected,loading,project,error,focus,documentView,types,setDocsFocus,requestProjectSnapshot};
}
export type ContextController=ReturnType<typeof useContextController>;
