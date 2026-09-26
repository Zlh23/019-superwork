/** 消息标签语义：角色、签名、归属 Domain */

import type { ActorCenter, CallOwners } from "./scene/types";

export type MessageRole =
  | "annotate"
  | "request"
  | "sub"
  | "return"
  | "payload"
  | "call";

export function normalizeCallLabel(label: string): string {
  return String(label || "")
    .replace(/\{\{\s*([A-Z][A-Za-z0-9_]*)\s*\}\}/g, "$1")
    .replace(/__TYPE_([A-Z][A-Za-z0-9_]*)__/g, "$1")
    .replace(/«([A-Z][A-Za-z0-9_]*)»/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function firstOwner(value: string | string[] | undefined): string {
  if (!value) return "";
  return Array.isArray(value) ? value[0] || "" : value;
}

export function messageRole(label: string): MessageRole {
  const text = String(label || "").trim();
  if (/^[#＃]/.test(text)) return "annotate";
  if (/^request\s+/i.test(text)) return "request";
  if (/^~>\s*/.test(text)) return "sub";
  if (/^return\s+/i.test(text)) return "return";
  const plain = normalizeCallLabel(text).replace(/[{}]/g, "");
  if (/^[A-Z][A-Za-z0-9_]*$/.test(plain) || /^\{\{/.test(text)) return "payload";
  return "call";
}

export function stripMessageSig(label: string): string {
  const text = String(label || "").trim();
  if (/^request\s+/i.test(text)) return text.replace(/^request\s+/i, "").trim();
  if (/^~>\s*/.test(text)) return text.replace(/^~>\s*/, "").trim();
  if (/^return\s+/i.test(text)) return text.replace(/^return\s+/i, "").trim();
  return text;
}

export function ownerOfCallLabel(
  label: string,
  callOwners: CallOwners,
): string {
  const raw = String(label || "").trim();
  if (!raw) return "";
  if (callOwners[raw]) return firstOwner(callOwners[raw]);
  const norm = normalizeCallLabel(raw);
  if (callOwners[norm]) return firstOwner(callOwners[norm]);
  for (const [key, owner] of Object.entries(callOwners || {})) {
    if (normalizeCallLabel(key) === norm) return firstOwner(owner);
  }
  if (raw.startsWith("return ") || norm.startsWith("return ")) {
    const ret = normalizeCallLabel(raw.replace(/^return\s+/, ""));
    for (const [key, owner] of Object.entries(callOwners || {})) {
      if (!key.startsWith("__return__:")) continue;
      if (normalizeCallLabel(key.slice("__return__:".length)) === ret) {
        return firstOwner(owner);
      }
    }
  }
  return "";
}

export function colorForMessage(
  label: string,
  fromActor: ActorCenter | null,
  toActor: ActorCenter | null,
): string {
  const role = messageRole(label);
  if (role === "annotate") return "#9aa4b2";
  if (role === "request") return (toActor && toActor.color) || "#c4b5a0";
  if (role === "sub") {
    return (
      (toActor && !toActor.isLink && toActor.color) ||
      (toActor && toActor.color) ||
      ""
    );
  }
  if (role === "return" || role === "payload") {
    return (
      (fromActor && !fromActor.isLink && fromActor.color) ||
      (fromActor && fromActor.color) ||
      ""
    );
  }
  return (
    (toActor && !toActor.isLink && toActor.color) ||
    (toActor && toActor.color) ||
    ""
  );
}

export function matchIfaceSig(
  domain: string,
  rawSig: string,
  callOwners: CallOwners,
): { domain: string; sig: string } | null {
  const want = normalizeCallLabel(stripMessageSig(rawSig));
  if (!want || !domain) return null;
  for (const [key, owner] of Object.entries(callOwners || {})) {
    if (key.startsWith("__return__:")) continue;
    const owners = Array.isArray(owner) ? owner : [owner];
    if (!owners.includes(domain)) continue;
    if (normalizeCallLabel(key) === want) return { domain, sig: key };
  }
  const bare = want.replace(/\s*(?:→|->)\s*\S+\s*$/, "").trim();
  for (const [key, owner] of Object.entries(callOwners || {})) {
    if (key.startsWith("__return__:")) continue;
    const owners = Array.isArray(owner) ? owner : [owner];
    if (!owners.includes(domain)) continue;
    if (
      normalizeCallLabel(key)
        .replace(/\s*(?:→|->)\s*\S+\s*$/, "")
        .trim() === bare
    ) {
      return { domain, sig: key };
    }
  }
  if (
    /^[A-Za-z_]\w*\(.*\)$/.test(want) ||
    /^[A-Za-z_]\w*\(.*\)$/.test(bare)
  ) {
    return { domain, sig: bare || want };
  }
  return null;
}

export function ifaceOfLabel(
  label: string,
  callOwners: CallOwners,
): { domain: string; sig: string } | null {
  const text = String(label || "").trim();
  if (!text || /^return\s+/i.test(text)) return null;
  const role = messageRole(text);
  if (
    role === "request" ||
    role === "payload" ||
    role === "return" ||
    role === "annotate"
  ) {
    return null;
  }
  const sig = stripMessageSig(text);
  const owner =
    ownerOfCallLabel(sig, callOwners) || ownerOfCallLabel(text, callOwners);
  if (!owner) return null;
  return matchIfaceSig(owner, sig, callOwners) || { domain: owner, sig };
}

export function ifaceOfMessage(
  label: string,
  fromActor: ActorCenter | null,
  toActor: ActorCenter | null,
  callOwners: CallOwners,
): { domain: string; sig: string } | null {
  const text = String(label || "").trim();
  if (!text || /^return\s+/i.test(text)) return null;
  const role = messageRole(text);
  if (role === "request" || role === "payload" || role === "annotate") {
    return null;
  }
  const target =
    role === "sub" || role === "call"
      ? toActor && !toActor.isLink
        ? toActor
        : null
      : null;
  if (!target) return null;
  return matchIfaceSig(target.name, text, callOwners);
}

/** 跨环境载荷：纯 Type 名、无括号 */
export function isLinkPayloadLabel(label: string): boolean {
  const text = String(label || "").trim();
  if (!text || /[()]/.test(text)) return false;
  const plain = normalizeCallLabel(text).replace(/[{}«»]/g, "").trim();
  return /^[A-Z][A-Za-z0-9_]*$/.test(plain);
}
