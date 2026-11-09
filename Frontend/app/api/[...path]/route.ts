/** Same-origin HTTP adapter; Backend owns the route behavior. */
import { proxyBackend } from "@/backendProxy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const GET = proxyBackend;
export const POST = proxyBackend;
export const PUT = proxyBackend;
