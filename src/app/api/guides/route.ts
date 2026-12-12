import { CURATED } from "@/lib/library";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const recent = await getStore().recent(50);
  return Response.json({
    curated: CURATED.map((g) => ({ slug: g.slug, appName: g.appName, difficulty: g.difficulty.score })),
    generated: recent,
  });
}
