"use client";
import {useCallback,useEffect,useLayoutEffect,useRef,useState,type CSSProperties,type RefObject} from "react";
import {useContextController} from "@/Context/useContextController";
import type {FocusInput} from "@/Context/model";
import {useContextFocus} from "@/Context/useContextFocus";
import {useDocumentScrollEdges} from "@/Documents/useDocumentScrollEdges";
import {EnvironmentPanel,AspectPanel} from "@/Documents/components/EnvironmentPanel";
import {MarkdownView} from "@/Documents/components/MarkdownView";
import {readFeatureFocus,writeFeatureFocus,type FeatureFocus} from "@/Context/featureFocus";
import {InterfaceContractCard,InterfaceExplanation} from "@/Documents/components/InterfaceExplanation";
import {buildSourceTree,SourceTree} from "@/Documents/components/SourceTree";
import {ProjectDockBar} from "@/Context/ProjectDockBar";
import {WarningFloat} from "@/Layout/components/WarningFloat";
import {VersionComparison, type DemoComparisonDTO} from "@/Layout/components/VersionComparison";
import {VersionedTextDetail} from "@/Layout/components/VersionedTextDetail";
import {VersionHistoryControl} from "@/Documents/components/VersionHistoryControl";
import {SourceDiff, useSourceDiffState, type SourceDiffState} from "@/Documents/components/SourceDiff";
const EMPTY_SOURCE_READER_STATE:SourceDiffState={files:[],aspectStatus:"unchanged",addedLines:0,removedLines:0,error:"",loading:false};
import {focusToken} from "@/Context/focusToken";
import type {HistoricalProjectSnapshotDTO} from "@/shared/bridge/appBridge";
import {FloatingPagePreview} from "@/Layout/components/FloatingPagePreview";
import type {FloatingPreviewTarget,FloatingPreviewWindow} from "@/shared/environmentRuntime";
import {WorkspaceLayoutProvider,WorkspaceSplit} from "@/Layout/workspace/WorkspaceLayout";
import {colorsForAspects,colorsForDomains} from "@/shared/domainColors";
import type {DomainInterface,EnvironmentDoc,SourceOwner} from "@/shared/bridge/appBridge";
type Props={initialProjects:string[];initialListError?:string};
const interfaceImplementationKey=(iface:DomainInterface|undefined)=>iface?.implementation?`${iface.implementation.path}:${iface.implementation.line}`:"";
const interfaceVersionText=(iface:DomainInterface)=>`${iface.markdown}${iface.implementation?`\n\n实现源码位置：${iface.implementation.path}:${iface.implementation.line}`:""}`;

function DomainAspectFrame({ containerRef, scopeKey }: { containerRef: RefObject<HTMLDivElement | null>; scopeKey: string }) {
  const [frame, setFrame] = useState<{ points: string; color: string } | null>(null);

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const domain = container.querySelector<HTMLElement>(".env-domains-slot");
    const aspect = container.querySelector<HTMLElement>(".workbench-middle");
    const interfaceSelection = container.querySelector<HTMLElement>(".workbench-interface-list");
    let animation = 0;
    const measure = () => {
      if (!domain || !aspect || !interfaceSelection) {
        setFrame(null);
        return;
      }
      const bounds = container.getBoundingClientRect();
      const d = domain.getBoundingClientRect();
      const a = aspect.getBoundingClientRect();
      const s = interfaceSelection.getBoundingClientRect();
      if (!d.width || !d.height || !a.width || !a.height || !s.width || !s.height) {
        setFrame(null);
        return;
      }
      const left = d.left - bounds.left + 0.5;
      const top = Math.min(a.top, s.top) - bounds.top + 0.5;
      const selectionRight = s.right - bounds.left - 0.5;
      const selectionBottom = s.bottom - bounds.top - 0.5;
      const aspectLeft = a.left - bounds.left + 0.5;
      const aspectRight = a.right - bounds.left - 0.5;
      const domainTop = d.top - bounds.top + 0.5;
      const bottom = Math.min(bounds.height, Math.max(d.bottom, a.bottom) - bounds.top) - 0.5;
      const points = chamferPolygon([
        { x: aspectLeft, y: top },
        { x: selectionRight, y: top },
        { x: selectionRight, y: selectionBottom },
        { x: aspectRight, y: selectionBottom },
        { x: aspectRight, y: bottom },
        { x: left, y: bottom },
        { x: left, y: domainTop },
        { x: aspectLeft, y: domainTop },
      ], 8);
      const color = getComputedStyle(domain).getPropertyValue("--domain-accent").trim() || "#59677a";
      setFrame(current => current?.points === points && current.color === color ? current : { points, color });
    };
    const scheduleMeasure = () => {
      cancelAnimationFrame(animation);
      animation = requestAnimationFrame(measure);
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(container);
    if (domain) observer.observe(domain);
    if (aspect) observer.observe(aspect);
    if (interfaceSelection) observer.observe(interfaceSelection);
    scheduleMeasure();
    return () => {
      observer.disconnect();
      cancelAnimationFrame(animation);
    };
  }, [containerRef, scopeKey]);

  return frame ? <svg className="domain-aspect-frame" aria-hidden="true">
    <polygon points={frame.points} fill="none" stroke={frame.color} strokeWidth="1" strokeLinejoin="miter" />
  </svg> : null;
}

