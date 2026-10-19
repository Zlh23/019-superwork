"use client";
import {MarkdownView} from "./MarkdownView";
import type {DomainInterface} from "@/shared/bridge/appBridge";
/** Interface content stays textual; no execution or diagram projection. */
export function InterfaceExplanation({iface}:{iface:DomainInterface}) {
  return <article className="interface-explanation" aria-label="接口内容">
    <MarkdownView markdown={iface.markdown}/>
  </article>;
}

type ContractField={name:string;type:string;description?:string};

function splitParameters(value:string):string[] {
  const result:string[]=[];let start=0,depth=0;
  for(let index=0;index<value.length;index++) {
    const char=value[index];
    if("<([{".includes(char))depth++;
    else if(">)]}".includes(char))depth=Math.max(0,depth-1);
    else if(char===","&&depth===0){result.push(value.slice(start,index).trim());start=index+1;}
  }
  const last=value.slice(start).trim();if(last)result.push(last);
  return result;
}

function signatureContract(signature:string):{inputs:ContractField[];output?:string} {
  const open=signature.indexOf("(");if(open<0)return {inputs:[]};
  let depth=0,close=-1;
  for(let index=open;index<signature.length;index++) {
    if(signature[index]==="(")depth++;
    else if(signature[index]===")"&&--depth===0){close=index;break;}
  }
  if(close<0)return {inputs:[]};
  const inputs=splitParameters(signature.slice(open+1,close)).map(parameter=>{
    const match=parameter.match(/^(\.\.\.)?([\w$]+)(\?)?\s*(?::\s*(.+))?$/);
    return match?{name:(match[1]||"")+match[2]+(match[3]||""),type:match[4]?.trim()||"未注明"}:{name:parameter,type:"未注明"};
  });
  const output=signature.slice(close+1).trim().match(/^:\s*(.+)$/)?.[1];
  return {inputs,output};
}

