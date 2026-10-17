import type { FlowScene } from './types.ts';

export type DrawingElement = {
  kind: string;
  bindingId: string;
  identity: string;
  role: 'morph' | 'reveal';
  envId: string;
  flowElementId?: string;
};

/** Explicit drawing parts; the browser never reconstructs animation identities. */
export function drawingElements(scene: FlowScene): DrawingElement[] {
  const actors = new Map(scene.actors.map(actor => [actor.id, actor]));
  const elements: DrawingElement[] = [];
  const add = (kind: string, bindingId: string, envId = '', role: DrawingElement['role'] = 'morph', semanticId = bindingId, flowElementId?: string) => {
    // A semantic morph key can be shared by repeated calls at the same execution
    // site. Keep the Backend's stable flow element identity as the per-element key.
    elements.push({kind, bindingId, identity: JSON.stringify([kind, semanticId, flowElementId || bindingId]), role, envId, flowElementId});
  };
  for (const env of scene.environments) {
    add('env-frame', env.id, env.id);
    add('env-label-top', env.id, env.id);
    add('env-label-bottom', env.id, env.id);
  }
  for (const actor of scene.actors) {
    const env = actor.envId;
    add('actor-header', actor.id, env);
    add('actor-footer', actor.id, env);
    add(actor.kind === 'env-stub' ? 'env-timeline' : 'lifeline',
      actor.kind === 'env-stub' ? env || actor.name : actor.id, env);
  }
  for (const message of scene.messages) {
    const from = actors.get(message.fromId), to = actors.get(message.toId);
    const env = from?.envId === to?.envId ? from?.envId : from?.kind === 'human' ? to?.envId : to?.kind === 'human' ? from?.envId : '';
    add('message', message.id, env || '', 'morph', message.morphId || message.id, message.annotationId);
  }
  for (const note of scene.notes) add(note.role === 'event-in' ? 'event-in-tag' : 'note', note.id, actors.get(note.actorId || '')?.envId, 'morph', note.id, note.annotationId);
  for (const frame of scene.frames) add('frame', frame.id, actors.get(frame.domainId || '')?.envId);
  for (const decision of scene.decisions) add('decision', decision.id, actors.get(decision.actorId)?.envId, 'morph', decision.id, decision.annotationId);
  for (const group of scene.tabGroups) add('tabs', group.id);
  for (const activation of scene.activations) {
    if (activation.kind === 'lit') { add('timeline-lit', activation.id, actors.get(activation.actorId)?.envId, 'reveal'); continue; }
    add(activation.kind === 'await' ? 'await-bar' : 'activation', activation.id, actors.get(activation.actorId)?.envId);
  }
  const identities = new Set<string>();
  const bindings = new Set<string>();
  for (const element of elements) {
    const binding = JSON.stringify([element.kind, element.bindingId]);
    if (identities.has(element.identity) || bindings.has(binding)) throw new Error(`绘制身份重复：${element.identity}`);
    identities.add(element.identity);
    bindings.add(binding);
  }
  return elements;
}
