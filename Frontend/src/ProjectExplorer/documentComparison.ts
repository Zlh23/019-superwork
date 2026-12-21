export type DocumentChange = "added" | "removed" | "modified";
export type ComparedEntity<T> = { entity: T; change?: DocumentChange };
export type ChangeCounts = { added: number; removed: number; modified: number };

export function countChanges(changes: Array<DocumentChange | undefined>): ChangeCounts {
  return changes.reduce<ChangeCounts>((counts, change) => {
    if (change) counts[change] += 1;
    return counts;
  }, { added: 0, removed: 0, modified: 0 });
}

export function mergeChangeCounts(...values: Array<ChangeCounts | undefined>): ChangeCounts {
  return values.reduce<ChangeCounts>((total, value) => ({
    added: total.added + (value?.added || 0),
    removed: total.removed + (value?.removed || 0),
    modified: total.modified + (value?.modified || 0),
  }), { added: 0, removed: 0, modified: 0 });
}

function normalized(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalized);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .filter(([key]) => key !== "sourceInventory" && key !== "scope")
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, normalized(item)]));
  }
  return value;
}

export function documentValueChanged(current: unknown, previous: unknown): boolean {
  return JSON.stringify(normalized(current)) !== JSON.stringify(normalized(previous));
}

export function compareEntity<T extends { id: string }>(current: T | undefined, previous: T | undefined): DocumentChange | undefined {
  if (!previous && current) return "added";
  if (previous && !current) return "removed";
  if (current && previous && documentValueChanged(current, previous)) return "modified";
  return undefined;
}

/** Keep current order; place removed entries next to the nearest surviving item in their old order. */
export function compareEntityLists<T extends { id: string }>(current: T[], previous: T[] = []): ComparedEntity<T>[] {
  const currentById = new Map(current.map(entity => [entity.id, entity]));
  const previousById = new Map(previous.map(entity => [entity.id, entity]));
  const result: ComparedEntity<T>[] = current.map(entity => ({ entity, change: compareEntity(entity, previousById.get(entity.id)) }));
  const resultIndex = () => new Map(result.map((item, index) => [item.entity.id, index]));
  previous.forEach((oldEntity, oldIndex) => {
    if (currentById.has(oldEntity.id)) return;
    const indexes = resultIndex();
    let insertAt = result.length;
    for (let next = oldIndex + 1; next < previous.length; next++) {
      const survivingIndex = indexes.get(previous[next].id);
      if (survivingIndex !== undefined) { insertAt = survivingIndex; break; }
    }
    if (insertAt === result.length) {
      for (let prior = oldIndex - 1; prior >= 0; prior--) {
        const survivingIndex = indexes.get(previous[prior].id);
        if (survivingIndex !== undefined) { insertAt = survivingIndex + 1; break; }
      }
    }
    result.splice(insertAt, 0, { entity: oldEntity, change: "removed" });
  });
  return result;
}

function compareIntro(current: string | null | undefined, previous: string | null | undefined): DocumentChange | undefined {
  const currentText = current?.trim() || "";
  const previousText = previous?.trim() || "";
  if (!currentText && !previousText) return undefined;
  return compareEntity(currentText ? { id: "intro", text: currentText } : undefined, previousText ? { id: "intro", text: previousText } : undefined);
}

export function countDomainChanges(
  current: { intro?: string | null; data: Array<{ id: string }>; features: Array<{ id: string }>; interfaces: Array<{ id: string }> } | undefined,
  previous: { intro?: string | null; data: Array<{ id: string }>; features: Array<{ id: string }>; interfaces: Array<{ id: string }> } | undefined,
): ChangeCounts {
  return mergeChangeCounts(
    countChanges([compareIntro(current?.intro, previous?.intro)]),
    countChanges(compareEntityLists(current?.data || [], previous?.data || []).map(item => item.change)),
    countChanges(compareEntityLists(current?.features || [], previous?.features || []).map(item => item.change)),
    countChanges(compareEntityLists(current?.interfaces || [], previous?.interfaces || []).map(item => item.change)),
  );
}

export function countEnvironmentChanges(
  current: { introduction?: string | null; deploymentConfigs?: Array<{ id: string }>; domains: Array<{ id: string; intro?: string | null; data: Array<{ id: string }>; features: Array<{ id: string }>; interfaces: Array<{ id: string }> }> } | undefined,
  previous: { introduction?: string | null; deploymentConfigs?: Array<{ id: string }>; domains: Array<{ id: string; intro?: string | null; data: Array<{ id: string }>; features: Array<{ id: string }>; interfaces: Array<{ id: string }> }> } | undefined,
): ChangeCounts {
  const previousDomains = new Map((previous?.domains || []).map(domain => [domain.id, domain]));
  const currentDomains = new Map((current?.domains || []).map(domain => [domain.id, domain]));
  const domainChanges = [...new Set([...currentDomains.keys(), ...previousDomains.keys()])]
    .map(id => countDomainChanges(currentDomains.get(id), previousDomains.get(id)));
  return mergeChangeCounts(
    countChanges([compareIntro(current?.introduction, previous?.introduction)]),
    countChanges(compareEntityLists(current?.deploymentConfigs || [], previous?.deploymentConfigs || []).map(item => item.change)),
    ...domainChanges,
  );
}
