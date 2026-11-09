export function displayEnvName(name: string): string {
  return name.replace(/\s+(?:ENV|Environment)\s*$/i, "").trim() || name;
}
