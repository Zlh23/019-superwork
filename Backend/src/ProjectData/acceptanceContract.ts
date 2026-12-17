import { z } from "zod";

export const observationMethod = z.enum(["human", "agent", "device"]);
const id = z.string().trim().min(1).max(512);
export const testOwnerSchema = z.object({
  kind: z.enum(["feature", "interface"]), domainId: id, id,
}).strict();
export type TestOwner = z.infer<typeof testOwnerSchema>;
