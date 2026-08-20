const LOCAL_DEVELOPMENT_ORIGIN = new URL("http://localhost:3000/");
const DNS_HOSTNAME = /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;

function validatedOrigin(raw: string | undefined, assumeHttps = false): URL | null {
  const value = raw?.trim();
  if (!value) return null;

  try {
    const url = new URL(assumeHttps && !value.includes("://") ? `https://${value}` : value);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";

    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    if (local) {
      if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    } else {
      if (url.protocol !== "https:" || url.port || !DNS_HOSTNAME.test(url.hostname)) return null;
    }

    return new URL(url.origin);
  } catch {
    return null;
  }
}

export function publicBaseUrl(): URL {
  const configured = validatedOrigin(process.env.NEXT_PUBLIC_SITE_URL);
  if (configured) return configured;

  // This Vercel value always names the production deployment, even during a preview build.
  const productionDeployment = validatedOrigin(process.env.VERCEL_PROJECT_PRODUCTION_URL, true);
  if (productionDeployment) return productionDeployment;

  // VERCEL_URL is accepted only in production, never for branch-preview metadata.
  if (process.env.VERCEL_ENV === "production") {
    const currentProductionDeployment = validatedOrigin(process.env.VERCEL_URL, true);
    if (currentProductionDeployment) return currentProductionDeployment;
  }

  return new URL(LOCAL_DEVELOPMENT_ORIGIN);
}

export function absolutePublicUrl(pathname: `/${string}`): string {
  return new URL(pathname, publicBaseUrl()).toString();
}
