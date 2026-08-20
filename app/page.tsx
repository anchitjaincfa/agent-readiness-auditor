import { HomeClient } from "@/components/home-client";
import { SiteFooter, SiteHeader } from "@/components/site-header";

export default function HomePage() {
  return (
    <>
      <SiteHeader />
      <main id="main-content">
        <HomeClient />
      </main>
      <SiteFooter />
    </>
  );
}
