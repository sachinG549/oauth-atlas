import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LiveRun } from "@/components/LiveRun";
import { cleanAppInput } from "@/lib/request";

export const metadata: Metadata = { title: "Writing a guide", robots: { index: false } };

export default async function GeneratePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const app = cleanAppInput(sp.app);
  if (!app) redirect("/");
  return <LiveRun app={app} refresh={sp.refresh === "1"} />;
}
