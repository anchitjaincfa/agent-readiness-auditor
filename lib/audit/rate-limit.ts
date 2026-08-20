import type { TrustedOrigin } from "@/lib/audit/trusted-origin";

export interface RateLimitDecision {
  allowed: boolean;
  retryAfter: number;
}

export interface InstanceRateLimiter {
  check(now?: number): RateLimitDecision;
}

export function createInstanceRateLimiter(options: { windowMs?: number; maxRequests?: number } = {}): InstanceRateLimiter {
  const windowMs = options.windowMs ?? 60_000;
  const maxRequests = options.maxRequests ?? 8;
  let startedAt = 0;
  let count = 0;
  return {
    check(now = Date.now()): RateLimitDecision {
      if (startedAt === 0 || now - startedAt >= windowMs || now < startedAt) {
        startedAt = now;
        count = 1;
        return { allowed: true, retryAfter: 0 };
      }
      count += 1;
      if (count <= maxRequests) return { allowed: true, retryAfter: 0 };
      return { allowed: false, retryAfter: Math.max(1, Math.ceil((windowMs - (now - startedAt)) / 1_000)) };
    },
  };
}

const sharedAuditLimiter = createInstanceRateLimiter();

export function rateLimit(now = Date.now()): RateLimitDecision {
  return sharedAuditLimiter.check(now);
}

export function hasValidBrowserOrigin(request: Request, trustedOrigin: TrustedOrigin | null): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  if (!trustedOrigin) return false;
  try {
    return new URL(origin).origin === trustedOrigin.url.origin;
  } catch {
    return false;
  }
}
