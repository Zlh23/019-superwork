"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { listenForWorkbenchConsoleRequest, publishWorkbenchConsoleSnapshot, type WorkbenchExecutionJob } from "@/shared/environmentRuntime";
import { useProjectEventListener } from "@/Context/useProjectEvents";

function withoutOutput(job: WorkbenchExecutionJob): WorkbenchExecutionJob {
  return { ...job, output: "" };
}

export function DiagnosticsConsolePanel({ project, activeEnvironment, errors, warnings }: {
  project: string; activeEnvironment: string;
  errors: string[]; warnings: string[];
}) {
  const jobsRef = useRef<WorkbenchExecutionJob[]>([]);
  const diagnosticsRequestRef = useRef(0);
  const detailsRef = useRef<HTMLDetailsElement>(null);
  const summaryRef = useRef<HTMLElement>(null);
  const [problemsOpen,setProblemsOpen]=useState(false);
  const [diagnostics,setDiagnostics]=useState<{project:string;errors:string[];warnings:string[]}|null>(null);
  const [diagnosticsLoading,setDiagnosticsLoading]=useState(false);
  const [diagnosticsError,setDiagnosticsError]=useState("");
  const [popoverPosition,setPopoverPosition]=useState({top:0,right:0});
  const [environmentSelection, setEnvironmentSelection] = useState({
    sourceEnvironment: activeEnvironment,
    selectedEnvironment: activeEnvironment,
  });
  if (environmentSelection.sourceEnvironment !== activeEnvironment) {
    setEnvironmentSelection({ sourceEnvironment: activeEnvironment, selectedEnvironment: activeEnvironment });
  }
  const environmentName = environmentSelection.selectedEnvironment || activeEnvironment;
  const currentDiagnostics=diagnostics?.project===project?diagnostics:{project,errors,warnings};
  const count=currentDiagnostics.errors.length+currentDiagnostics.warnings.length;
  const loadDiagnostics=useCallback(async()=>{
    if(!project)return;
    const request=++diagnosticsRequestRef.current;
    setDiagnosticsLoading(true);setDiagnosticsError("");
    try{
      const response=await fetch(`/api/project?${new URLSearchParams({name:project,view:"diagnostics"})}`,{cache:"no-store"});
      const data=await response.json() as {errors?:string[];warnings?:string[];error?:string};
      if(!response.ok)throw new Error(data.error||"读取项目问题失败");
      if(request!==diagnosticsRequestRef.current)return;
      setDiagnostics({project,errors:data.errors||[],warnings:data.warnings||[]});
    }catch(error){if(request===diagnosticsRequestRef.current)setDiagnosticsError(error instanceof Error?error.message:"读取项目问题失败");}
    finally{if(request===diagnosticsRequestRef.current)setDiagnosticsLoading(false);}
  },[project]);
  useEffect(()=>{void loadDiagnostics();},[loadDiagnostics]);
  useProjectEventListener(project,changed=>{
    const paths=changed.paths||[];
    if(changed.type==="snapshot"||paths.includes("*")||paths.some(path=>!path.startsWith(".Alpha_Workspace/harness/")))void loadDiagnostics();
  });
  const updateJobs = useCallback((update: (current: WorkbenchExecutionJob[]) => WorkbenchExecutionJob[]) => {
    jobsRef.current = update(jobsRef.current).slice(-32).map(withoutOutput);
  }, []);
  const upsertJob = useCallback((job: WorkbenchExecutionJob) => {
    updateJobs(current => [...current.filter(item => item.id !== job.id), job]);
  }, [updateJobs]);

  useEffect(() => {
    if (!project || !environmentName) { jobsRef.current = []; return; }
    let disposed = false;
    let polling = false;
    const load = async () => {
      if (polling) return;
      polling = true;
      try {
        const params = new URLSearchParams({ project, environment: environmentName });
        const latestResponse = await fetch(`/api/environment-execution?${params}`, { cache: "no-store" });
        const latestData = await latestResponse.json();
        if (disposed) return;
        if (!latestResponse.ok) throw new Error(latestData.error || "读取 Environment 任务失败");
        const latest = latestData.job as WorkbenchExecutionJob | null;
        if (latest) upsertJob(latest);
        const ids = jobsRef.current.filter(job => job.status === "running").map(job => job.id);
        const updates = await Promise.all(ids.map(async id => {
          const jobParams = new URLSearchParams({ project, environment: environmentName, id });
          const response = await fetch(`/api/environment-execution?${jobParams}`, { cache: "no-store" });
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || "读取 Environment 任务失败");
          return data.job as WorkbenchExecutionJob;
        }));
        if (disposed) return;
        updates.forEach(upsertJob);
        const all = [...jobsRef.current].sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
        const current = [...all].reverse().find(job => job.status === "running") ?? all.at(-1) ?? null;
        publishWorkbenchConsoleSnapshot({ environmentName, job: current ? withoutOutput(current) : null });
      } catch (error) {
        if (disposed) return;
        const message = error instanceof Error ? error.message : "Backend 服务暂不可用";
        publishWorkbenchConsoleSnapshot({ environmentName, job: null, error: message });
      } finally { polling = false; }
    };
    void load();
    const interval = window.setInterval(() => { void load(); }, 700);
    return () => { disposed = true; window.clearInterval(interval); };
  }, [environmentName, project, upsertJob]);

  useEffect(() => listenForWorkbenchConsoleRequest(request => {
    setEnvironmentSelection({ sourceEnvironment: activeEnvironment, selectedEnvironment: request.environmentName });
    if (request.action === "run") {
      void fetch("/api/environment-execution", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ project, environment: request.environmentName, stage: request.stage, mode: request.mode ?? "installed", scriptHash: request.scriptHash }),
      }).then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Environment 阶段启动失败");
        const job = data.job as WorkbenchExecutionJob;
        upsertJob(job);
        publishWorkbenchConsoleSnapshot({ environmentName: request.environmentName, job: withoutOutput(job) });
      }).catch(error => {
        const message = error instanceof Error ? error.message : "Environment 阶段启动失败";
        publishWorkbenchConsoleSnapshot({ environmentName: request.environmentName, job: null, error: message });
      });
    } else if (request.action === "stop" && request.jobId) {
      const params = new URLSearchParams({ project, environment: request.environmentName, id: request.jobId });
      void fetch(`/api/environment-execution?${params}`, { method: "DELETE" }).then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "停止 Environment 阶段失败");
        const job = data.job as WorkbenchExecutionJob;
        upsertJob(job);
        publishWorkbenchConsoleSnapshot({ environmentName: request.environmentName, job: withoutOutput(job) });
      }).catch(error => {
        const message = error instanceof Error ? error.message : "停止 Environment 阶段失败";
        publishWorkbenchConsoleSnapshot({ environmentName: request.environmentName, job: null, error: message });
      });
    }
  }), [activeEnvironment, project, upsertJob]);

  useLayoutEffect(()=>{
    if(!problemsOpen)return;
    const updatePosition=()=>{
      const rect=summaryRef.current?.getBoundingClientRect();
      if(rect){
        const width=Math.min(520,window.innerWidth-32);
        const maxRight=Math.max(8,window.innerWidth-width-8);
        const maxHeight=Math.min(520,window.innerHeight*0.55);
        setPopoverPosition({
          top:Math.max(8,Math.min(rect.bottom+6,window.innerHeight-maxHeight-8)),
          right:Math.min(maxRight,Math.max(8,window.innerWidth-rect.right)),
        });
      }
    };
    updatePosition();
    window.addEventListener("resize",updatePosition);
    window.addEventListener("scroll",updatePosition,true);
    return ()=>{
      window.removeEventListener("resize",updatePosition);
      window.removeEventListener("scroll",updatePosition,true);
    };
  },[problemsOpen]);
  const popover=problemsOpen&&typeof document!=="undefined"?createPortal(
    <div id="workbench-diagnostics-content" className="workbench-problems-popover" style={{top:popoverPosition.top,right:popoverPosition.right}} role="region" aria-label="警告详情" aria-live="polite">
      {diagnosticsError&&!diagnostics?.project ? <p className="workbench-diagnostics-empty" role="alert">{diagnosticsError}</p> : diagnosticsLoading&&!diagnostics?.project ? <p className="workbench-diagnostics-empty">正在读取警告…</p> : !currentDiagnostics.errors.length && !currentDiagnostics.warnings.length ? <p className="workbench-diagnostics-empty">无警告，无报错</p> : <ul>
        {currentDiagnostics.errors.map((error, index) => <li className="workbench-diagnostic-error" key={`error:${index}`}><span>错误</span>{error}</li>)}
        {currentDiagnostics.warnings.map((warning, index) => <li className="workbench-diagnostic-warning" key={`warning:${index}`}><span>警告</span>{warning}</li>)}
      </ul>}
    </div>,document.body):null;
  return <details ref={detailsRef} className="workbench-problems-disclosure" onToggle={event=>setProblemsOpen(event.currentTarget.open)}>
    <summary ref={summaryRef} aria-label={`查看警告与错误，共 ${count} 条`} aria-controls="workbench-diagnostics-content" aria-live="polite"><span>警告</span><span className="workbench-diagnostics-count">{count}</span></summary>
    {popover}
  </details>;
}