type Point = { x: number; y: number };

function chamferPolygon(vertices: Point[], radius: number): string {
  const unique = vertices.filter((point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return Math.hypot(next.x - point.x, next.y - point.y) > 0.01;
  });
  const corners = unique.filter((point, index) => {
    const previous = unique[(index + unique.length - 1) % unique.length];
    const next = unique[(index + 1) % unique.length];
    const cross = (point.x - previous.x) * (next.y - point.y) - (point.y - previous.y) * (next.x - point.x);
    return Math.abs(cross) > 0.01;
  });
  return corners.flatMap((point, index) => {
    const previous = corners[(index + corners.length - 1) % corners.length];
    const next = corners[(index + 1) % corners.length];
    const previousLength = Math.hypot(previous.x - point.x, previous.y - point.y);
    const nextLength = Math.hypot(next.x - point.x, next.y - point.y);
    const inset = Math.min(radius, previousLength / 2, nextLength / 2);
    return [
      { x: point.x + (previous.x - point.x) / previousLength * inset, y: point.y + (previous.y - point.y) / previousLength * inset },
      { x: point.x + (next.x - point.x) / nextLength * inset, y: point.y + (next.y - point.y) / nextLength * inset },
    ];
  }).map(point => `${point.x},${point.y}`).join(" ");
}

export function DocumentWorkbench({initialProjects,initialListError=""}:Props) {
  return <WorkspaceLayoutProvider><DocumentWorkbenchContent initialProjects={initialProjects} initialListError={initialListError}/></WorkspaceLayoutProvider>;
}

