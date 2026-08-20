import type { Metadata } from "next";
import { ReportShell } from "@/components/report-shell";
import { SiteHeader } from "@/components/site-header";

export const metadata: Metadata = {
  title: "Audit report",
  description: "Evidence-linked agent-readiness findings and implementation tickets.",
  robots: { index: false, follow: false },
};

export default async function ReportPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const localId = typeof params.id === "string" ? params.id : "";
  const share = typeof params.share === "string" ? params.share : "";
  const compare = typeof params.compare === "string" ? params.compare : "";

  return (
    <>
      <div className="screen-only"><SiteHeader compact /></div>
      <main id="main-content" className="report-page">
        <ReportShell localId={localId} share={share} compare={compare} />
      </main>
    </>
  );
}
