"use client";

import type { DesignReading, LegacyDemoSourceClaim, ProjectSnapshotDTO, SourceClaim } from "@/shared/bridge/appBridge";
import { MarkdownView } from "./MarkdownView";
import {VersionedTextDetail} from "@/Layout/components/VersionedTextDetail";
import {getFeatureId,type FeatureFocus} from "@/Context/featureFocus";
import {ChangeBadge,describeFeatureChanges} from "./ChangeBadge";

type Feature={summary:string;descriptionMarkdown:string;isFuture?:boolean};
type FeatureGroup={title:string;features:Feature[]};
type OwnerRangeMap = ProjectSnapshotDTO["sourceOwnership"];
export type FeatureLineStat = { lineCount:number; addedLines:number; removedLines:number };
export type FeatureLineStats = {current:Map<string,FeatureLineStat>;previous:Map<string,FeatureLineStat>;maxLineCount:number};
type SourceDiffFile = { path:string; patch:string; binary?:boolean };
export const featureOwnerKey=(groupTitle:string,summary:string)=>JSON.stringify([groupTitle,summary]);
function claimMatchesFeature(claim:SourceClaim|LegacyDemoSourceClaim,aspectPath:string,groupTitle:string,summary:string) {
  if(!("owner" in claim))return false;
  const owner=claim.owner;
  if(owner.aspect!==aspectPath)return false;
  if(owner.kind==="feature")return owner.groupTitle===groupTitle&&owner.featureSummary===summary;
  return groupTitle==="Interface"&&owner.kind==="interface"&&owner.signature===summary;
}
function ownedLineCount(ownership:OwnerRangeMap|undefined,aspectPath:string,groupTitle:string,summary:string) {
  let count=0;
  for(const record of Object.values(ownership||{})) {
    if(Array.isArray(record))continue;
    for(const claim of record.claims)if(claimMatchesFeature(claim,aspectPath,groupTitle,summary))
      count+=claim.ranges.reduce((total,[start,end])=>total+end-start+1,0);
  }
  return count;
}
function lineIsOwned(ownership:OwnerRangeMap|undefined,path:string,line:number,aspectPath:string,groupTitle:string,summary:string) {
  const record=ownership?.[path];
  if(!record||Array.isArray(record))return false;
  return record.claims.some(claim=>claimMatchesFeature(claim,aspectPath,groupTitle,summary)&&claim.ranges.some(([start,end])=>line>=start&&line<=end));
}
function featureDiffCounts(files:SourceDiffFile[],currentOwnership:OwnerRangeMap|undefined,previousOwnership:OwnerRangeMap|undefined,aspectPath:string,groupTitle:string,summary:string) {
  let addedLines=0,removedLines=0;
  for(const file of files) {
    if(file.binary)continue;
    let oldLine=0,newLine=0,inHunk=false;
    for(const line of file.patch.split("\n")) {
      const hunk=line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if(hunk){oldLine=Number(hunk[1]);newLine=Number(hunk[2]);inHunk=true;continue;}
      if(!inHunk||line.startsWith("diff --git ")||line.startsWith("--- ")||line.startsWith("+++ "))continue;
      if(line.startsWith("+")) {if(lineIsOwned(currentOwnership,file.path,newLine,aspectPath,groupTitle,summary))addedLines+=1;newLine+=1;}
      else if(line.startsWith("-")) {if(lineIsOwned(previousOwnership,file.path,oldLine,aspectPath,groupTitle,summary))removedLines+=1;oldLine+=1;}
      else if(line.startsWith(" ")) {oldLine+=1;newLine+=1;}
    }
  }
  return {addedLines,removedLines};
}
export function buildFeatureLineStats(reading:DesignReading|undefined,previousReading:DesignReading|undefined,comparisonActive:boolean,aspectPath:string,currentOwnership:OwnerRangeMap|undefined,previousOwnership:OwnerRangeMap|undefined,diffFiles:SourceDiffFile[]):FeatureLineStats {
  const current=new Map<string,FeatureLineStat>(),previous=new Map<string,FeatureLineStat>();
  for(const group of reading?.featureGroups||[])for(const feature of group.features)current.set(featureOwnerKey(group.title,feature.summary),{lineCount:ownedLineCount(currentOwnership,aspectPath,group.title,feature.summary),addedLines:0,removedLines:0});
  for(const group of previousReading?.featureGroups||[])for(const feature of group.features)previous.set(featureOwnerKey(group.title,feature.summary),{lineCount:ownedLineCount(previousOwnership,aspectPath,group.title,feature.summary),addedLines:0,removedLines:0});
  if(comparisonActive)for(const key of new Set([...current.keys(),...previous.keys()])) {
    const pair=JSON.parse(key) as [string,string];
    const changes=featureDiffCounts(diffFiles,currentOwnership,previousOwnership,aspectPath,pair[0],pair[1]);
    if(current.has(key)){current.get(key)!.addedLines=changes.addedLines;current.get(key)!.removedLines=changes.removedLines;}
    if(previous.has(key))previous.get(key)!.removedLines=changes.removedLines;
  }
  const visibleKeys=new Set([...current.keys(),...previous.keys()]);
  const visibleCounts=[...visibleKeys].map(key=>Math.max(current.get(key)?.lineCount||0,previous.get(key)?.lineCount||0));
  return {current,previous,maxLineCount:Math.max(0,...visibleCounts)};
}
export function FeatureSourceStats({stat,maxLineCount,comparisonActive}:{stat?:FeatureLineStat;maxLineCount:number;comparisonActive:boolean}) {
  if(!stat||stat.lineCount===0&&stat.addedLines===0&&stat.removedLines===0)return null;
  return <span className="feature-card__source-stats" aria-label={stat.lineCount+" 行源码"+(comparisonActive?", 新增 "+stat.addedLines+" 行，删除 "+stat.removedLines+" 行":"")}>
    <span className="feature-card__source-count">{stat.lineCount} 行</span>
    {comparisonActive&&stat.addedLines>0?<span className="feature-card__source-change diff-added">+{stat.addedLines}</span>:null}
    {comparisonActive&&stat.removedLines>0?<span className="feature-card__source-change diff-removed">−{stat.removedLines}</span>:null}
    <span className="feature-card__source-bar" aria-hidden="true"><span style={{height:(maxLineCount?Math.max(0,Math.min(100,stat.lineCount/maxLineCount*100)):0)+"%"}}/></span>
  </span>;
}
function FeatureCard({ feature, previous, comparisonActive, currentVersionLabel, previousVersionLabel, lineStat, maxLineCount, selected, onSelect }: { feature?: Feature; previous?: Feature; comparisonActive:boolean; currentVersionLabel?:string; previousVersionLabel?:string; lineStat?:FeatureLineStat; maxLineCount:number; selected?:boolean; onSelect?:(summary:string)=>void }) {
  const futureStatusChanged=!!feature&&!!previous&&(feature.isFuture??false)!==(previous.isFuture??false);
  const descriptionChanged=!!feature&&!!previous&&feature.descriptionMarkdown.trim()!==previous.descriptionMarkdown.trim();
  const marker=!comparisonActive?"":feature && previous
    ? (feature.summary===previous.summary && !descriptionChanged && !futureStatusChanged?"":"~")
    : feature ? "+" : previous ? "−" : "";
  const summary=feature?.summary || previous?.summary || "";
  const details=marker==="~"
    ? <>
        {futureStatusChanged?<VersionedTextDetail currentLabel={currentVersionLabel || "当前版本"} previousLabel={previousVersionLabel || "历史版本"} currentText={feature!.isFuture===true?"未来占位":"当前 Feature"} previousText={previous!.isFuture===true?"未来占位":"当前 Feature"} currentPresent previousPresent entityName="Feature" contentLabel="状态" showHeader={false}/>:null}
        {descriptionChanged?<VersionedTextDetail currentLabel={currentVersionLabel || "当前版本"} previousLabel={previousVersionLabel || "历史版本"} currentText={feature!.descriptionMarkdown} previousText={previous!.descriptionMarkdown} currentPresent previousPresent entityName="Feature" showHeader={false}/>:null}
      </>
    : feature
      ? <MarkdownView markdown={feature.descriptionMarkdown}/>
      : previous
        ? <MarkdownView markdown={previous.descriptionMarkdown}/>
        : null;
  const isFuture=(feature??previous)?.isFuture===true;
  return (
    <section className={`feature-card${isFuture?" is-future":""}${marker?" has-version-change":""}${marker==="+"?" is-version-added":marker==="−"?" is-version-removed":""}`} data-entity-type="Feature" data-selected={!!selected} data-focused={!!selected}>
      <div className="feature-card__title" role="button" tabIndex={0} aria-pressed={!!selected} aria-expanded={!!selected} onClick={()=>onSelect?.(summary)} onKeyDown={event=>{if(event.repeat)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();onSelect?.(summary);}}}>
        {marker?<span className={`version-change-marker${marker==="+"?" diff-added":marker==="−"?" diff-removed":marker==="~"?" diff-modified":""}`} aria-hidden="true">{marker}</span>:null}<MarkdownView markdown={summary} /><FeatureSourceStats stat={lineStat} maxLineCount={maxLineCount} comparisonActive={comparisonActive}/>
      </div>
      {selected?<div className="feature-card__body">{details}</div>:null}
    </section>
  );
}