function markdownParameterFields(markdown:string):ContractField[] {
  const fields:ContractField[]=[];let inParameters=false;
  for(const line of markdown.split(/\r?\n/)) {
    if(/(?:参数|输入|parameters?|inputs?)\s*[：:]?\s*\*{0,2}$/i.test(line.trim())){inParameters=true;continue;}
    if(/^\s*(?:#{1,6}\s+|\*\*)/.test(line)&&/(返回|输出|行为|注意|returns?|outputs?)/i.test(line)){inParameters=false;continue;}
    if(!inParameters)continue;
    const bullet=line.match(/^\s*[-*]\s+(?:\x60([^\x60]+)\x60|([\w$]+[\?]?))\s*(?:—|–|:|-)?\s*(.*)$/);
    if(!bullet)continue;
    const name=bullet[1]||bullet[2],detail=(bullet[3]||"").trim().replace(/^可选的?\s*/,"");
    const typeMatch=detail.match(/^([\w$.]+(?:<[^>]+>)?(?:\[\])?)(?:\s+|，|,|；|;|$)/);
    const type=typeMatch?.[1]||(detail.includes("回调")?"回调":"未注明");
    fields.push({name,type,description:detail.replace(typeMatch?.[0]||"","").replace(/^[，,；;\s]+/,"")});
  }
  return fields;
}

function routeContract(markdown:string):{inputs:ContractField[];outputs:ContractField[]}|null {
  const route=markdown.match(/\b(?:GET|POST|PUT|PATCH|DELETE)\s+\x60([^\x60]+)\x60/i)?.[1]
    ||markdown.match(/^\s*(?:#{1,6}\s+)?(?:GET|POST|PUT|PATCH|DELETE)\s+(\S+)/im)?.[1];
  if(!route)return null;
  const endpoint=route.split("?")[0];
  const inputs:ContractField[]=[];
  for(const match of route.matchAll(/[?&]([\w-]+)=(?:<([^>]+)>|\{([^}]+)\})/g))inputs.push({name:match[1],type:"string"});
  if(endpoint==="/api/projects")return {inputs,outputs:[{name:"projects",type:"string[]"},{name:"root",type:"string"}]};
  if(endpoint==="/api/project")return {inputs,outputs:[{name:"response",type:"ProjectSnapshotDTO | ErrorResponse"}]};
  if(endpoint==="/api/project/tags")return {inputs,outputs:[{name:"tags",type:"string[]"},{name:"error",type:"string（失败时）"}]};
  if(endpoint==="/api/project/compare")return {inputs,outputs:[{name:"response",type:"HistoricalProjectSnapshotDTO | ErrorResponse"}]};
  if(endpoint==="/api/project/source-diff")return {inputs,outputs:[{name:"response",type:"SourceDiffResponse | ErrorResponse"}]};
  if(endpoint==="/api/project/source")return {inputs,outputs:[{name:"response",type:"SourceFileResponse | ErrorResponse"}]};
  if(endpoint==="/mcp")return {inputs:[{name:"request",type:"MCP JSON-RPC request"}],outputs:[{name:"response",type:"MCP JSON-RPC response"}]};
  return {inputs,outputs:[{name:"response",type:"JSON"}]};
}

function skillContractText(markdown:string,label:"Input"|"Output"):string|undefined {
  return markdown.match(new RegExp(`\\*\\*${label}\\s*:\\*\\*\\s*([\\s\\S]*?)(?=\\n\\*\\*(?:Input|Output)\\s*:\\*\\*|\\n#{1,6}\\s|$)`,"i"))?.[1]?.trim();
}

export function interfaceContract(iface:DomainInterface):{title:string;inputs:ContractField[];outputs:ContractField[]} {
  const signature=signatureContract(iface.sig),documented=markdownParameterFields(iface.markdown),route=routeContract(iface.markdown);
  const fields=new Map(signature.inputs.map(field=>[field.name.replace(/^\.\.\./,"").replace(/\?$/,""),field]));
  for(const field of documented){const key=field.name.replace(/\?$/,""),existing=fields.get(key);fields.set(key,{...existing,...field,type:field.type==="未注明"?(existing?.type||field.type):field.type});}
  for(const field of route?.inputs||[])if(!fields.has(field.name))fields.set(field.name,field);
  const skillInput=skillContractText(iface.markdown,"Input");
  if(!fields.size&&skillInput)fields.set("request",{name:"request",type:"Skill input",description:skillInput});
  const explicit=iface.markdown.match(/\*\*返回值?\s*[：:]\*\*\s*([^\n]+)/i)?.[1]?.trim();
  const documentedOutput=explicit?{name:"返回值",type:explicit.match(/^([\w$.]+(?:<[^>]+>)?(?:\[\])?)/)?.[1]||"返回值"}:null;
  const skillOutput=skillContractText(iface.markdown,"Output");
  const outputs=signature.output?[{name:"返回值",type:signature.output}]:documentedOutput?[documentedOutput]:route?.outputs|| (skillOutput?[{name:"result",type:"Skill result",description:skillOutput}]:[{name:"返回值",type:"文档未注明"}]);
  const open=iface.sig.indexOf("("),title=(open<0?iface.sig:iface.sig.slice(0,open)).trim();
  return {title,inputs:[...fields.values()],outputs};
}

export function InterfaceContractCard({iface,status}:{iface:DomainInterface;status?:"added"|"removed"|"modified"}) {
  const contract=interfaceContract(iface);
  const renderFields=(fields:ContractField[],empty:string)=>fields.length?fields.map(field=><span className="interface-contract__field" key={field.name}>{field.type}</span>):<span className="interface-contract__empty">{empty}</span>;
  return <>
    <span className="interface-contract__heading">
      <span className="interface-contract__title">{contract.title}</span>
      {status&&<span className={"interface-contract__status is-"+status} aria-label={status==="added"?"新增接口":status==="removed"?"删除接口":"接口说明已修改"}>{status==="added"?"+":status==="removed"?"−":"~"}</span>}
    </span>
    <span className="interface-contract__io">
      <span className="interface-contract__section">{renderFields(contract.inputs,"无")}</span>
      <span className="interface-contract__arrow" aria-hidden="true" />
      <span className="interface-contract__section">{renderFields(contract.outputs,"无")}</span>
    </span>
  </>;
}
