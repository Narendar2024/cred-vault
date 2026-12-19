const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

function fromBase64Url(value: string) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - (padded.length % 4));
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sign(value: string, secret: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return toBase64Url(new Uint8Array(signature));
}

export async function createSessionCookie(
  staffId: string,
  secret: string,
  secure = false,
) {
  const payload = toBase64Url(encoder.encode(JSON.stringify({ staffId })));
  const signature = await sign(payload, secret);
  const secureFlag = secure ? "; Secure" : "";
  return `vault_session=${payload}.${signature}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`;
}

export async function readStaffIdFromCookie(
  cookieHeader: string | null,
  secret: string,
) {
  if (!cookieHeader) return null;

  const match = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("vault_session="));

  if (!match) return null;

  const token = match.slice("vault_session=".length);
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;

  const expected = await sign(payload, secret);
  if (expected !== signature) return null;

  try {
    const json = new TextDecoder().decode(fromBase64Url(payload));
    const data = JSON.parse(json) as { staffId?: string };
    return data.staffId || null;
  } catch {
    return null;
  }
}

export function clearSessionCookie(secure = false) {
  const secureFlag = secure ? "; Secure" : "";
  return `vault_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureFlag}`;
}