function FeatureGroupCard({ group, previous, comparisonActive, currentVersionLabel, previousVersionLabel, lineStats, maxLineCount, openFeatures, onOpenFeaturesChange, onSelectFeature }: { group: FeatureGroup; previous?:FeatureGroup; comparisonActive:boolean; currentVersionLabel?:string; previousVersionLabel?:string; lineStats:FeatureLineStats;maxLineCount:number;openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(groupTitle:string,summary:string)=>void }) {
  const removed=comparisonActive&&!group.features.length&&!!previous?.features.length;
  const currentFeatures=new Map(group.features.map(feature=>[feature.summary,feature]));
  const previousFeatures=new Map((previous?.features || []).map(feature=>[feature.summary,feature]));
  const features=[...new Set([...currentFeatures.keys(),...(comparisonActive?[...previousFeatures.keys()]:[])])].sort();
  const featureChanges=comparisonActive?{
    added:[...currentFeatures.keys()].filter(summary=>!previousFeatures.has(summary)).length,
    removed:[...previousFeatures.keys()].filter(summary=>!currentFeatures.has(summary)).length,
  }:undefined;
  const hasFeatureChanges=!!featureChanges&&(featureChanges.added>0||featureChanges.removed>0);
  return (
    <section className={`design-topic${removed?" is-removed":""}`} data-entity-type="FeatureGroup">
      <div className="design-topic__heading" aria-label={hasFeatureChanges?`${group.title}，${describeFeatureChanges(featureChanges!.added,featureChanges!.removed)}`:undefined}>
        {removed?<span className="version-change-marker diff-removed" aria-hidden="true">−</span>:null}
        <MarkdownView markdown={group.title} />
        {hasFeatureChanges?<ChangeBadge added={featureChanges!.added} removed={featureChanges!.removed} className="distribution-navigation__changes feature-group__changes"/>:null}
      </div>
      <div className="design-topic__body">
        {features.map(summary => {
          const currentFeature=currentFeatures.get(summary),previousFeature=previousFeatures.get(summary);
          const featureId=getFeatureId(summary);
          const isOpen=openFeatures?.includes(featureId);
          const select=onOpenFeaturesChange&&openFeatures ? ()=>onOpenFeaturesChange(isOpen?[]:[featureId]) : undefined;
          const key=featureOwnerKey(group.title,summary);
          const lineStat=currentFeature?lineStats.current.get(key):lineStats.previous.get(key);
          return <FeatureCard key={summary} feature={currentFeature} previous={previousFeature} comparisonActive={comparisonActive} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} lineStat={lineStat} maxLineCount={maxLineCount} selected={isOpen} onSelect={value=>{select?.();onSelectFeature?.(group.title,value);}}/>;
        }) }
      </div>
    </section>
  );
}

