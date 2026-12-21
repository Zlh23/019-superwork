import { z } from "zod";

const id = z.string().trim().min(1).max(512);
export const testOwnerSchema = z.union([
  z.object({ kind: z.literal("feature"), domainId: id, id }).strict(),
  z.object({ kind: z.literal("interface"), domainId: id, id }).strict(),
  z.object({ kind: z.literal("interface"), externalEnvironmentId: id, id }).strict(),
]);
export type TestOwner = z.infer<typeof testOwnerSchema>;
