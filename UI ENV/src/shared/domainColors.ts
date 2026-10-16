const DOMAIN_PALETTE = ["#8b5cf6", "#f97316", "#22d3ee", "#b780ff", "#d946ef", "#14b8a6", "#6366f1", "#f472d0", "#a3e635", "#fb7185", "#eab308", "#10b981"];
export function colorsForDomains(names: string[]): Record<string, string> {
  return Object.fromEntries([...new Set(names.filter(Boolean))].sort((a,b)=>a.localeCompare(b,"en")).map((name,index)=>[name, DOMAIN_PALETTE[index % DOMAIN_PALETTE.length]]));
}
