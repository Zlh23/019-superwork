const DOMAIN_PALETTE = Array.from({length:15},(_,index)=>`var(--color-domain-${index+1})`);
export const ASPECT_PALETTE = Array.from({length:12},(_,index)=>`var(--color-aspect-${index+1})`);

export function colorsForDomains(names: string[]): Record<string, string> {
  return Object.fromEntries([...new Set(names.filter(Boolean))].map((name,index)=>[name, DOMAIN_PALETTE[index % DOMAIN_PALETTE.length]]));
}

export function colorsForAspects(names: string[]): Record<string, string> {
  return Object.fromEntries([...new Set(names.filter(Boolean))].map((name,index)=>[name, ASPECT_PALETTE[index % ASPECT_PALETTE.length]]));
}
