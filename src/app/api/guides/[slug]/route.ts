import { curatedBySlug } from "@/lib/library";
import { getStore } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ slug: string }> }) {
  const { slug } = await ctx.params;
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return Response.json({ code: "not_found" }, { status: 404 });
  const guide = curatedBySlug(slug) ?? (await getStore().get(slug));
  if (!guide) return Response.json({ code: "not_found", message: "No guide with that name yet." }, { status: 404 });
  return Response.json(guide, { headers: { "Cache-Control": "public, max-age=60" } });
}
