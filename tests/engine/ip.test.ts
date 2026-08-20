import { describe, expect, it } from "vitest";

import { blockedAddressReason, isBlockedAddress } from "@/lib/fetch/ip";

describe("network address classification", () => {
  it.each([
    "0.0.0.0", "10.1.2.3", "100.64.0.1", "127.0.0.1", "169.254.169.254", "172.31.0.5",
    "192.168.1.2", "198.18.0.1", "203.0.113.4", "224.0.0.1", "255.255.255.255",
    "::", "::1", "fc00::1", "fe80::1", "2001:db8::1", "2002:7f00:1::", "::ffff:127.0.0.1",
  ])("blocks %s", (address) => {
    expect(isBlockedAddress(address)).toBe(true);
  });

  it.each(["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111", "2001:4860:4860::8888"])("allows globally routable %s", (address) => {
    expect(blockedAddressReason(address)).toBeNull();
  });

  it("classifies carrier-grade NAT separately", () => {
    expect(blockedAddressReason("100.127.255.254")).toBe("carrier-grade NAT");
  });
});
