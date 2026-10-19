export function interfaceMethodName(signature: string): string {
  const normalized = signature.trim().replace(/^`|`$/g, "").replace(/^async\s+/, "");
  return normalized.match(/^[A-Za-z_$][\w$]*/)?.[0] || normalized;
}