function DocumentWorkbenchContent({initialProjects,initialListError=""}:Props) {
  const workspace=useContextController(initialProjects);
  const [floatingPreviews,setFloatingPreviews]=useState<FloatingPreviewWindow[]>([]);
  const [openFeatures,setOpenFeatures]=useState<FeatureFocus[]>([]);
  const [showVersionComparison,setShowVersionComparison]=useState(false);
  const [comparisonTag,setComparisonTag]=useState("");
  const [demoComparisonTag,setDemoComparisonTag]=useState("");
  const [historyProject,setHistoryProject]=useState<HistoricalProjectSnapshotDTO|null>(null);
  const [demoComparison,setDemoComparison]=useState<DemoComparisonDTO|null>(null);
  const [comparisonFocus,setComparisonFocus]=useState<FocusInput|null>(null);
  const [compareInterfaceSelection,setCompareInterfaceSelection]=useState<{focusKey:string;signature:string}|null>(null);
  const [compareInterfaceId,setCompareInterfaceId]=useState("");
  const [selectedSourceId,setSelectedSourceId]=useState("");
  const [selectedSourceLine,setSelectedSourceLine]=useState<number|null>(null);
  const [selectedSourceOwner,setSelectedSourceOwner]=useState<SourceOwner|null>(null);
  const [interfaceReadingTab,setInterfaceReadingTab]=useState<"pseudocode"|"source">("pseudocode");
  const nextPreviewId=useRef(1);
  const rootRef=useRef<HTMLDivElement>(null),mainSplitRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const tag=new URL(window.location.href).searchParams.get("compareTag") || "";
    const url=new URL(window.location.href);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Rehydrate the initial Focus from the browser URL after hydration.
    setCompareInterfaceId(url.searchParams.get("iface") || "");
    setSelectedSourceId(url.searchParams.get("source") || "");
    const sourceLine=Number(url.searchParams.get("sourceLine"));
    setSelectedSourceLine(Number.isSafeInteger(sourceLine)&&sourceLine>0?sourceLine:null);
    if(url.searchParams.has("source"))setInterfaceReadingTab("source");
    let changedUrl=false;
    if(url.searchParams.has("demoFrom")){url.searchParams.delete("demoFrom");changedUrl=true;}
    if(url.searchParams.has("demoTo")){url.searchParams.delete("demoTo");changedUrl=true;}
    if(changedUrl)window.history.replaceState(null,"",url.pathname+url.search);
    if(tag){
      setComparisonTag(tag);
      setShowVersionComparison(true);
    }
    const demoTag=url.searchParams.get("demoCompareTag") || "";
    if(demoTag){
      setDemoComparisonTag(demoTag);
      if(url.searchParams.get("view")==="demo")setShowVersionComparison(true);
    }
  },[]);
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Feature expansion is external URL state on initial load.
    setOpenFeatures(readFeatureFocus(window.location.search));
  },[]);
  const setFeatureFocusInUrl=useCallback((features:FeatureFocus[])=>{
    setOpenFeatures(features);
    const url=new URL(window.location.href);
    writeFeatureFocus(url,features);
    window.history.replaceState(null,"",url.pathname+url.search);
  },[]);
  const setComparisonTagInUrl=useCallback((tag:string)=>{
    const url=new URL(window.location.href);
    if(tag)url.searchParams.set("compareTag",tag);else url.searchParams.delete("compareTag");
    window.history.replaceState(null,"",url.pathname+url.search);
    setComparisonTag(tag);
  },[]);
  const setDemoComparisonTagInUrl=useCallback((tag:string)=>{
    const url=new URL(window.location.href);
    if(tag)url.searchParams.set("demoCompareTag",tag);else url.searchParams.delete("demoCompareTag");
    window.history.replaceState(null,"",url.pathname+url.search);
    setDemoComparisonTag(tag);
  },[]);
  const resetComparisonState=useCallback(()=>{
    setShowVersionComparison(false);
    setComparisonTagInUrl("");
    setDemoComparisonTagInUrl("");
    setHistoryProject(null);
    setDemoComparison(null);
    setComparisonFocus(null);
    setCompareInterfaceSelection(null);
    setCompareInterfaceId("");
    setSelectedSourceId("");setSelectedSourceOwner(null);
    const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
  },[setComparisonTagInUrl,setDemoComparisonTagInUrl]);
  const handleHistoryProjectChange=useCallback((project:HistoricalProjectSnapshotDTO|null)=>{
    setHistoryProject(project);
    if(!project)setCompareInterfaceSelection(null);
  },[]);
  const handleDemoComparisonChange=useCallback((comparison:DemoComparisonDTO|null)=>setDemoComparison(comparison),[]);
  useContextFocus(rootRef,workspace.focus);useDocumentScrollEdges(rootRef);
  const payload=workspace.project;
  const scopedEnvironments=payload?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const activeHistoryProject=workspace.workbenchView==="main"?historyProject:null;
  const historicalEnvironments=activeHistoryProject?.environments.filter((item:EnvironmentDoc)=>item.scope===workspace.workbenchView) || [];
  const view=comparisonFocus ? {activeName:comparisonFocus.envName,sectionId:comparisonFocus.domain || "",ifaceSig:comparisonFocus.interface || "",designTab:comparisonFocus.internalFile || ""} : workspace.documentView;
  const onDocsFocus=(target:FocusInput)=>{
    const sameAspect=target.envName===view.activeName&&(target.domain||"")===view.sectionId&&(target.internalFile||"")===view.designTab;
    if(!sameAspect){
      if(openFeatures.length)setFeatureFocusInUrl([]);
      setCompareInterfaceSelection(null);setCompareInterfaceId("");setSelectedSourceId("");setSelectedSourceOwner(null);
      const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");window.history.replaceState(null,"",url.pathname+url.search);
    }
    const targetEnv=scopedEnvironments.find(item=>item.name===target.envName);
    const targetDomain=targetEnv?.parts.domains.find(item=>item.name===target.domain);
    const targetAspect=targetDomain?.documents?.find(item=>`__document__:${item.path}`===target.internalFile);
    const targetInterface=targetDomain?.interfaces.some(item=>item.sig===target.interface);
    const currentHasTarget=!!targetEnv&&(!target.domain||!!targetDomain)&&(!target.internalFile||!!targetAspect)&&(!target.interface||targetInterface);
    if(activeHistoryProject&&!currentHasTarget){setComparisonFocus(target);return;}
    setComparisonFocus(null);
    workspace.setDocsFocus(target);
  };
  const env=scopedEnvironments.find(item=>item.name===view.activeName);
  const domain=env?.parts.domains.find(item=>item.name===view.sectionId);
  const selectedAspectPath=view.designTab.replace(/^__document__:/,"");
  const aspect=selectedAspectPath?domain?.documents?.find(item=>item.path===selectedAspectPath):domain?.documents?.[0];
  const iface=domain?.interfaces.find(item=>item.sig===view.ifaceSig);
  const previousEnv=historicalEnvironments.find(item=>item.name===view.activeName);
  const previousDomain=previousEnv?.parts.domains.find(item=>item.name===view.sectionId);
  const previousAspect=selectedAspectPath?previousDomain?.documents?.find(item=>item.path===selectedAspectPath):previousDomain?.documents?.find(item=>item.path===aspect?.path) || previousDomain?.documents?.[0];
  const activeEnv=env||previousEnv,activeDomain=domain||previousDomain,activeAspect=aspect||previousAspect;
  const domainNames=[...scopedEnvironments,...historicalEnvironments].flatMap(item=>item.parts.domains.map(entry=>entry.name));
  const domainAccent=activeDomain?colorsForDomains(domainNames)[activeDomain.name]:undefined;
  const domainColors=colorsForDomains(domainNames);
  const sourceAspectDisplay=Object.fromEntries([...(payload?.environments||[]),...historicalEnvironments].flatMap(environment=>environment.parts.domains.flatMap(sourceDomain=>{const aspectColors=colorsForAspects((sourceDomain.documents||[]).map(document=>document.aspect));return (sourceDomain.documents||[]).map(document=>[document.path,{domain:sourceDomain.name,aspect:document.aspect,color:domainColors[sourceDomain.name]||"var(--color-domain-fallback)",aspectColor:aspectColors[document.aspect]}]);})));
  const comparisonInterfaces=[...new Set([...(aspect?.implementedInterfaces || []),...(previousAspect?.implementedInterfaces || [])])];
  const currentVersionLabel=payload?.projectVersionLabel || "当前版本";
  const previousVersionLabel=activeHistoryProject?.tag || "历史版本";
  const compareFocusKey=`${view.activeName}:${view.sectionId}:${view.designTab}`;
  const urlInterfaceSig=comparisonInterfaces.find(sig=>focusToken("i",JSON.stringify([workspace.selected,view.activeName,view.sectionId,view.designTab,sig]))===compareInterfaceId) || "";
  const compareInterfaceSig=activeHistoryProject&&(compareInterfaceSelection?.focusKey===compareFocusKey?compareInterfaceSelection.signature:urlInterfaceSig);
  const selectedInterfaceSig=compareInterfaceSig || iface?.sig || (activeHistoryProject?comparisonInterfaces[0] || "":"");
  const selectedInterface=aspect?.implementedInterfaces.includes(selectedInterfaceSig)?domain?.interfaces.find(item=>item.sig===selectedInterfaceSig):undefined;
  const previousInterface=previousAspect?.implementedInterfaces.includes(selectedInterfaceSig)?previousDomain?.interfaces.find(item=>item.sig===selectedInterfaceSig):undefined;
  const currentSourceFiles=aspect?.resolvedImplementationFiles || [];
  const previousSourceFiles=previousAspect?.resolvedImplementationFiles || [];
  const hasReaderSourceFiles=currentSourceFiles.length>0||previousSourceFiles.length>0;
  const hasReaderInterface=!!selectedInterface||!!previousInterface;
  const selectedSourcePath=currentSourceFiles.find(sourcePath=>focusToken("s",sourcePath)===selectedSourceId)||previousSourceFiles.find(sourcePath=>focusToken("s",sourcePath)===selectedSourceId)||"",readerFocusLabel=interfaceReadingTab==="pseudocode"?(selectedInterface?.sig||previousInterface?.sig||selectedInterfaceSig):(selectedSourceOwner?.kind==="feature"?selectedSourceOwner.featureSummary:selectedSourceOwner?.kind==="interface"?selectedSourceOwner.signature:selectedSourcePath||selectedInterface?.sig||previousInterface?.sig||"");
  const sourceOwnershipRecord=selectedSourcePath?(payload?.sourceOwnership[selectedSourcePath]??activeHistoryProject?.sourceOwnership[selectedSourcePath]):undefined;
  const selectedSourceClaims=Array.isArray(sourceOwnershipRecord)?[]:sourceOwnershipRecord?.claims||[];
  const selectSourceFile=(sourcePath:string|null,line?:number|null,owner:SourceOwner|null=null)=>{setSelectedSourceOwner(owner);const id=sourcePath?focusToken("s",sourcePath):"";
    setSelectedSourceId(id);
    const selectedLine=Number.isSafeInteger(line)&&Number(line)>0?Number(line):null;
    setSelectedSourceLine(selectedLine);
    setInterfaceReadingTab("source");
    const url=new URL(window.location.href);
    if(id)url.searchParams.set("source",id);else url.searchParams.delete("source");
    if(id&&selectedLine)url.searchParams.set("sourceLine",String(selectedLine));else url.searchParams.delete("sourceLine");
    window.history.replaceState(null,"",url.pathname+url.search);
  };
  const sourceFilesForOwner=(owner:SourceOwner)=>payload?Object.entries(payload.sourceOwnership).flatMap(([path,record])=>{
    if(Array.isArray(record))return [];
    const ranges=record.claims.filter(claim=>"owner" in claim&&JSON.stringify(claim.owner)===JSON.stringify(owner)).flatMap(claim=>claim.ranges);
    return ranges.length?[{path,line:Math.min(...ranges.map(([start])=>start)),aspect:owner.aspect}]:[];
  }):[];
  const sourceOwnerFiles=selectedSourceOwner?sourceFilesForOwner(selectedSourceOwner):[];
  const selectedSourceFileIndex=sourceOwnerFiles.findIndex(file=>file.path===selectedSourcePath);
  const selectSourceOwner=(owner:SourceOwner,fallback?:{path:string;line:number}|null)=>{
    const files=sourceFilesForOwner(owner);
    const firstFile=files[0];
    if(firstFile)selectSourceFile(firstFile.path,firstFile.line,owner);
    else if(fallback)selectSourceFile(fallback.path,fallback.line,owner);
    else {setSelectedSourceOwner(owner);setInterfaceReadingTab("source");}
  };
  const selectSourceOwnerFile=(index:number)=>{
    const file=sourceOwnerFiles[index];
    if(file)selectSourceFile(file.path,file.line,selectedSourceOwner);
  };
  const interfaceContentChanged=!!selectedInterface && !!previousInterface && (selectedInterface.markdown.trim()!==previousInterface.markdown.trim()||interfaceImplementationKey(selectedInterface)!==interfaceImplementationKey(previousInterface));
  const demoSourceDiffState:SourceDiffState|undefined=demoComparison?{files:demoComparison.files.map(file=>({...file})),aspectStatus:demoComparison.files.length?"modified":"unchanged",addedLines:demoComparison.addedLines,removedLines:demoComparison.removedLines,error:"",loading:false}:undefined;
  const activeAspectPath=activeEnv&&activeDomain&&activeAspect?`${activeEnv.name}.${activeDomain.name}.${activeAspect.aspect}`:"";
  const mainSourceDiffState=useSourceDiffState({project:workspace.selected,tag:activeHistoryProject?.tag||"",aspect:activeAspectPath,enabled:!!activeHistoryProject&&!!activeAspectPath});
  const comparisonSourceDiffState=activeHistoryProject?mainSourceDiffState:workspace.workbenchView==="demo"&&demoComparison?demoSourceDiffState:undefined;
  const documentErrors=payload?.errors || [];
  const demoEnvironmentNames=(payload?.environments||[]).filter(environment=>environment.scope==="demo").map(environment=>environment.name);
  const documentWarnings=(payload?.warnings||[]).filter(warning=>!warning.includes(".Demo/")&&!demoEnvironmentNames.some(name=>warning.startsWith(`${name}:`)||warning.includes(`${name}/`)));
  const floatingPreviewCounts=floatingPreviews.reduce<Record<string,number>>((counts,preview)=>{counts[preview.environmentName]=(counts[preview.environmentName]||0)+1;return counts;},{});
  const openFloatingPreview=(target:FloatingPreviewTarget)=>setFloatingPreviews(current=>[...current,{...target,id:nextPreviewId.current++,minimized:false}]);
  const closeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.filter(preview=>preview.id!==id));
  const minimizeFloatingPreview=(id:number)=>setFloatingPreviews(current=>current.map(preview=>preview.id===id?{...preview,minimized:true}:preview));
  const activateFloatingPreview=(id:number)=>setFloatingPreviews(current=>{const selected=current.find(preview=>preview.id===id);return selected?[...current.filter(preview=>preview.id!==id),{...selected,minimized:false}]:current;});
  const minimizedPreviewItems=floatingPreviews.filter(preview=>preview.minimized);
  const minimizedPreviewCounts=new Map<string,number>();
  for(const preview of minimizedPreviewItems)minimizedPreviewCounts.set(preview.environmentName,(minimizedPreviewCounts.get(preview.environmentName)||0)+1);
  const minimizedPreviewIndexes=new Map<string,number>();
  const minimizedPreviews=minimizedPreviewItems.map(preview=>{
    const index=(minimizedPreviewIndexes.get(preview.environmentName)||0)+1;
    minimizedPreviewIndexes.set(preview.environmentName,index);
    const count=minimizedPreviewCounts.get(preview.environmentName)||0;
    return {id:preview.id,environmentName:preview.environmentName,label:`${preview.environmentName}${count>1?` · ${index}`:""}`};
  });
  const environmentContent=scopedEnvironments.length===0&&historicalEnvironments.length===0
    ? <main className="workbench-panel docs-workspace"><p className="workbench-empty">当前没有 scope={workspace.workbenchView} 的 Environment 文档{workspace.workbenchView==="demo" ? "（Demo 模式）" : ""}</p></main>
    : <main className="workbench-panel docs-workspace"><EnvironmentPanel environments={scopedEnvironments} previousEnvironments={historicalEnvironments} comparisonActive={!!activeHistoryProject} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} view={view} onDocsFocus={onDocsFocus} floatingPreviewCounts={floatingPreviewCounts} onOpenFloatingPreview={openFloatingPreview}/></main>;
  const currentProjectSummaryPresent=!!payload?.projectDoc.headText;
  const previousProjectSummaryPresent=!!activeHistoryProject?.projectDoc.headText;
  const currentProjectSummary=payload?.projectDoc.markdown ?? "";
  const previousProjectSummary=activeHistoryProject?.projectDoc.markdown ?? "";
  const projectSummaryChanged=currentProjectSummary!==previousProjectSummary;
  const showProjectSummary=workspace.workbenchView==="main"&&(currentProjectSummaryPresent||!!activeHistoryProject&&previousProjectSummaryPresent);
  const showDemoSummary=workspace.workbenchView==="demo"&&!!payload?.demoDoc.headText;
  if(!workspace.viewReady){return <div ref={rootRef} className="workbench-root"><p className="workbench-empty">初始化中…</p></div>;}
  return <div ref={rootRef} className={`workbench-root${workspace.workbenchView==="demo" ? " workbench-demo-theme" : ""}`}>
    <WorkspaceSplit id="workspace" className="workbench-split" containerRef={mainSplitRef} style={{"--domain-accent":domainAccent} as CSSProperties} overlay={<DomainAspectFrame containerRef={mainSplitRef} scopeKey={`${payload?.name}:${workspace.workbenchView}:${view.activeName}:${view.sectionId}`}/> }>
        <section className="workbench-card workbench-left" aria-label="Environment 和 Domain 内容">
          <header className="workbench-toolbar" aria-label="Environment 项目工具栏">
            <ProjectDockBar projects={initialProjects} selected={workspace.selected} loading={workspace.loading} listError={initialListError} onSelect={name=>{resetComparisonState();setFeatureFocusInUrl([]);setSelectedSourceId("");setSelectedSourceLine(null);const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);void workspace.requestProjectSnapshot(name);}}/>
            {workspace.selected ? <button type="button" className="workbench-refresh" onClick={()=>{resetComparisonState();setFeatureFocusInUrl([]);void workspace.requestProjectSnapshot(workspace.selected);}}>刷新</button> : null}
            <div className="workbench-view-toggle" role="group" aria-label="切换显示模式">
              <button type="button" className={`workbench-view-btn${workspace.workbenchView==="main" ? " is-active" : ""}`} aria-pressed={workspace.workbenchView==="main"} onClick={()=>{setShowVersionComparison(false);setHistoryProject(null);setDemoComparison(null);setFeatureFocusInUrl([]);setComparisonFocus(null);setCompareInterfaceSelection(null);setCompareInterfaceId("");setSelectedSourceId("");setSelectedSourceOwner(null);setSelectedSourceLine(null);const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);workspace.setWorkbenchView("main");}}>Main</button>
              <button type="button" className={`workbench-view-btn${workspace.workbenchView==="demo" ? " is-active" : ""}`} aria-pressed={workspace.workbenchView==="demo"} onClick={()=>{setShowVersionComparison(false);setHistoryProject(null);setDemoComparison(null);setFeatureFocusInUrl([]);setComparisonFocus(null);setCompareInterfaceSelection(null);setCompareInterfaceId("");setSelectedSourceId("");setSelectedSourceOwner(null);setSelectedSourceLine(null);const url=new URL(window.location.href);url.searchParams.delete("iface");url.searchParams.delete("source");url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);if(workspace.workbenchView==="demo"){workspace.setWorkbenchView("main");}else{workspace.setWorkbenchView("demo");}}}>Demo</button>
            </div>
            {documentErrors.length ? <details className="workbench-diagnostics"><summary><span>{documentErrors.length} 个错误</span></summary><ul>{documentErrors.map((error,index)=><li className="workbench-diagnostic-error" key={`error:${index}`}>错误：{error}</li>)}</ul></details> : null}
            {workspace.selected && showVersionComparison ? <VersionComparison key={`${workspace.selected}:${workspace.workbenchView}`} projectId={workspace.selected} source={workspace.workbenchView==="demo"?"demo":"project"} currentVersionLabel={currentVersionLabel} initialTag={workspace.workbenchView==="demo"?demoComparisonTag:comparisonTag} onSelectedTagChange={workspace.workbenchView==="demo"?setDemoComparisonTagInUrl:setComparisonTagInUrl} onClose={resetComparisonState} onHistoryProjectChange={handleHistoryProjectChange} onDemoComparisonChange={handleDemoComparisonChange}/> : workspace.workbenchView==="main" ? payload?.projectVersionLabel ? <button type="button" className="workbench-version-badge" onClick={()=>{setHistoryProject(null);setComparisonFocus(null);setCompareInterfaceSelection(null);setShowVersionComparison(true);}}>{payload.projectVersionLabel}</button> : null : workspace.selected ? <button type="button" className="workbench-version-badge workbench-demo-version-button" onClick={()=>{setHistoryProject(null);setDemoComparison(null);setShowVersionComparison(true);}}>Demo 版本</button> : null}
          </header>
          {workspace.error ? <p role="alert" className="workbench-error">{workspace.error}</p> : null}
          {showProjectSummary||showDemoSummary ? <WorkspaceSplit id="environmentColumn" className="workbench-left-content">
            {showProjectSummary ? <section className="workbench-project-summary" aria-label="项目详情"><div className="workbench-project-summary__heading"><h2>项目详情</h2>{payload?.versionHistory ? <VersionHistoryControl history={payload.versionHistory} projectName={payload.name}/> : null}</div>{activeHistoryProject&&projectSummaryChanged?<VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={currentProjectSummaryPresent?currentProjectSummary:null} previousText={previousProjectSummaryPresent?previousProjectSummary:null} currentPresent={currentProjectSummaryPresent} previousPresent={previousProjectSummaryPresent} entityName="项目详情" showHeader={false}/>:currentProjectSummaryPresent?<MarkdownView markdown={currentProjectSummary}/>:activeHistoryProject&&previousProjectSummaryPresent?<VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={null} previousText={previousProjectSummary} currentPresent={false} previousPresent entityName="项目详情" showHeader={false}/>:null}</section> : <section className="workbench-project-summary" aria-label="Demo 详情"><h2>Demo 详情</h2><MarkdownView markdown={payload!.demoDoc.markdown}/></section>}
            {environmentContent}
          </WorkspaceSplit> : <div className="workbench-left-content">{environmentContent}</div>}
        </section>
        <section className="workbench-card workbench-middle" aria-label="Aspect 内容"><main className="workbench-panel docs-workspace"><AspectPanel environments={scopedEnvironments} previousEnvironments={historicalEnvironments} comparisonActive={!!activeHistoryProject} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} view={view} onDocsFocus={onDocsFocus} openFeatures={openFeatures} onOpenFeaturesChange={setFeatureFocusInUrl} currentOwnership={payload?.sourceOwnership} previousOwnership={activeHistoryProject?.sourceOwnership} sourceDiffFiles={comparisonSourceDiffState?.files} onSelectFeature={(aspectPath,groupTitle,summary)=>selectSourceOwner({kind:"feature",aspect:aspectPath,groupTitle,featureSummary:summary})}/></main></section>
        <section className="workbench-card workbench-interface" aria-label="接口">
          {activeAspect && activeEnv && activeDomain ? <>
            <WorkspaceSplit id="interfacePanel" className="workbench-interface-layout">
            <WorkspaceSplit id="interfaceSource" className="workbench-interface-navigation">
              <nav className="workbench-interface-list" aria-label="接口列表"><span className="domain-design-pane-label">接口</span>
                <ul className="domain-design-interface-list__items">{comparisonInterfaces.map(sig=>{
                  const current=aspect?.implementedInterfaces.includes(sig) || false;
                  const currentInterface=current?domain?.interfaces.find(item=>item.sig===sig):undefined;
                  const previous=previousAspect?.implementedInterfaces.includes(sig) || false;
                  const priorInterface=previous?previousDomain?.interfaces.find(item=>item.sig===sig):undefined;
                  const status=!previous?"added":!current?"removed":currentInterface?.markdown.trim()!==priorInterface?.markdown.trim()||interfaceImplementationKey(currentInterface)!==interfaceImplementationKey(priorInterface)?"modified":undefined;
                  const cardInterface=currentInterface||priorInterface;
                  if(!cardInterface)return null;
                  return <li key={sig}><button type="button" data-env={activeEnv.name} data-domain={activeDomain.name} data-interface={sig} className={`design-method-list-item${sig===selectedInterfaceSig?" is-active":""}`} aria-current={sig===selectedInterfaceSig?"true":undefined} onClick={()=>{setCompareInterfaceSelection({focusKey:compareFocusKey,signature:sig});const id=focusToken("i",JSON.stringify([workspace.selected,view.activeName,view.sectionId,view.designTab,sig]));setCompareInterfaceId(activeHistoryProject?id:"");const url=new URL(window.location.href);if(activeHistoryProject)url.searchParams.set("iface",id);else url.searchParams.delete("iface");window.history.replaceState(null,"",url.pathname+url.search);const implementation=currentInterface?.implementation??priorInterface?.implementation??null;if(current){selectSourceOwner({kind:"interface",aspect:activeAspectPath,signature:sig},implementation);}else if(implementation)selectSourceFile(implementation.path,implementation.line,{kind:"interface",aspect:activeAspectPath,signature:sig});else{setSelectedSourceOwner({kind:"interface",aspect:activeAspectPath,signature:sig});setInterfaceReadingTab("pseudocode");setSelectedSourceLine(null);url.searchParams.delete("sourceLine");window.history.replaceState(null,"",url.pathname+url.search);}if(current)onDocsFocus({envName:activeEnv.name,domain:activeDomain.name,internalFile:`__document__:${activeAspect.path}`,interface:sig});}}><InterfaceContractCard iface={cardInterface} status={activeHistoryProject?status:undefined}/></button></li>;
                })}</ul>
              </nav>
              <aside className="workbench-interface-source" aria-label="源码">
                <span className="domain-design-pane-label">源码</span>
                {comparisonSourceDiffState && activeAspect ? <SourceDiff
                  key={`${workspace.selected}:${activeHistoryProject?.tag||demoComparison?.tag}:${activeAspectPath}`}
                  state={comparisonSourceDiffState}
                  view="tree"
                  currentSourceFiles={currentSourceFiles}
                  currentFileStats={aspect?.resolvedImplementationFileStats||[]}
                  previousSourceFiles={previousSourceFiles}
                  previousFileStats={previousAspect?.resolvedImplementationFileStats||[]}
                  sourceClaims={selectedSourceClaims}
                  aspectDisplay={sourceAspectDisplay}
                  emptyMessage="此版本与当前工作区没有源码差异"
                  selectedFileId={selectedSourceId}
                  onFileSelect={sourcePath=>{
                    selectSourceFile(sourcePath);
                  }}
                /> : aspect ? <SourceTree node={buildSourceTree(currentSourceFiles,new Map((aspect.resolvedImplementationFileStats||[]).map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...(aspect.resolvedImplementationFileStats||[]).map(item=>item.lineCount))} selectedPath={selectedSourcePath} onFileSelect={selectSourceFile}/> : previousAspect ? <SourceTree node={buildSourceTree(previousSourceFiles,new Map((previousAspect.resolvedImplementationFileStats||[]).map(item=>[item.path,item.lineCount])))} maxLines={Math.max(0,...(previousAspect.resolvedImplementationFileStats||[]).map(item=>item.lineCount))}/> : null}
              </aside>
            </WorkspaceSplit>
            {selectedInterface || previousInterface || selectedSourceId ? <section className="workbench-interface-reading">
              <div className="workbench-reading-tabs" role="tablist" aria-label="阅读内容类型">
                {hasReaderInterface?<button type="button" role="tab" id="workbench-reading-tab-pseudocode" aria-controls="workbench-reading-panel" aria-selected={interfaceReadingTab==="pseudocode"} className={`workbench-reading-tab${interfaceReadingTab==="pseudocode"?" is-active":""}`} onClick={()=>setInterfaceReadingTab("pseudocode")}><span aria-hidden="true">¶</span>伪代码</button>:null}
                {hasReaderSourceFiles?<button type="button" role="tab" id="workbench-reading-tab-source" aria-controls="workbench-reading-panel" aria-selected={interfaceReadingTab==="source"} className={`workbench-reading-tab${interfaceReadingTab==="source"?" is-active":""}`} onClick={()=>setInterfaceReadingTab("source")}><span aria-hidden="true">&lt;/&gt;</span>源码</button>:null}{readerFocusLabel?<span className="workbench-reading-focus" title={`当前阅读焦点：${readerFocusLabel}`}><span>关于</span><span className="workbench-reading-focus__label">{readerFocusLabel}</span></span>:null}
              </div>
              <div className="workbench-reading-panel" id="workbench-reading-panel" role="tabpanel" aria-labelledby={interfaceReadingTab==="pseudocode"&&hasReaderInterface?"workbench-reading-tab-pseudocode":"workbench-reading-tab-source"}>
                {interfaceReadingTab==="pseudocode"
                  ? !hasReaderInterface?<p className="workbench-empty">选择接口查看内容</p>:activeHistoryProject
                    ? interfaceContentChanged&&selectedInterface&&previousInterface
                      ? <VersionedTextDetail currentLabel={currentVersionLabel} previousLabel={previousVersionLabel} currentText={interfaceVersionText(selectedInterface)} previousText={interfaceVersionText(previousInterface)} currentPresent previousPresent entityName="接口"/>
                      : selectedInterface?<InterfaceExplanation iface={selectedInterface}/>:previousInterface?<InterfaceExplanation iface={previousInterface}/>:null
                    : selectedInterface?<InterfaceExplanation iface={selectedInterface}/>:null
                  : comparisonSourceDiffState
                    ? <SourceDiff state={comparisonSourceDiffState} view="selected" currentSourceFiles={currentSourceFiles} currentFileStats={aspect?.resolvedImplementationFileStats||[]} previousSourceFiles={previousSourceFiles} previousFileStats={previousAspect?.resolvedImplementationFileStats||[]} sourceClaims={selectedSourceClaims} aspectDisplay={sourceAspectDisplay} selectedFileId={selectedSourceId} sourceProject={workspace.selected} aspectPath={activeAspectPath} readCurrentSource targetSourceLine={selectedSourceLine} selectedOwner={selectedSourceOwner} ownerFiles={sourceOwnerFiles} activeOwnerFileIndex={selectedSourceFileIndex} onOwnerFileChange={selectSourceOwnerFile}/>
                    : <SourceDiff state={EMPTY_SOURCE_READER_STATE} view="selected" currentSourceFiles={currentSourceFiles} currentFileStats={aspect?.resolvedImplementationFileStats||[]} sourceClaims={selectedSourceClaims} aspectDisplay={sourceAspectDisplay} selectedFileId={selectedSourceId} sourceProject={workspace.selected} aspectPath={activeAspectPath} readCurrentSource targetSourceLine={selectedSourceLine} selectedOwner={selectedSourceOwner} ownerFiles={sourceOwnerFiles} activeOwnerFileIndex={selectedSourceFileIndex} onOwnerFileChange={selectSourceOwnerFile}/>
                }
              </div>
            </section> : <p className="workbench-empty">{hasReaderSourceFiles?"选择接口或源码查看内容":"选择接口查看内容"}</p>}
            </WorkspaceSplit>
          </> : <p className="workbench-empty">选择 Aspect 查看内容</p>}
        </section>
    </WorkspaceSplit>
    <FloatingPagePreview windows={floatingPreviews} onClose={closeFloatingPreview} onMinimize={minimizeFloatingPreview} onActivate={activateFloatingPreview}/>
    <WarningFloat warnings={workspace.workbenchView === "main" ? documentWarnings : []} minimizedPreviews={minimizedPreviews} onRestore={activateFloatingPreview}/>
  </div>;
}
