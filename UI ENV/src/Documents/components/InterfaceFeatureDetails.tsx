"use client";

import {MarkdownView} from "./MarkdownView";
import {VersionedTextDetail} from "@/Layout/components/VersionedTextDetail";

export function splitInterfaceDetailMarkdown(markdown:string,signature:string){
  const sections:{input:string;output:string;description:string}={input:"",output:"",description:""};
  let active:keyof typeof sections|""="";
  for(const line of markdown.split(/\r?\n/)){
    const heading=line.match(/^##\s+(输入|输出|描述)\s*#*\s*$/u);
    if(heading){active=heading[1]==="输入"?"input":heading[1]==="输出"?"output":"description";continue;}
    const duplicateSignatureHeading=line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/u)?.[1]?.replace(/`/gu,"").trim();
    if(active==="description"&&duplicateSignatureHeading===signature.trim())continue;
    if(active)sections[active]+=(sections[active]?"\n":"")+line;
  }
  for(const key of Object.keys(sections) as Array<keyof typeof sections>)sections[key]=sections[key].trim();
  return sections;
}

export function InterfaceFeatureDetails({title,previousTitle,signature,previousSignature,markdown,previousMarkdown,comparisonActive,currentLabel,previousLabel,currentPresent,previousPresent}:{title?:string;previousTitle?:string;signature:string;previousSignature?:string;markdown:string;previousMarkdown?:string;comparisonActive:boolean;currentLabel:string;previousLabel:string;currentPresent:boolean;previousPresent:boolean}){
  const visibleTitle=title||previousTitle||"Interface 详情";
  const visibleSignature=signature||previousSignature||"";
  const titleChanged=comparisonActive&&!!title&&!!previousTitle&&title!==previousTitle;
  const signatureChanged=comparisonActive&&!!signature&&!!previousSignature&&signature!==previousSignature;
  const currentSections=splitInterfaceDetailMarkdown(markdown,signature);
  const previousSections=splitInterfaceDetailMarkdown(previousMarkdown||"",previousSignature||signature);
  const fields:[keyof typeof currentSections,string][]=[["input","输入"],["output","输出"],["description","描述"]];
  return <section className="interface-feature-details" aria-label="Interface 信息">
    <header className="interface-feature-details__header">
      {titleChanged?<div className="interface-feature-details__title is-changed"><del>{previousTitle}</del><h2>{title}</h2></div>:<h2>{visibleTitle}</h2>}
      {signatureChanged?<div className="interface-feature-details__signature is-changed"><del>{previousSignature}</del><code>{signature}</code></div>:visibleSignature?<code className="interface-feature-details__signature">{visibleSignature}</code>:null}
    </header>
    <div className="interface-feature-details__sections">
      {fields.map(([key,label])=>{
        const current=currentSections[key],previous=previousSections[key];
        const changed=comparisonActive&&current!==previous;
        return <section className="interface-feature-details__section" key={key} aria-label={label}>
          <h3>{label}</h3>
          {changed
            ? <VersionedTextDetail currentLabel={currentLabel} previousLabel={previousLabel} currentText={current||null} previousText={previous||null} currentPresent={currentPresent} previousPresent={previousPresent} entityName="Interface" showHeader={false}/>
            : <MarkdownView className="interface-feature-details__markdown" markdown={current||previous||""}/>}
        </section>;
      })}
    </div>
  </section>;
}
