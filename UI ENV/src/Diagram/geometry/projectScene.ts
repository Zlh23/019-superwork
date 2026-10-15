import { drawingElements } from './drawingElements.ts';
import { labelPlacementForMessage } from './messageLabelPlace.ts';
import { domainColorsForEnvName } from './domainColors.ts';
import { UI_FONT_SIZE } from './metrics.ts';
import type {FlowViewModel} from '../../shared/bridge/Compiler/flow/types';
import {buildSceneMeta} from './buildMeta.ts';
import {layoutSceneFromSequence} from './layout/fromGraph.ts';
import {expandInterfaceInScene} from './layout/expandInterfaceInScene.ts';
import { retainOverlayGeometry } from './layout/overlayGeometry.ts';

/** No browser APIs: authoritative projection through the final serializable scene. */
export function projectScene(vm: FlowViewModel): FlowViewModel & {scene: import("./types").FlowScene} {
 if (!vm.sequenceModel) throw new Error('绘图投影缺少执行序列');
 const scene=layoutSceneFromSequence(vm.sequenceModel,buildSceneMeta(vm));
 if (vm.interfaceExpansion) expandInterfaceInScene(scene,vm.interfaceExpansion.target,vm.interfaceExpansion);
 for (const env of scene.environments) env.colors = domainColorsForEnvName(env.name, vm.moduleToEnv, vm.collapsedStubs);
 for (const message of scene.messages) {
   const shown = message.role === 'annotate' ? message.label.replace(/^＃\s*/, '# ').replace(/^#\s*/, '# ') : message.label;
   let match = message.kind === 'hop' ? shown.match(/^(.+?)\s*\/\s*([A-Za-z_]\w*)\s*(?:·\s*event\s+.+)?$/) : null;
   if (match && !/^(?:\{\{|«|\$\{|[A-Z])/.test(match[1].trim())) match = null;
   const payload = match ? match[1].trim().replace(/^\{\{\s*([A-Za-z_][\w]*)\s*\}\}$|^«\s*([A-Za-z_][\w]*)\s*»$/, '$1$2') : shown;
   const count = match ? Math.max(payload.length, match[2].length) : shown.length;
   message.labelPlacement = labelPlacementForMessage(scene, message, message.x1,
     message.kind === 'hop' ? message.interfaceEndX ?? message.x2 : message.x2, UI_FONT_SIZE, count);
 }
 // Refresh overlay obstacles after final labelPlacement is assigned.
 retainOverlayGeometry(scene);
 scene.drawingElements = drawingElements(scene);
 return {...vm,modelVersion:4,scene};
}
