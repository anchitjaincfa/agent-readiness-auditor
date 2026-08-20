import type { Metadata } from "next";
import { AuditRunner } from "@/components/audit-runner";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Run diagnostic",
  description: "Observe a storefront’s machine-facing evidence in real time.",
};

export default async function ScanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const rawUrl = typeof params.url === "string" ? params.url : "";
  const demo = params.demo === "good" || params.demo === "broken" ? params.demo : undefined;

  return (
    <>
      <SiteHeader compact />
      <main id="main-content" className="scan-page">
        <AuditRunner initialUrl={rawUrl} demo={demo} />
      </main>
    </>
  );
}
