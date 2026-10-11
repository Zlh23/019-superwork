"use client";
import {useEffect, type RefObject} from "react";
const scope = ".docs-workspace, .workspace-diagnostics-body, .type-hover-pop, .method-float-panel";
export function useDocumentScrollEdges(rootRef:RefObject<HTMLElement | null>) {
  useEffect(()=>{
    const root=rootRef.current;
    if(!root)return;
    const tracked=new Set<HTMLElement>();
    let frame=0;
    const update=(element:HTMLElement)=>{
      const vertical=element.scrollHeight-element.clientHeight;
      const horizontal=element.scrollWidth-element.clientWidth;
      const style=getComputedStyle(element);
      const fades=[
        /auto|scroll/.test(style.overflowY) && vertical>1 && element.scrollTop>1,
        /auto|scroll/.test(style.overflowY) && vertical>1 && element.scrollTop<vertical-1,
        /auto|scroll/.test(style.overflowX) && horizontal>1 && element.scrollLeft>1,
        /auto|scroll/.test(style.overflowX) && horizontal>1 && element.scrollLeft<horizontal-1,
      ];
      for(const [index,edge] of ["top","bottom","left","right"].entries()) {
        const value=fades[index]?"16px":"0px";
        if(element.style.getPropertyValue(`--scroll-fade-${edge}`)!==value)element.style.setProperty(`--scroll-fade-${edge}`,value);
      }
    };
    const resize=new ResizeObserver(entries=>entries.forEach(entry=>update(entry.target as HTMLElement)));
    const scan=()=>{
      frame=0;
      const candidates=new Set<HTMLElement>();
      for(const surface of root.querySelectorAll<HTMLElement>(scope)) {
        for(const element of [surface,...surface.querySelectorAll<HTMLElement>("*")]) {
          const style=getComputedStyle(element);
          if(/auto|scroll/.test(`${style.overflowX} ${style.overflowY}`))candidates.add(element);
        }
      }
      for(const element of tracked)if(!candidates.has(element)){resize.unobserve(element);element.removeAttribute("data-scroll-edges");tracked.delete(element);}
      for(const element of candidates){if(!tracked.has(element)){tracked.add(element);element.setAttribute("data-scroll-edges","");resize.observe(element);}update(element);}
    };
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(scan);};
    const mutation=new MutationObserver(records=>{
      if(records.some(record=>(record.target as Element).closest?.(scope) || Array.from(record.addedNodes).some(node=>node instanceof Element && (node.matches(scope)||node.querySelector(scope)))))schedule();
    });
    mutation.observe(root,{childList:true,subtree:true,characterData:true});
    const scroll=(event:Event)=>{if(event.target instanceof HTMLElement && tracked.has(event.target))update(event.target);};
    root.addEventListener("scroll",scroll,true);
    root.addEventListener("toggle",schedule,true);
    scan();
    return()=>{cancelAnimationFrame(frame);resize.disconnect();mutation.disconnect();root.removeEventListener("scroll",scroll,true);root.removeEventListener("toggle",schedule,true);for(const element of tracked)element.removeAttribute("data-scroll-edges");};
  },[rootRef]);
}