export function DesignDescription({ reading, previousReading, comparisonActive=false, currentVersionLabel, previousVersionLabel, aspectPath="", currentOwnership, previousOwnership, sourceDiffFiles=[], lineStats:sharedLineStats, openFeatures, onOpenFeaturesChange, onSelectFeature, excludeGroupTitles=[] }: { reading?: DesignReading; previousReading?:DesignReading; comparisonActive?:boolean; currentVersionLabel?:string; previousVersionLabel?:string; aspectPath?:string;currentOwnership?:OwnerRangeMap;previousOwnership?:OwnerRangeMap;sourceDiffFiles?:SourceDiffFile[];lineStats?:FeatureLineStats;openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(groupTitle:string,summary:string)=>void;excludeGroupTitles?:string[] }) {
  const currentGroups=new Map((reading?.featureGroups || []).map(group=>[group.title,group]));
  const previousGroups=new Map((previousReading?.featureGroups || []).map(group=>[group.title,group]));
  const titles=[...new Set([...currentGroups.keys(),...(comparisonActive?[...previousGroups.keys()]:[])])].filter(title=>!excludeGroupTitles.includes(title));
  const lineStats=sharedLineStats||buildFeatureLineStats(reading,previousReading,comparisonActive,aspectPath,currentOwnership,previousOwnership,sourceDiffFiles);
  return (
    <div className="design-description">
      {titles.map(title => {
        const group=currentGroups.get(title) || {title,features:[]};
        const previous=comparisonActive?previousGroups.get(title):undefined;
        if (!group.features.length && !previous?.features.length) return null;
        return <FeatureGroupCard key={title} group={group} previous={previous} comparisonActive={comparisonActive} currentVersionLabel={currentVersionLabel} previousVersionLabel={previousVersionLabel} lineStats={lineStats} maxLineCount={lineStats.maxLineCount} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={onSelectFeature}/>;
      })}
    </div>
  );
}
