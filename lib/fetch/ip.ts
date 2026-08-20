import { isIP } from "node:net";

const BLOCKED_V4: ReadonlyArray<readonly [number, number, string]> = [
  [0x00000000, 8, "current network"],
  [0x0a000000, 8, "private"],
  [0x64400000, 10, "carrier-grade NAT"],
  [0x7f000000, 8, "loopback"],
  [0xa9fe0000, 16, "link-local"],
  [0xac100000, 12, "private"],
  [0xc0000000, 24, "IETF reserved"],
  [0xc0000200, 24, "documentation"],
  [0xc0586300, 24, "deprecated relay"],
  [0xc0a80000, 16, "private"],
  [0xc6120000, 15, "benchmarking"],
  [0xc6336400, 24, "documentation"],
  [0xcb007100, 24, "documentation"],
  [0xe0000000, 4, "multicast"],
  [0xf0000000, 4, "reserved"],
];

function ipv4Number(value: string): number | null {
  const parts = value.split(".");
  if (parts.length !== 4) return null;
  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    result = (result * 256 + octet) >>> 0;
  }
  return result;
}

function matchesV4Prefix(value: number, base: number, bits: number): boolean {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (base & mask);
}

export function blockedIpv4Reason(address: string): string | null {
  const value = ipv4Number(address);
  if (value === null) return "invalid IPv4 address";
  for (const [base, bits, reason] of BLOCKED_V4) {
    if (matchesV4Prefix(value, base, bits)) return reason;
  }
  return null;
}

function parseIpv6(address: string): Uint8Array | null {
  const withoutZone = address.split("%", 1)[0].toLowerCase();
  if (!withoutZone || withoutZone.includes(":::")) return null;
  let normalized = withoutZone;
  const lastColon = normalized.lastIndexOf(":");
  const tail = normalized.slice(lastColon + 1);
  if (tail.includes(".")) {
    const v4 = ipv4Number(tail);
    if (v4 === null) return null;
    normalized = `${normalized.slice(0, lastColon)}:${((v4 >>> 16) & 0xffff).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }
  const halves = normalized.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const words = [...left, ...Array.from({ length: Math.max(0, missing) }, () => "0"), ...right];
  if (words.length !== 8 || words.some((word) => !/^[0-9a-f]{1,4}$/.test(word))) return null;
  const bytes = new Uint8Array(16);
  words.forEach((word, index) => {
    const value = Number.parseInt(word, 16);
    bytes[index * 2] = value >>> 8;
    bytes[index * 2 + 1] = value & 0xff;
  });
  return bytes;
}

function hasPrefix(bytes: Uint8Array, prefix: readonly number[], bits: number): boolean {
  for (let bit = 0; bit < bits; bit += 1) {
    const byteIndex = Math.floor(bit / 8);
    const shift = 7 - (bit % 8);
    if (((bytes[byteIndex] >>> shift) & 1) !== ((prefix[byteIndex] >>> shift) & 1)) return false;
  }
  return true;
}

export function blockedIpv6Reason(address: string): string | null {
  const bytes = parseIpv6(address);
  if (!bytes) return "invalid IPv6 address";
  const mapped = bytes.slice(0, 10).every((byte) => byte === 0) && bytes[10] === 0xff && bytes[11] === 0xff;
  if (mapped) return blockedIpv4Reason(`${bytes[12]}.${bytes[13]}.${bytes[14]}.${bytes[15]}`) ?? null;
  if (bytes.every((byte) => byte === 0)) return "unspecified";
  if (bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1) return "loopback";
  if (hasPrefix(bytes, [0xfc], 7)) return "unique-local";
  if (hasPrefix(bytes, [0xfe, 0x80], 10)) return "link-local";
  if (hasPrefix(bytes, [0xff], 8)) return "multicast";
  if (hasPrefix(bytes, [0x20, 0x01, 0x0d, 0xb8], 32)) return "documentation";
  if (hasPrefix(bytes, [0x20, 0x01, 0x00], 23)) return "IETF reserved";
  if (hasPrefix(bytes, [0x20, 0x02], 16)) return "6to4 transition";
  if (hasPrefix(bytes, [0x00, 0x64, 0xff, 0x9b], 32)) return "translation prefix";
  if (hasPrefix(bytes, [0x01, 0x00], 64)) return "discard-only";
  if (!hasPrefix(bytes, [0x20], 3)) return "non-global IPv6";
  return null;
}

export function blockedAddressReason(address: string): string | null {
  const family = isIP(address.split("%", 1)[0]);
  if (family === 4) return blockedIpv4Reason(address);
  if (family === 6) return blockedIpv6Reason(address);
  return "invalid IP address";
}

export function isBlockedAddress(address: string): boolean {
  return blockedAddressReason(address) !== null;
}

export function isForbiddenHostname(hostname: string): boolean {
  const value = hostname.toLowerCase().replace(/\.$/, "");
  return (
    value === "localhost" ||
    value.endsWith(".localhost") ||
    value.endsWith(".local") ||
    value.endsWith(".internal") ||
    value.endsWith(".home.arpa")
  );
}
