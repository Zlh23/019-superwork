"use client";
import {useEffect,useRef} from "react";
import {TypeHoverProvider,TypeHoverScope} from "@/Documents/components/TypeHover";
import {TypeDefinitionContent} from "@/Documents/components/TypeHover";
import type { ReviewProps } from "../ReviewWorkspace";

export function ProjectTypes({project,focus,onDocsFocus,target}:Pick<ReviewProps,"project"|"focus"|"onDocsFocus"> & {target?:{envName:string;name:string;revision:number}|null}) {
  const environments=project?.environments || [];
  const root=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(!target)return;const card=[...(root.current?.querySelectorAll<HTMLDetailsElement>("details[data-type-name]") || [])].find(el=>el.dataset.typeName===target.name && el.dataset.typeEnv===target.envName);if(card){card.open=true;card.scrollIntoView({block:"nearest"});}},[target,project]);
  const selected=environments.find(env=>env.name===(target?.envName || focus?.envName)) || environments[0];
  return <div ref={root} className="project-types">
    {environments.map(env=><section key={env.name}>
      <button className="project-types-environment" aria-expanded={env===selected} onClick={()=>onDocsFocus({envName:env.name})}>{env===selected ? "▾" : "▸"} {env.name} <span>{Object.keys(env.types || {}).length} 类型</span></button>
      {env===selected ? <TypeHoverProvider catalog={Object.assign({},...environments.map(item=>item.types || {}),env.types || {})} envName={env.name}><TypeHoverScope><div className="project-types-definitions">
        {Object.entries(env.types || {}).map(([name,type])=><details data-type-name={name} data-type-env={env.name} className="project-type" key={env.name+":"+name}><summary>{name}</summary><TypeDefinitionContent markdown={type.markdown} fallbackTitle={name}/></details>)}
        {!Object.keys(env.types || {}).length ? <p>此 Environment 未声明类型</p> : null}
      </div></TypeHoverScope></TypeHoverProvider> : null}
    </section>)}
  </div>;
}
