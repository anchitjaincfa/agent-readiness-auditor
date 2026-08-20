import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";

import { nodeTransport, type ValidatedTarget } from "@/lib/fetch/safe-fetch";

describe("real Node transport with local fixture server", () => {
  it("streams gzip decompression and enforces the decompressed byte cap", async () => {
    const server = createServer((request, response) => {
      if (request.url === "/wire") {
        response.statusCode = 200;
        response.setHeader("content-type", "application/octet-stream");
        response.end(Buffer.alloc(2_100_000, 0x77));
        return;
      }
      const content = request.url === "/large" ? "x".repeat(4_096) : "compressed fixture";
      response.statusCode = 200;
      response.setHeader("content-type", "text/plain");
      response.setHeader("content-encoding", "gzip");
      response.end(gzipSync(content));
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(0, "127.0.0.1", resolve);
    });
    const port = (server.address() as AddressInfo).port;
    const target = (path: string): ValidatedTarget => ({
      url: new URL(`http://fixture.test:${port}${path}`),
      addresses: [{ address: "127.0.0.1", family: 4 }],
      pinned: { address: "127.0.0.1", family: 4 },
    });
    try {
      const response = await nodeTransport(target("/small"), {
        method: "GET",
        headers: {},
        timeoutMs: 2_000,
        maxBodyBytes: 1_024,
      });
      expect(response.status).toBe(200);
      expect(response.headers["content-encoding"]).toBe("gzip");
      expect(Buffer.from(response.body).toString("utf8")).toBe("compressed fixture");
      expect(response.body.byteLength).toBe(Buffer.byteLength("compressed fixture"));
      await expect(nodeTransport(target("/large"), {
        method: "GET",
        headers: {},
        timeoutMs: 2_000,
        maxBodyBytes: 128,
      })).rejects.toMatchObject({
        code: "TOO_LARGE",
        message: "The decompressed response exceeded the byte limit.",
      });
      await expect(nodeTransport(target("/wire"), {
        method: "GET",
        headers: {},
        timeoutMs: 2_000,
        maxBodyBytes: 2_050_000,
      })).rejects.toMatchObject({
        code: "TOO_LARGE",
        message: "The compressed response exceeded the byte limit.",
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
