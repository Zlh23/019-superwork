"use client";

import {getFeatureId,type FeatureFocus} from "@/Context/featureFocus";
import type {Feature,DesignReading} from "@/shared/bridge/appBridge";
import {MarkdownView} from "./MarkdownView";
import {interfaceMethodName} from "@/Documents/interfaceMethodName";
import {buildFeatureLineStats,featureOwnerKey,FeatureSourceStats,type FeatureLineStats} from "./DesignDescription";
import type {ProjectSnapshotDTO} from "@/shared/bridge/appBridge";

const INTERFACE_GROUP="Interface";
type Group=DesignReading["featureGroups"][number];
type Status="added"|"removed"|"modified"|undefined;
type DetailSection="input"|"output"|"description";
type InterfaceSections=Record<DetailSection,string>;
const SECTION_HEADINGS:Record<DetailSection,RegExp>={
  input:/^(?:input(?:\s+parameters?)?|inputs?|输入(?:参数)?)$/i,
  output:/^(?:output(?:\s+parameters?)?|outputs?|return(?:\s+value)?|返回(?:值|参数)?|输出)$/i,
  description:/^(?:description|简介|描述|说明)$/i,
};
function parseInterfaceSections(markdown:string,signature:string):InterfaceSections {
  const result:Record<DetailSection,string[]>={input:[],output:[],description:[]};
  let active:DetailSection="description";
  let skippedTitle=false;
  for(const line of markdown.split(/\r?\n/)) {
    const headingMatch=line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    const heading=headingMatch?.[2]?.trim();
    if(heading) {
      if(!skippedTitle&&(headingMatch?.[1].length===1||heading.replace(/`/g,"").trim()===signature.trim())){skippedTitle=true;continue;}
      const normalized=heading.replace(/[:：]$/,"" ).trim();
      const matched=(Object.keys(SECTION_HEADINGS) as DetailSection[]).find(key=>SECTION_HEADINGS[key].test(normalized));
      if(matched){active=matched;continue;}
      if(/^(?:interface|接口)$/i.test(normalized))continue;
    }
    const inline=line.match(/^\s*(?:[-*+]\s*)?(?:\*\*)?(input(?:\s+parameters?)?|inputs?|输入(?:参数)?|output(?:\s+parameters?)?|outputs?|return(?:\s+value)?|返回(?:值|参数)?|输出|description|简介|描述|说明)(?:\*\*)?\s*[:：]\s*(.*)$/i);
    if(inline) {
      const label=inline[1].replace(/\*\*/g,"").trim();
      active=/^(?:input|inputs|输入)/i.test(label)?"input":/^(?:output|outputs|return|返回|输出)/i.test(label)?"output":"description";
      if(inline[2])result[active].push(inline[2]);
      continue;
    }
    result[active].push(line);
  }
  const compact=(value:string[])=>value.join("\n").trim().replace(/^\s*\n+|\n+\s*$/g,"");
  return {input:compact(result.input),output:compact(result.output),description:compact(result.description)};
}
function groupFor(reading:DesignReading|undefined):Group|undefined {
  return reading?.featureGroups.find(group=>group.title===INTERFACE_GROUP);
}
function statusFor(current:Feature|undefined,previous:Feature|undefined):Status {
  if(!previous&&current)return "added";
  if(previous&&!current)return "removed";
    if(current&&previous) {
    const currentSections=parseInterfaceSections(current.descriptionMarkdown,current.summary);
    const previousSections=parseInterfaceSections(previous.descriptionMarkdown,previous.summary);
    if((current.title&&previous.title&&current.title!==previous.title)||currentSections.input!==previousSections.input||currentSections.output!==previousSections.output||(current.isFuture??false)!==(previous.isFuture??false))return "modified";
  }
  return undefined;
}
export function InterfaceFeaturePane({reading,previousReading,comparisonActive=false,aspectPath="",currentOwnership,previousOwnership,sourceDiffFiles=[],lineStats:sharedLineStats,openFeatures=[],onOpenFeaturesChange,onSelect}:{reading?:DesignReading;previousReading?:DesignReading;comparisonActive?:boolean;aspectPath?:string;currentOwnership?:ProjectSnapshotDTO["sourceOwnership"];previousOwnership?:ProjectSnapshotDTO["sourceOwnership"];sourceDiffFiles?:Array<{path:string;patch:string;binary?:boolean}>;lineStats?:FeatureLineStats;openFeatures?:FeatureFocus[];onOpenFeaturesChange?:(features:FeatureFocus[])=>void;onSelect?:(feature:Feature,isCurrent:boolean)=>void}) {
  const current=groupFor(reading)?.features||[];
  const previous=groupFor(previousReading)?.features||[];
  const lineStats=sharedLineStats||buildFeatureLineStats(reading,previousReading,comparisonActive,aspectPath,currentOwnership,previousOwnership,sourceDiffFiles);
  const interfaceCount=current.filter(feature=>!feature.isFuture).length;
  const currentByName=new Map(current.map(feature=>[feature.summary,feature]));
  const previousByName=new Map(previous.map(feature=>[feature.summary,feature]));
  const names=[...new Set([...currentByName.keys(),...(comparisonActive?previousByName.keys():[])])];
  if(!names.length)return <section className="interface-feature-pane design-topic" aria-label="Interface"><div className="design-topic__heading"><MarkdownView markdown={INTERFACE_GROUP}/><span className="distribution-navigation__changes feature-group__changes" aria-label={String(interfaceCount)+" 个 Interface"}>{interfaceCount}</span></div><div className="design-topic__body"><p className="workbench-empty">此 Aspect 尚无 Interface</p></div></section>;
  return <section className="interface-feature-pane design-topic" aria-label="Interface Feature Group" data-entity-type="FeatureGroup" data-group-title={INTERFACE_GROUP}>
    <div className="design-topic__heading"><MarkdownView markdown={INTERFACE_GROUP}/><span className="distribution-navigation__changes feature-group__changes" aria-label={String(interfaceCount)+" 个 Interface"}>{interfaceCount}</span></div>
    <div className="design-topic__body">
      {names.map(name=>{
        const item=currentByName.get(name),old=previousByName.get(name),chosen=item||old;
        if(!chosen)return null;
        const status=comparisonActive?statusFor(item,old):undefined;
        const marker=status==="added"?"+":status==="removed"?"−":status==="modified"?"~":"";
        const future=chosen.isFuture===true;
        const featureId=getFeatureId(name),isFocused=openFeatures.includes(featureId);
        const statKey=featureOwnerKey(INTERFACE_GROUP,name);
        const lineStat=item?lineStats.current.get(statKey):lineStats.previous.get(statKey);
        const select=()=>{onOpenFeaturesChange?.([featureId]);onSelect?.(chosen,!!item);};
        return <section key={name} className={`feature-card${future?" is-future":""}${marker?" has-version-change":""}${marker==="+"?" is-version-added":marker==="−"?" is-version-removed":""}`} data-entity-type="Feature" data-selected={isFocused} data-focused={isFocused}>
          <div className="feature-card__title" role="button" tabIndex={0} aria-pressed={isFocused} onClick={select} onKeyDown={event=>{if(event.repeat)return;if(event.key==="Enter"||event.key===" "){event.preventDefault();select();}}}>
            {marker?<span className={`version-change-marker${marker==="+"?" diff-added":marker==="−"?" diff-removed":" diff-modified"}`} aria-hidden="true">{marker}</span>:null}<MarkdownView markdown={chosen.title||interfaceMethodName(name)}/><FeatureSourceStats stat={lineStat} maxLineCount={lineStats.maxLineCount} comparisonActive={comparisonActive}/>
          </div>
        </section>;
      })}
    </div>
  </section>;
}
