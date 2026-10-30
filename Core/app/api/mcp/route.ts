import { createMcpHandler } from "mcp-handler";
import { assertLocalhostMcpRequest } from "@/ProjectData/localhostGuard";
import { registerSuperworkMcpTools } from "@/ProjectData/superworkMcp";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;

const mcpHandler = createMcpHandler(
  server => {
    registerSuperworkMcpTools(server);
  },
  {
    serverInfo: {
      name: "019-superwork-core",
      version: "1.9.0-alpha",
    },
  },
);

async function handle(request: Request): Promise<Response> {
  const blocked = assertLocalhostMcpRequest(request);
  if (blocked) return blocked;
  return mcpHandler(request);
}

export { handle as GET, handle as POST, handle as DELETE };
