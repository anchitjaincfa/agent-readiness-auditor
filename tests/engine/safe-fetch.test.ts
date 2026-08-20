import { describe, expect, it } from "vitest";

import { createBoundedResolver, FetchBudget, safeFetch, validatePublicUrl, type DnsResolver, type SafeTransport } from "@/lib/fetch/safe-fetch";

const publicResolver: DnsResolver = async () => [{ address: "93.184.216.34", family: 4 }];

describe("safe fetch validation", () => {
  it("rejects credentials, internal names, and mixed public/private DNS answers", async () => {
    await expect(validatePublicUrl("https://user:pass@example.com", publicResolver)).rejects.toMatchObject({ code: "INVALID_URL" });
    await expect(validatePublicUrl("http://localhost", publicResolver)).rejects.toMatchObject({ code: "PRIVATE_NETWORK" });
    await expect(validatePublicUrl("https://example.com", async () => [
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.9", family: 4 },
    ])).rejects.toMatchObject({ code: "PRIVATE_NETWORK" });
  });

  it("bounds DNS resolution inside the global deadline", async () => {
    const stalledResolver: DnsResolver = async () => new Promise(() => undefined);
    await expect(safeFetch("https://shop.example/product", new FetchBudget({ globalMs: 25 }), { resolver: stalledResolver }))
      .rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("stops an in-flight transport when its AbortSignal is canceled", async () => {
    const controller = new AbortController();
    let markStarted!: () => void;
    const started = new Promise<void>((resolve) => { markStarted = resolve; });
    const transport: SafeTransport = async (_target, init) => {
      expect(init.signal).toBe(controller.signal);
      markStarted();
      return new Promise<never>(() => undefined);
    };
    const pending = safeFetch("https://shop.example/product", new FetchBudget(), {
      resolver: publicResolver,
      transport,
      signal: controller.signal,
    });
    await started;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ code: "FETCH_BLOCKED", message: expect.stringContaining("canceled") });
  });

  it("revalidates every redirect and never calls transport for a private hop", async () => {
    const seen: string[] = [];
    const transport: SafeTransport = async (target) => {
      seen.push(target.url.href);
      return { status: 302, headers: { location: "http://127.0.0.1/secret" }, body: new Uint8Array() };
    };
    await expect(safeFetch("https://shop.example/product", new FetchBudget(), { resolver: publicResolver, transport }))
      .rejects.toMatchObject({ code: "PRIVATE_NETWORK" });
    expect(seen).toEqual(["https://shop.example/product"]);
  });

  it("pins a validated address and follows a bounded same-origin redirect using mocks", async () => {
    const seen: Array<{ url: string; address: string }> = [];
    const transport: SafeTransport = async (target) => {
      seen.push({ url: target.url.href, address: target.pinned.address });
      if (target.url.pathname === "/start") return { status: 302, headers: { location: "/product" }, body: new Uint8Array() };
      return { status: 200, headers: { "content-type": "text/html" }, body: Buffer.from("<h1>Product</h1>") };
    };
    const response = await safeFetch("https://shop.example/start", new FetchBudget(), {
      resolver: publicResolver,
      transport,
      sameOrigin: "https://shop.example",
    });
    expect(response.url).toBe("https://shop.example/product");
    expect(response.redirects).toEqual(["https://shop.example/product"]);
    expect(seen).toEqual([
      { url: "https://shop.example/start", address: "93.184.216.34" },
      { url: "https://shop.example/product", address: "93.184.216.34" },
    ]);
  });

  it("blocks a constructed traversal redirect that changes origin", async () => {
    const transport: SafeTransport = async () => ({ status: 302, headers: { location: "https://other.example/product" }, body: new Uint8Array() });
    await expect(safeFetch("https://shop.example/start", new FetchBudget(), {
      resolver: publicResolver,
      transport,
      sameOrigin: "https://shop.example",
    })).rejects.toMatchObject({ code: "FETCH_BLOCKED" });
  });

  it("separates request-budget exhaustion from the redirect ceiling", async () => {
    const transport: SafeTransport = async (target) => ({
      status: 302,
      headers: { location: `/hop-${Number(target.url.pathname.split("-").at(-1) ?? 0) + 1}` },
      body: new Uint8Array(),
    });
    await expect(safeFetch("https://shop.example/hop-0", new FetchBudget({ maxRequests: 2 }), {
      resolver: publicResolver, transport, maxRedirects: 3,
    })).rejects.toMatchObject({ code: "FETCH_BLOCKED", message: expect.stringContaining("2-request audit budget") });
    await expect(safeFetch("https://shop.example/hop-0", new FetchBudget({ maxRequests: 4 }), {
      resolver: publicResolver, transport, maxRedirects: 3,
    })).rejects.toMatchObject({ code: "FETCH_BLOCKED", message: expect.stringContaining("redirect limit") });
  });

  it("bounds outstanding resolver work without queuing more OS lookups", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const bounded = createBoundedResolver(async () => {
      await gate;
      return [{ address: "93.184.216.34", family: 4 }];
    }, 2);
    const first = bounded("one.example");
    const second = bounded("two.example");
    await expect(bounded("three.example")).rejects.toMatchObject({ code: "FETCH_BLOCKED" });
    release();
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
  });
});
