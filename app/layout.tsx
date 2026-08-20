import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "AgentLens — Ecommerce agent-readiness audits",
    template: "%s · AgentLens",
  },
  description:
    "Evidence-first agent-readiness diagnostics for ecommerce agencies. See what AI shopping agents can understand, trust, and act on.",
  applicationName: "AgentLens",
  keywords: [
    "agent readiness",
    "ecommerce audit",
    "AI shopping agents",
    "structured data",
    "agency diagnostics",
  ],
  openGraph: {
    title: "AgentLens — See your storefront through an agent’s eyes",
    description:
      "Evidence-first agent-readiness diagnostics for ecommerce agencies.",
    type: "website",
    siteName: "AgentLens",
  },
  twitter: {
    card: "summary",
    title: "AgentLens — Ecommerce agent-readiness audits",
    description:
      "Find the evidence gaps that stop AI shopping agents from understanding and acting.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  colorScheme: "dark",
  themeColor: "#0b0d0c",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        {children}
      </body>
    </html>
  );
}
