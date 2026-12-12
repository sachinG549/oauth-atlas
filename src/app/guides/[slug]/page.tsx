import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GuideView } from "@/components/GuideView";
import { curatedBySlug } from "@/lib/library";
import { getStore } from "@/lib/store";
import { formatRange } from "@/lib/format";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ slug: string }> };

async function find(slug: string) {
  if (!/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  return curatedBySlug(slug) ?? (await getStore().get(slug));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const guide = await find((await params).slug);
  if (!guide) return { title: "Guide not found" };
  const description = `Difficulty ${guide.difficulty.score}/5. Calendar time to production: ${formatRange(guide.time.calendarToProduction)}. ${guide.summary}`;
  return { title: `${guide.appName} OAuth app setup`, description, openGraph: { title: `${guide.appName} OAuth app setup`, description } };
}

export default async function GuidePage({ params }: Params) {
  const { slug } = await params;
  const guide = await find(slug);
  if (!guide) notFound();
  return (
    <>
      <GuideView guide={guide} />
      {guide.meta.origin === "generated" ? (
        <p className="muted small center">
          Out of date? <Link href={`/generate?app=${encodeURIComponent(guide.appName)}&refresh=1`}>Research it again</Link>.
        </p>
      ) : null}
    </>
  );
}
