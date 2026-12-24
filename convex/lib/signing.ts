// HMAC-SHA256 with Web Crypto, so it runs in the default Convex runtime.
const encoder = new TextEncoder();
export const MAX_SKEW_MS = 5 * 60 * 1000;

export async function sign(secret: string, message: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(message));
  return Array.from(new Uint8Array(mac), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function verify(secret: string, message: string, signature: string, timestamp: string, now = Date.now()) {
  const time = Number(timestamp);
  if (!Number.isFinite(time) || Math.abs(now - time) > MAX_SKEW_MS) return false;
  return safeEqual(await sign(secret, message), signature);
}
