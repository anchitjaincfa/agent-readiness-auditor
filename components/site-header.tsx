import Link from "next/link";

export function SiteHeader({ compact = false }: { compact?: boolean }) {
  return (
    <header className={compact ? "site-header site-header--compact" : "site-header"}>
      <div className="site-header__inner">
        <Link className="brand" href="/" aria-label="AgentLens home">
          <span className="brand__mark" aria-hidden="true">A<span>L</span></span>
          <span>AgentLens</span>
        </Link>
        <nav className="site-nav" aria-label="Primary navigation">
          <Link href="/methodology">Methodology</Link>
          {!compact && <Link href="/#pricing">Pricing</Link>}
          <Link className="button button--small button--outline" href="/#audit">
            Run a diagnostic
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div>
        <span className="brand brand--footer">
          <span className="brand__mark" aria-hidden="true">A<span>L</span></span>
          <span>AgentLens</span>
        </span>
        <p>Evidence-first agent-readiness audits for ecommerce agencies.</p>
      </div>
      <div className="site-footer__links">
        <Link href="/methodology">Methodology</Link>
        <a href="mailto:hello@agentlens.dev">Contact</a>
        <span>© {new Date().getFullYear()} AgentLens</span>
      </div>
    </footer>
  );
}
