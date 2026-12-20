import type { SuperworkDomain, SuperworkEnvironment } from "../../../Backend/src/ProjectData/localWorkspaceContract";
import { DISTRIBUTION_PALETTE, sortByName } from "./displayModel";
import type { ChangeCounts } from "./documentComparison";
import type { TestStatusBadgeValue } from "../shared/testStatusIndicator";

export type FileStat = { path: string; lineCount: number };
export type DistributionGroup = {
  id: string;
  title: string;
  stats: FileStat[];
  color?: string;
  envName?: string;
  domain?: string;
  interfaceCount?: number;
  changeCounts?: ChangeCounts;
  testIndicator?: TestStatusBadgeValue;
};
export type DistributionItem = DistributionGroup & {
  stats: FileStat[];
  color: string;
  lineCount: number;
  fileCount: number;
};
export type DistributionArc = DistributionItem & {
  center: number;
  sectorSpan: number;
  span: number;
  lane: number;
};

function uniqueStats(stats: FileStat[]): FileStat[] {
  return [...new Map(stats.map(entry => [entry.path, entry])).values()];
}

function combineSourceStats(stats: FileStat[]): FileStat[] {
  const combined = new Map<string, FileStat>();
  for (const entry of stats) {
    const current = combined.get(entry.path);
    if (!current) combined.set(entry.path, { ...entry });
    else combined.set(entry.path, { ...current, lineCount: current.lineCount + entry.lineCount });
  }
  return [...combined.values()];
}

function domainStats(domain: SuperworkDomain): FileStat[] {
  return uniqueStats(domain.sourceInventory || []);
}

export function environmentDistributionGroups(domains: SuperworkDomain[]): DistributionGroup[] {
  return sortByName(domains).map(domain => ({
    id: domain.name,
    title: domain.name,
    stats: domainStats(domain),
  }));
}

export function projectDistributionGroups(environments: SuperworkEnvironment[]): DistributionGroup[] {
  return sortByName(environments).map(environment => ({
    id: environment.name,
    title: environment.name,
    stats: combineSourceStats(environment.domains.flatMap(domainStats)),
  }));
}

export function computeItems(groups: DistributionGroup[]): DistributionItem[] {
  return groups.map((group, index) => {
    const stats = combineSourceStats(group.stats);
    return {
      ...group,
      stats,
      color: group.color || DISTRIBUTION_PALETTE[index % DISTRIBUTION_PALETTE.length],
      lineCount: stats.reduce((sum, entry) => sum + entry.lineCount, 0),
      fileCount: stats.length,
    };
  });
}

export function computeDistributionGeometry(items: DistributionItem[]): DistributionArc[] {
  const totalLines = items.reduce((sum, item) => sum + item.lineCount, 0);
  const totalFiles = items.reduce((sum, item) => sum + item.fileCount, 0);
  const occupiedLanes: Array<Set<number>> = [];
  return items.map((item, index) => {
    const sectorSpan = totalLines > 0 ? (item.lineCount / totalLines) * 360 : 360 / items.length;
    const startAngle = items.slice(0, index).reduce(
      (angle, previous) => angle + (totalLines > 0 ? (previous.lineCount / totalLines) * 360 : 360 / items.length),
      0,
    );
    const center = startAngle + sectorSpan / 2;
    const span = totalFiles > 0 ? (item.fileCount / totalFiles) * 336 : 0;
    const slots = new Set<number>();
    for (let offset = -Math.ceil(span / 2) - 3; offset <= Math.ceil(span / 2) + 3; offset++) {
      slots.add(((Math.round(center + offset) % 360) + 360) % 360);
    }
    let lane = occupiedLanes.findIndex(occupied => ![...slots].some(slot => occupied.has(slot)));
    if (lane < 0) {
      lane = occupiedLanes.length;
      occupiedLanes.push(new Set());
    }
    slots.forEach(slot => occupiedLanes[lane].add(slot));
    return { ...item, center, sectorSpan, span, lane };
  });
}

export function resolveTabNavigation(key: string, index: number, count: number): number | null {
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  if (key === "ArrowDown" || key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowUp" || key === "ArrowLeft") return (index + count - 1) % count;
  return null;
}
