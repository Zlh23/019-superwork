"use client";

import type { DesignReading, ProjectSnapshotDTO, SourceClaim } from "@/shared/bridge/appBridge";
import { MarkdownView } from "./MarkdownView";
import type {FeatureFocus} from "@/Context/featureFocus";
import {ChangeBadge,describeFeatureChanges} from "./ChangeBadge";
import {featureContentChanged} from "@/Layout/versionComparison";
import {interfaceMethodName} from "@/Documents/interfaceMethodName";

type Feature={id:string;summary:string;descriptionMarkdown:string;isFuture?:boolean;title?:string};
type FeatureGroup={title:string;features:Feature[]};
type OwnerRangeMap = ProjectSnapshotDTO["sourceOwnership"];
export type FeatureLineStat = { lineCount:number; addedLines:number; removedLines:number };
export type FeatureLineStats = {current:Map<string,FeatureLineStat>;previous:Map<string,FeatureLineStat>;maxLineCount:number};
type SourceDiffFile = { path:string; patch:string; binary?:boolean };
export const featureOwnerKey=(_groupTitle:string,featureId:string)=>featureId;
function claimMatchesFeature(claim:SourceClaim,aspectPath:string,groupTitle:string,featureId:string) {
  if(!("owner" in claim))return false;
  return claim.owner.featureId===featureId;
}
function ownedLineCount(ownership:OwnerRangeMap|undefined,aspectPath:string,groupTitle:string,featureId:string) {
  let count=0;
  for(const record of Object.values(ownership||{})) {
    if(Array.isArray(record))continue;
    for(const claim of record.claims)if(claimMatchesFeature(claim,aspectPath,groupTitle,featureId))
      count+=claim.ranges.reduce((total,[start,end])=>total+end-start+1,0);
  }
  return count;
}
function lineIsOwned(ownership:OwnerRangeMap|undefined,path:string,line:number,aspectPath:string,groupTitle:string,featureId:string) {
  const record=ownership?.[path];
  if(!record||Array.isArray(record))return false;
  return record.claims.some(claim=>claimMatchesFeature(claim,aspectPath,groupTitle,featureId)&&claim.ranges.some(([start,end])=>line>=start&&line<=end));
}
function featureDiffCounts(files:SourceDiffFile[],currentOwnership:OwnerRangeMap|undefined,previousOwnership:OwnerRangeMap|undefined,aspectPath:string,groupTitle:string,featureId:string) {
  let addedLines=0,removedLines=0;
  for(const file of files) {
    if(file.binary)continue;
    let oldLine=0,newLine=0,inHunk=false;
    for(const line of file.patch.split("\n")) {
      const hunk=line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if(hunk){oldLine=Number(hunk[1]);newLine=Number(hunk[2]);inHunk=true;continue;}
      if(!inHunk||line.startsWith("diff --git ")||line.startsWith("--- ")||line.startsWith("+++ "))continue;
      if(line.startsWith("+")) {if(lineIsOwned(currentOwnership,file.path,newLine,aspectPath,groupTitle,featureId))addedLines+=1;newLine+=1;}
      else if(line.startsWith("-")) {if(lineIsOwned(previousOwnership,file.path,oldLine,aspectPath,groupTitle,featureId))removedLines+=1;oldLine+=1;}
      else if(line.startsWith(" ")) {oldLine+=1;newLine+=1;}
    }
  }
  return {addedLines,removedLines};
}
export function buildFeatureLineStats(reading:DesignReading|undefined,previousReading:DesignReading|undefined,comparisonActive:boolean,aspectPath:string,currentOwnership:OwnerRangeMap|undefined,previousOwnership:OwnerRangeMap|undefined,diffFiles:SourceDiffFile[]):FeatureLineStats {
  const current=new Map<string,FeatureLineStat>(),previous=new Map<string,FeatureLineStat>();
  const ownerByFeatureId=new Map<string,[string,string]>();
  for(const group of reading?.featureGroups||[])for(const feature of group.features){current.set(featureOwnerKey(group.title,feature.id),{lineCount:ownedLineCount(currentOwnership,aspectPath,group.title,feature.id),addedLines:0,removedLines:0});ownerByFeatureId.set(featureOwnerKey(group.title,feature.id),[group.title,feature.id]);}
  for(const group of previousReading?.featureGroups||[])for(const feature of group.features){previous.set(featureOwnerKey(group.title,feature.id),{lineCount:ownedLineCount(previousOwnership,aspectPath,group.title,feature.id),addedLines:0,removedLines:0});ownerByFeatureId.set(featureOwnerKey(group.title,feature.id),[group.title,feature.id]);}
  if(comparisonActive)for(const key of new Set([...current.keys(),...previous.keys()])) {
    const pair=ownerByFeatureId.get(key);
    if(!pair)continue;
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
type FeatureGroupChangeCounts={added:number;removed:number;modified:number};
export function FeatureGroupHeading({title,count,changes,removed=false}:{title:string;count:number;changes?:FeatureGroupChangeCounts;removed?:boolean}) {
  const hasChanges=!!changes&&(changes.added>0||changes.removed>0||changes.modified>0);
  return <div className="design-topic__heading" aria-label={hasChanges?`${title}，${describeFeatureChanges(changes!.added,changes!.removed,changes!.modified)}`:undefined}>
    {removed?<span className="version-change-marker diff-removed" aria-hidden="true">−</span>:null}
    <MarkdownView markdown={title}/>
    <span className="distribution-navigation__changes feature-group__changes" aria-label={`${count} 个 ${title}`} data-feature-count="true">{count}</span>
    {hasChanges?<ChangeBadge added={changes!.added} removed={changes!.removed} modified={changes!.modified} className="distribution-navigation__changes feature-group__changes"/>:null}
  </div>;
}
function FeatureCard({ feature, previous, comparisonActive, lineStat, maxLineCount, selected, onSelect }: { feature?: Feature; previous?: Feature; comparisonActive:boolean; lineStat?:FeatureLineStat; maxLineCount:number; selected?:boolean; onSelect?:(id:string)=>void }) {
  const marker=!comparisonActive?"":feature && previous
    ? (feature.summary===previous.summary && !featureContentChanged(feature,previous)?"":"~")
    : feature ? "+" : previous ? "−" : "";
  const chosen=feature??previous;
  const summary=chosen?.summary || "";
  const methodName=interfaceMethodName(summary);
  const conciseTitle=chosen?.title?.trim() || summary;
  const showMethod=!!chosen?.title?.trim()&&methodName!==conciseTitle;
  const isFuture=chosen?.isFuture===true;
  return (
    <section className={`feature-card${isFuture?" is-future":""}${marker?" has-version-change":""}${marker==="+"?" is-version-added":marker==="−"?" is-version-removed":""}`} data-entity-type="Feature" data-selected={!!selected} data-focused={!!selected}>
      <div className="feature-card__title" role="button" tabIndex={0} aria-pressed={!!selected} onClick={()=>chosen?.id&&onSelect?.(chosen.id)} onKeyDown={event=>{if(event.repeat)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();chosen?.id&&onSelect?.(chosen.id);}}}>
        {marker?<span className={`version-change-marker${marker==="+"?" diff-added":marker==="−"?" diff-removed":marker==="~"?" diff-modified":""}`} aria-hidden="true">{marker}</span>:null}<MarkdownView className={showMethod?"interface-feature__title":undefined} markdown={conciseTitle}/>{showMethod?<span className="interface-feature__method" aria-label="接口名">{methodName}</span>:null}<FeatureSourceStats stat={lineStat} maxLineCount={maxLineCount} comparisonActive={comparisonActive}/>
      </div>
    </section>
  );
}

function FeatureGroupCard({ group, previous, comparisonActive, lineStats, maxLineCount, openFeatures, onOpenFeaturesChange, onSelectFeature }: { group: FeatureGroup; previous?:FeatureGroup; comparisonActive:boolean; lineStats:FeatureLineStats;maxLineCount:number;openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(groupTitle:string,summary:string)=>void }) {
  const removed=comparisonActive&&!group.features.length&&!!previous?.features.length;
  const currentFeatures=new Map(group.features.map(feature=>[feature.id,feature]));
  const previousFeatures=new Map((previous?.features || []).map(feature=>[feature.id,feature]));
  const features=[...new Set([...currentFeatures.keys(),...(comparisonActive?[...previousFeatures.keys()]:[])])].sort();
  const featureChanges=comparisonActive?{
    added:[...currentFeatures.keys()].filter(id=>!previousFeatures.has(id)).length,
    removed:[...previousFeatures.keys()].filter(id=>!currentFeatures.has(id)).length,
    modified:[...currentFeatures.keys()].filter(id=>{const old=previousFeatures.get(id),now=currentFeatures.get(id);return !!old&&!!now&&featureContentChanged(now,old);}).length,
  }:undefined;
  const count=group.features.length;
  return (
    <section className={`design-topic${removed?" is-removed":""}`} data-entity-type="FeatureGroup">
      <FeatureGroupHeading title={group.title} count={count} changes={featureChanges} removed={removed}/>
      <div className="design-topic__body">
        {features.map(featureId => {
          const currentFeature=currentFeatures.get(featureId),previousFeature=previousFeatures.get(featureId);
          const isOpen=openFeatures?.includes(featureId);
          const select=onOpenFeaturesChange&&openFeatures ? ()=>onOpenFeaturesChange([featureId]) : undefined;
          const key=featureOwnerKey(group.title,featureId);
          const lineStat=currentFeature?lineStats.current.get(key):lineStats.previous.get(key);
          return <FeatureCard key={featureId} feature={currentFeature} previous={previousFeature} comparisonActive={comparisonActive} lineStat={lineStat} maxLineCount={maxLineCount} selected={isOpen} onSelect={()=>{select?.();onSelectFeature?.(group.title,featureId);}}/>;
        }) }
      </div>
    </section>
  );
}

export function DesignDescription({ reading, previousReading, comparisonActive=false, aspectPath="", currentOwnership, previousOwnership, sourceDiffFiles=[], lineStats:sharedLineStats, openFeatures, onOpenFeaturesChange, onSelectFeature, excludeGroupTitles=[], includeGroupTitles }: { reading?: DesignReading; previousReading?:DesignReading; comparisonActive?:boolean; aspectPath?:string;currentOwnership?:OwnerRangeMap;previousOwnership?:OwnerRangeMap;sourceDiffFiles?:SourceDiffFile[];lineStats?:FeatureLineStats;openFeatures?:FeatureFocus[]; onOpenFeaturesChange?:(features:FeatureFocus[])=>void; onSelectFeature?:(groupTitle:string,summary:string)=>void;excludeGroupTitles?:string[];includeGroupTitles?:string[] }) {
  const currentGroups=new Map((reading?.featureGroups || []).map(group=>[group.title,group]));
  const previousGroups=new Map((previousReading?.featureGroups || []).map(group=>[group.title,group]));
  const titles=[...new Set([...currentGroups.keys(),...(comparisonActive?[...previousGroups.keys()]:[])])].filter(title=>!excludeGroupTitles.includes(title)&&(!includeGroupTitles||includeGroupTitles.includes(title)));
  const lineStats=sharedLineStats||buildFeatureLineStats(reading,previousReading,comparisonActive,aspectPath,currentOwnership,previousOwnership,sourceDiffFiles);
  return (
    <div className="design-description">
      {titles.map(title => {
        const group=currentGroups.get(title) || {title,features:[]};
        const previous=comparisonActive?previousGroups.get(title):undefined;
        if (!group.features.length && !previous?.features.length) return null;
        return <FeatureGroupCard key={title} group={group} previous={previous} comparisonActive={comparisonActive} lineStats={lineStats} maxLineCount={lineStats.maxLineCount} openFeatures={openFeatures} onOpenFeaturesChange={onOpenFeaturesChange} onSelectFeature={onSelectFeature}/>;
      })}
    </div>
  );
}
