import type {ActivationNode, ActorNode, MessageNode, NoteNode, StageNode, DecisionNode} from './types.ts';
import type {StayEdge} from '../../shared/bridge/Compiler/flow/types';

/** Project explicit compiled stay anchors. Geometry cannot invent control ownership. */
export function buildLitTimelineSegments(
 messages:MessageNode[], notes:NoteNode[], actors:ActorNode[],
 _stages:StageNode[]=[],
 _awaitSpans:Array<{waitDomain:string;startMessageId:string;endMessageId:string}>=[],
 stayEdges:StayEdge[]=[], decisions:DecisionNode[]=[],
):ActivationNode[] {
 const actorMap=new Map<string,ActorNode>();
 for(const actor of actors){
  actorMap.set(actor.id,actor);
  if(actor.name) actorMap.set(actor.name,actor);
  if(actor.kind==='env-stub'&&actor.envId) actorMap.set(actor.envId,actor);
 }
 const msgById=new Map(messages.map(m=>[m.id,m]));
 const noteById=new Map(notes.map(n=>[n.id,n]));
 const decisionById=new Map(decisions.map(d=>[d.id,d]));
 const pointY=(point:StayEdge['toAnchor']|null|undefined,side:'from'|'to'):number|null=>{
  if(!point) return null;
  if(point.kind==='message') return msgById.get(point.id)?.y ?? null;
  if(point.kind==='switch') return decisionById.get(point.id)?.cy ?? null;
  const note=noteById.get(point.id);
  return note ? note.box.y+(side==='to' ? note.box.height : 0) : null;
 };
 const out:ActivationNode[]=[];
 for(const edge of [...stayEdges].sort((a,b)=>a.seq-b.seq)){
  const actor=actorMap.get(edge.actorId);
  if(!actor || !['module','export','env-stub','human','unknown'].includes(actor.kind)) continue;
  const from=edge.fromAnchor || (edge.fromMessageId ? {kind:'message' as const,id:edge.fromMessageId} : null);
  const to=edge.toAnchor || (edge.toMessageId ? {kind:'message' as const,id:edge.toMessageId} : null);
  const y=pointY(from,'from'),end=pointY(to,'to');
  if(y==null || end==null || end-y<3) continue;
  out.push({
   id:`lit-${actor.id}-${out.length}`,actorId:actor.id,
   box:{x:actor.centerX-1.75,y,width:3.5,height:end-y},kind:'lit',
   seq:edge.seq,pathId:edge.pathId,stayId:edge.id,
   fromAnchor:from || undefined,toAnchor:to || undefined,
   stayParentId:edge.parentId || undefined,
   stayChildren:edge.children?.length ? edge.children.slice() : undefined,
   entryEvent:edge.fromEvent || undefined,
  });
 }
 return out;
}
