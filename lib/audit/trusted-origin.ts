const trustedOriginBrand: unique symbol = Symbol("trusted-origin");

export interface TrustedOrigin {
  readonly url: URL;
  readonly [trustedOriginBrand]: true;
}

export interface ServerEnvironment {
  NEXT_PUBLIC_SITE_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
  VERCEL_URL?: string;
  NODE_ENV?: string;
}

function parseCandidate(raw: string, source: keyof ServerEnvironment, production: boolean): URL | null {
  const withScheme = source === "NEXT_PUBLIC_SITE_URL" || raw.includes("://") ? raw : `https://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  const hostname = url.hostname.replace(/^\[/, "").replace(/\]$/, "").toLowerCase();
  const localhost = hostname === "localhost" || hostname === "127.0.0.1" || hostname === "::1";
  if (url.username || url.password || url.search || url.hash || (url.pathname !== "/" && url.pathname !== "")) return null;
  if (production && localhost) return null;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localhost && !production)) return null;
  if (url.port && !localhost) return null;
  return new URL(url.origin);
}

export function trustedOriginFromEnv(environment: ServerEnvironment = process.env): TrustedOrigin | null {
  const production = environment.NODE_ENV === "production";
  const candidates: Array<[keyof ServerEnvironment, string | undefined]> = [
    ["NEXT_PUBLIC_SITE_URL", environment.NEXT_PUBLIC_SITE_URL],
    ["VERCEL_PROJECT_PRODUCTION_URL", environment.VERCEL_PROJECT_PRODUCTION_URL],
    ["VERCEL_URL", environment.VERCEL_URL],
  ];
  for (const [source, raw] of candidates) {
    if (!raw?.trim()) continue;
    const url = parseCandidate(raw.trim(), source, production);
    if (url) {
      const trusted: TrustedOrigin = { url, [trustedOriginBrand]: true };
      return Object.freeze(trusted);
    }
  }
  return null;
}
