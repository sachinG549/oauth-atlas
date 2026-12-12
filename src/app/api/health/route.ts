import { config } from "@/lib/config";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What's configured, without revealing any secret. */
export async function GET() {
  return Response.json({
    ok: true,
    liveGeneration: config.anthropicConfigured,
    storage: getStore().kind,
    accessCodeRequired: Boolean(config.accessCode),
    model: config.model,
  });
}
