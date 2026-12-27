import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Legacy alias route: redirects /fees cleanly to /fee-collection
 * so zero existing bookmarks or external links return 404.
 */
export default async function LegacyFeesRedirectPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) {
    if (typeof v === "string" && v) qs.set(k, v);
  }
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  redirect(`/fee-collection${suffix}`);
}
