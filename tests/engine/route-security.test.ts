import { describe, expect, it } from "vitest";

import { handleAuditPost } from "@/app/api/audit/route";
import type { AuditPlan } from "@/lib/audit/execution";
import { createInstanceRateLimiter } from "@/lib/audit/rate-limit";
import { trustedOriginFromEnv } from "@/lib/audit/trusted-origin";
import { SafeFetchError } from "@/lib/fetch/errors";

const productionEnvironment = {
  NEXT_PUBLIC_SITE_URL: "https://auditor.example",
  NODE_ENV: "production",
} as const;

function requestWithJson(url: string, value: unknown, headers: Record<string, string> = {}): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(value),
  });
}

async function streamEvents(response: Response): Promise<Array<Record<string, unknown>>> {
  return (await response.text()).trim().split("\n").filter(Boolean).map((line) => JSON.parse(line) as Record<string, unknown>);
}

describe("trusted canonical route origin", () => {
  it("constructs a demo from server environment despite spoofed request URL and Host", async () => {
    let observedPlan: AuditPlan | undefined;
    const response = await handleAuditPost(
      requestWithJson("https://attacker.example/api/audit", { url: "https://evil.example/fixtures/good", demo: "good" }, {
        host: "attacker.example",
        origin: "https://auditor.example",
      }),
      {
        environment: productionEnvironment,
        limiter: createInstanceRateLimiter({ maxRequests: 100 }),
        executeAudit: async (plan) => {
          observedPlan = plan;
          throw new SafeFetchError("TIMEOUT", "test stop");
        },
      },
    );
    expect(response.status).toBe(200);
    expect(observedPlan?.targetUrl.href).toBe("https://auditor.example/fixtures/good");
    expect(observedPlan?.execution.kind).toBe("owned-fixture");
    expect(await streamEvents(response)).toHaveLength(1);
  });

  it("allows curl-style external audits without Origin or a configured demo origin", async () => {
    let observedPlan: AuditPlan | undefined;
    const response = await handleAuditPost(
      requestWithJson("https://spoofed-host.example/api/audit", { url: "https://shop.example/product" }),
      {
        environment: { NODE_ENV: "production" },
        limiter: createInstanceRateLimiter({ maxRequests: 100 }),
        executeAudit: async (plan) => {
          observedPlan = plan;
          throw new SafeFetchError("TIMEOUT", "test stop");
        },
      },
    );
    expect(response.status).toBe(200);
    expect(observedPlan?.execution.kind).toBe("inferred");
    expect(observedPlan?.targetUrl.href).toBe("https://shop.example/product");
    expect(await streamEvents(response)).toHaveLength(1);
  });

  it("fails demos safely when no canonical environment origin is available", async () => {
    const response = await handleAuditPost(
      requestWithJson("https://attacker.example/api/audit", { url: "https://attacker.example/fixtures/good", demo: "good" }),
      { environment: { NODE_ENV: "production" }, limiter: createInstanceRateLimiter({ maxRequests: 100 }) },
    );
    expect(response.status).toBe(403);
    expect(await streamEvents(response)).toEqual([
      expect.objectContaining({ type: "error", error: expect.objectContaining({ code: "FETCH_BLOCKED" }) }),
    ]);
  });

  it("rejects browser Origin against the canonical environment, not the Host", async () => {
    const response = await handleAuditPost(
      requestWithJson("https://auditor.example/api/audit", { url: "https://example.com" }, { host: "auditor.example", origin: "https://evil.example" }),
      { environment: productionEnvironment, limiter: createInstanceRateLimiter({ maxRequests: 100 }) },
    );
    expect(response.status).toBe(403);
    expect(response.headers.get("content-type")).toBe("application/x-ndjson; charset=utf-8");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("uses explicit configuration, stable production, and current preview origins", () => {
    expect(trustedOriginFromEnv({
      NEXT_PUBLIC_SITE_URL: "https://configured.example",
      VERCEL_PROJECT_PRODUCTION_URL: "production.vercel.app",
      VERCEL_URL: "preview-a.vercel.app",
      VERCEL_ENV: "preview",
      NODE_ENV: "production",
    })?.url.href).toBe("https://configured.example/");
    expect(trustedOriginFromEnv({
      VERCEL_PROJECT_PRODUCTION_URL: "production.vercel.app",
      VERCEL_URL: "production-hash.vercel.app",
      VERCEL_ENV: "production",
      NODE_ENV: "production",
    })?.url.href).toBe("https://production.vercel.app/");
    expect(trustedOriginFromEnv({
      VERCEL_PROJECT_PRODUCTION_URL: "production.vercel.app",
      VERCEL_URL: "preview-a.vercel.app",
      VERCEL_ENV: "preview",
      NODE_ENV: "production",
    })?.url.href).toBe("https://preview-a.vercel.app/");
    expect(trustedOriginFromEnv({
      VERCEL_PROJECT_PRODUCTION_URL: "production.vercel.app",
      VERCEL_ENV: "preview",
      NODE_ENV: "production",
    })).toBeNull();
    expect(trustedOriginFromEnv({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000", NODE_ENV: "production" })).toBeNull();
    expect(trustedOriginFromEnv({ NEXT_PUBLIC_SITE_URL: "http://localhost:3000", NODE_ENV: "development" })?.url.href).toBe("http://localhost:3000/");
  });

  it.each([
    {
      label: "production",
      environment: {
        VERCEL_ENV: "production",
        NODE_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "stable.vercel.app",
        VERCEL_URL: "production-hash.vercel.app",
      },
      origin: "https://stable.vercel.app",
      target: "https://stable.vercel.app/fixtures/good",
    },
    {
      label: "preview",
      environment: {
        VERCEL_ENV: "preview",
        NODE_ENV: "production",
        VERCEL_PROJECT_PRODUCTION_URL: "stable.vercel.app",
        VERCEL_URL: "preview-branch.vercel.app",
      },
      origin: "https://preview-branch.vercel.app",
      target: "https://preview-branch.vercel.app/fixtures/good",
    },
  ])("derives the $label demo and browser Origin from the selected deployment URL", async ({ environment, origin, target }) => {
    let observedPlan: AuditPlan | undefined;
    const response = await handleAuditPost(
      requestWithJson("https://spoofed.example/api/audit", { url: "ignored", demo: "good" }, { origin }),
      {
        environment,
        limiter: createInstanceRateLimiter({ maxRequests: 100 }),
        executeAudit: async (plan) => {
          observedPlan = plan;
          throw new SafeFetchError("TIMEOUT", "test stop");
        },
      },
    );
    expect(response.status).toBe(200);
    expect(observedPlan?.targetUrl.href).toBe(target);
    expect(await streamEvents(response)).toHaveLength(1);
  });

  it("rejects the stable production Origin during a preview deployment", async () => {
    const response = await handleAuditPost(
      requestWithJson("https://spoofed.example/api/audit", { url: "ignored", demo: "good" }, { origin: "https://stable.vercel.app" }),
      {
        environment: {
          VERCEL_ENV: "preview",
          NODE_ENV: "production",
          VERCEL_PROJECT_PRODUCTION_URL: "stable.vercel.app",
          VERCEL_URL: "preview-branch.vercel.app",
        },
        limiter: createInstanceRateLimiter({ maxRequests: 100 }),
      },
    );
    expect(response.status).toBe(403);
  });
});

describe("bounded request body and shared rate limit", () => {
  it("aborts the audit dependency when the response consumer disconnects", async () => {
    let observedSignal: AbortSignal | undefined;
    let markStarted!: () => void;
    let markAborted!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const aborted = new Promise<void>((resolve) => { markAborted = resolve; });
    const response = await handleAuditPost(
      requestWithJson("https://auditor.example/api/audit", { url: "https://shop.example/product" }),
      {
        environment: productionEnvironment,
        limiter: createInstanceRateLimiter({ maxRequests: 100 }),
        executeAudit: async (_plan, _emit, dependencies) => {
          observedSignal = dependencies?.signal;
          markStarted();
          return new Promise<never>((_resolve, reject) => {
            observedSignal?.addEventListener("abort", () => {
              markAborted();
              reject(observedSignal?.reason);
            }, { once: true });
          });
        },
      },
    );
    await started;
    await response.body?.cancel();
    await aborted;
    expect(observedSignal?.aborted).toBe(true);
  });

  it("rejects chunked bodies over 8192 bytes without a Content-Length header", async () => {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode("x".repeat(5_000)));
        controller.enqueue(encoder.encode("y".repeat(4_000)));
        controller.close();
      },
    });
    const request = new Request("https://auditor.example/api/audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    const response = await handleAuditPost(request, {
      environment: productionEnvironment,
      limiter: createInstanceRateLimiter({ maxRequests: 100 }),
    });
    expect(response.status).toBe(413);
    expect(await streamEvents(response)).toHaveLength(1);
  });

  it("uses one conservative instance bucket even when X-Forwarded-For is spoofed", async () => {
    const limiter = createInstanceRateLimiter({ maxRequests: 2, windowMs: 60_000 });
    const statuses: number[] = [];
    let retryAfter: string | null = null;
    for (const forwarded of ["1.1.1.1", "8.8.8.8", "203.0.113.10"]) {
      const response = await handleAuditPost(
        requestWithJson("https://auditor.example/api/audit", {}, { "x-forwarded-for": forwarded }),
        { environment: productionEnvironment, limiter },
      );
      statuses.push(response.status);
      if (response.status === 429) retryAfter = response.headers.get("retry-after");
      await response.text();
    }
    expect(statuses).toEqual([400, 400, 429]);
    expect(retryAfter).toMatch(/^\d+$/);
  });
});
