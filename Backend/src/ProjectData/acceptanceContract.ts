import { z } from "zod";

const id = z.string().trim().min(1).max(512);
export const testOwnerSchema = z.object({
  kind: z.enum(["feature", "interface"]), domainId: id, id,
}).strict();
export type TestOwner = z.infer<typeof testOwnerSchema>;
