// server/db.ts
import postgres from "postgres";

// server/getEnv.ts
function getEnv(name) {
  const deno = globalThis.Deno;
  if (deno?.env) return deno.env.get(name);
  return process.env[name];
}

// server/db.ts
var sql = null;
function getSql(databaseUrl = getEnv("DATABASE_URL")) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }
  if (!sql) {
    sql = postgres(databaseUrl, {
      max: getEnv("VERCEL") ? 1 : 5,
      idle_timeout: 20,
      connect_timeout: 15,
      ssl: "require"
    });
  }
  return sql;
}

// server/crypto.ts
var encoder = new TextEncoder();
var decoder = new TextDecoder();
function decodeBase64(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
function encodeBase64(bytes) {
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}
async function importKey(secret) {
  const raw = decodeBase64(secret);
  if (raw.byteLength !== 32) {
    throw new Error("CREDENTIALS_ENCRYPTION_KEY must be 32 bytes, base64 encoded");
  }
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
    "decrypt"
  ]);
}
async function encryptPassword(plainText, secret) {
  const key = await importKey(secret);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoder.encode(plainText)
  );
  return {
    ciphertext: encodeBase64(new Uint8Array(cipher)),
    iv: encodeBase64(iv)
  };
}
async function decryptPassword(ciphertext, iv, secret) {
  const key = await importKey(secret);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBase64(iv) },
    key,
    decodeBase64(ciphertext)
  );
  return decoder.decode(plain);
}

// server/http.ts
function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...headers
    }
  });
}
function error(message, status) {
  return json({ error: message }, status);
}
async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
function logRequest(request, status) {
  const url = new URL(request.url);
  console.log(`${request.method} ${url.pathname} ${status}`);
}

// server/session.ts
var encoder2 = new TextEncoder();
function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
function fromBase64Url(value) {
  const padded = value.replaceAll("-", "+").replaceAll("_", "/");
  const pad = padded.length % 4 === 0 ? "" : "=".repeat(4 - padded.length % 4);
  const binary = atob(padded + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function sign(value, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder2.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, encoder2.encode(value));
  return toBase64Url(new Uint8Array(signature));
}
async function createSessionCookie(staffId, secret, secure = false) {
  const payload = toBase64Url(encoder2.encode(JSON.stringify({ staffId })));
  const signature = await sign(payload, secret);
  const secureFlag = secure ? "; Secure" : "";
  return `vault_session=${payload}.${signature}; HttpOnly; Path=/; SameSite=Lax${secureFlag}`;
}
async function readStaffIdFromCookie(cookieHeader, secret) {
  if (!cookieHeader) return null;
  const match = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith("vault_session="));
  if (!match) return null;
  const token = match.slice("vault_session=".length);
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = await sign(payload, secret);
  if (expected !== signature) return null;
  try {
    const json2 = new TextDecoder().decode(fromBase64Url(payload));
    const data = JSON.parse(json2);
    return data.staffId || null;
  } catch {
    return null;
  }
}
function clearSessionCookie(secure = false) {
  const secureFlag = secure ? "; Secure" : "";
  return `vault_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureFlag}`;
}

// server/app.ts
function toSummary(row) {
  return {
    id: row.id,
    firmClientId: row.firm_client_id,
    portalName: row.portal_name,
    loginUrl: row.login_url,
    username: row.username
  };
}
async function getStaff(staffId) {
  if (!staffId) return null;
  const sql2 = getSql();
  const rows = await sql2`
    SELECT id, firm_id, name, email, can_manage_credentials
    FROM staff
    WHERE id = ${staffId}
  `;
  return rows[0] || null;
}
async function getClientForStaff(clientId, staff) {
  const sql2 = getSql();
  const rows = await sql2`
    SELECT id, firm_id, name
    FROM firm_clients
    WHERE id = ${clientId}
  `;
  const client = rows[0];
  if (!client) return { client: null, allowed: false };
  return { client, allowed: client.firm_id === staff.firm_id };
}
async function getCredentialForStaff(credentialId, staff) {
  const sql2 = getSql();
  const rows = await sql2`
    SELECT
      credentials.id,
      credentials.firm_client_id,
      credentials.portal_name,
      credentials.login_url,
      credentials.username,
      credentials.password_ciphertext,
      credentials.password_iv,
      firm_clients.firm_id
    FROM credentials
    JOIN firm_clients ON firm_clients.id = credentials.firm_client_id
    WHERE credentials.id = ${credentialId}
  `;
  const row = rows[0];
  if (!row) return { credential: null, allowed: false };
  return { credential: row, allowed: row.firm_id === staff.firm_id };
}
function isNonEmpty(value) {
  return typeof value === "string" && value.trim().length > 0;
}
async function handleRequest(request, options) {
  const url = new URL(request.url);
  const { pathname } = url;
  if (request.method === "GET" && pathname === "/api/health") {
    const sql2 = getSql();
    await sql2`SELECT 1`;
    const response = json({ ok: true });
    logRequest(request, response.status);
    return response;
  }
  if (request.method === "GET" && pathname === "/api/staff") {
    const sql2 = getSql();
    const staff2 = await sql2`
      SELECT staff.id, staff.name, staff.email, staff.can_manage_credentials, firms.name AS firm_name
      FROM staff
      JOIN firms ON firms.id = staff.firm_id
      ORDER BY firms.name, staff.name
    `;
    const response = json({
      staff: staff2.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        firmName: row.firm_name,
        canManageCredentials: row.can_manage_credentials
      }))
    });
    logRequest(request, response.status);
    return response;
  }
  if (request.method === "POST" && pathname === "/api/session") {
    const body = await readJson(request);
    const staffId2 = body && typeof body.staffId === "string" ? body.staffId : "";
    const staff2 = await getStaff(staffId2);
    if (!staff2) {
      const response2 = error("Select a valid demo staff member.", 400);
      logRequest(request, response2.status);
      return response2;
    }
    const cookie = await createSessionCookie(
      staff2.id,
      options.sessionSecret,
      url.protocol === "https:"
    );
    const response = json({
      staff: {
        id: staff2.id,
        name: staff2.name,
        email: staff2.email,
        firmId: staff2.firm_id,
        canManageCredentials: staff2.can_manage_credentials
      }
    }, 200, { "set-cookie": cookie });
    logRequest(request, response.status);
    return response;
  }
  if (request.method === "DELETE" && pathname === "/api/session") {
    const response = json({ ok: true }, 200, {
      "set-cookie": clearSessionCookie(url.protocol === "https:")
    });
    logRequest(request, response.status);
    return response;
  }
  const staffId = await readStaffIdFromCookie(
    request.headers.get("cookie"),
    options.sessionSecret
  );
  const staff = await getStaff(staffId);
  if (pathname.startsWith("/api/")) {
    if (!staff) {
      const response2 = error("Sign in with a demo staff identity first.", 401);
      logRequest(request, response2.status);
      return response2;
    }
    if (request.method === "GET" && pathname === "/api/me") {
      const sql2 = getSql();
      const firms = await sql2`SELECT id, name FROM firms WHERE id = ${staff.firm_id}`;
      const response2 = json({
        staff: {
          id: staff.id,
          name: staff.name,
          email: staff.email,
          firmId: staff.firm_id,
          canManageCredentials: staff.can_manage_credentials
        },
        firm: firms[0] ? { id: firms[0].id, name: firms[0].name } : null
      });
      logRequest(request, response2.status);
      return response2;
    }
    if (request.method === "GET" && pathname === "/api/clients") {
      const sql2 = getSql();
      const clients = await sql2`
        SELECT id, firm_id, name
        FROM firm_clients
        WHERE firm_id = ${staff.firm_id}
        ORDER BY name
      `;
      const response2 = json({
        clients: clients.map((client) => ({
          id: client.id,
          firmId: client.firm_id,
          name: client.name
        }))
      });
      logRequest(request, response2.status);
      return response2;
    }
    const clientMatch = pathname.match(/^\/api\/clients\/([^/]+)$/);
    if (request.method === "GET" && clientMatch) {
      const access = await getClientForStaff(clientMatch[1], staff);
      if (!access.client) {
        const response3 = error("Client not found.", 404);
        logRequest(request, response3.status);
        return response3;
      }
      if (!access.allowed) {
        const response3 = error("You do not have access to this client.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const response2 = json({
        client: {
          id: access.client.id,
          firmId: access.client.firm_id,
          name: access.client.name
        }
      });
      logRequest(request, response2.status);
      return response2;
    }
    const listMatch = pathname.match(/^\/api\/clients\/([^/]+)\/credentials$/);
    if (listMatch && request.method === "GET") {
      if (!staff.can_manage_credentials) {
        const response3 = error("You do not have permission to view credentials.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const access = await getClientForStaff(listMatch[1], staff);
      if (!access.client) {
        const response3 = error("Client not found.", 404);
        logRequest(request, response3.status);
        return response3;
      }
      if (!access.allowed) {
        const response3 = error("You do not have access to this client.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const sql2 = getSql();
      const rows = await sql2`
        SELECT id, firm_client_id, portal_name, login_url, username,
               password_ciphertext, password_iv
        FROM credentials
        WHERE firm_client_id = ${access.client.id}
        ORDER BY portal_name
      `;
      const response2 = json({ credentials: rows.map(toSummary) });
      logRequest(request, response2.status);
      return response2;
    }
    if (listMatch && request.method === "POST") {
      if (!staff.can_manage_credentials) {
        const response3 = error("You do not have permission to change credentials.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const access = await getClientForStaff(listMatch[1], staff);
      if (!access.client || !access.allowed) {
        const response3 = error(
          access.client ? "You do not have access to this client." : "Client not found.",
          access.client ? 403 : 404
        );
        logRequest(request, response3.status);
        return response3;
      }
      const body = await readJson(request);
      if (!body || !isNonEmpty(body.portalName) || !isNonEmpty(body.loginUrl) || !isNonEmpty(body.username) || !isNonEmpty(body.password)) {
        const response3 = error("Portal name, URL, username and password are required.", 400);
        logRequest(request, response3.status);
        return response3;
      }
      const encrypted = await encryptPassword(body.password.trim(), options.encryptionKey);
      const sql2 = getSql();
      const inserted = await sql2`
        INSERT INTO credentials (
          firm_client_id, portal_name, login_url, username,
          password_ciphertext, password_iv
        ) VALUES (
          ${access.client.id},
          ${body.portalName.trim()},
          ${body.loginUrl.trim()},
          ${body.username.trim()},
          ${encrypted.ciphertext},
          ${encrypted.iv}
        )
        RETURNING id, firm_client_id, portal_name, login_url, username,
                  password_ciphertext, password_iv
      `;
      const response2 = json({ credential: toSummary(inserted[0]) }, 201);
      logRequest(request, response2.status);
      return response2;
    }
    const credentialMatch = pathname.match(/^\/api\/credentials\/([^/]+)$/);
    if (credentialMatch && request.method === "PATCH") {
      if (!staff.can_manage_credentials) {
        const response3 = error("You do not have permission to change credentials.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const found = await getCredentialForStaff(credentialMatch[1], staff);
      if (!found.credential) {
        const response3 = error("Credential not found.", 404);
        logRequest(request, response3.status);
        return response3;
      }
      if (!found.allowed) {
        const response3 = error("You do not have access to this credential.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const body = await readJson(request);
      if (!body) {
        const response3 = error("Send the fields you want to update.", 400);
        logRequest(request, response3.status);
        return response3;
      }
      const portalName = isNonEmpty(body.portalName) ? body.portalName.trim() : found.credential.portal_name;
      const loginUrl = isNonEmpty(body.loginUrl) ? body.loginUrl.trim() : found.credential.login_url;
      const username = isNonEmpty(body.username) ? body.username.trim() : found.credential.username;
      let ciphertext = found.credential.password_ciphertext;
      let iv = found.credential.password_iv;
      if (typeof body.password === "string" && body.password.trim()) {
        const encrypted = await encryptPassword(body.password.trim(), options.encryptionKey);
        ciphertext = encrypted.ciphertext;
        iv = encrypted.iv;
      }
      const sql2 = getSql();
      const updated = await sql2`
        UPDATE credentials
        SET portal_name = ${portalName},
            login_url = ${loginUrl},
            username = ${username},
            password_ciphertext = ${ciphertext},
            password_iv = ${iv},
            updated_at = now()
        WHERE id = ${found.credential.id}
        RETURNING id, firm_client_id, portal_name, login_url, username,
                  password_ciphertext, password_iv
      `;
      const response2 = json({ credential: toSummary(updated[0]) });
      logRequest(request, response2.status);
      return response2;
    }
    if (credentialMatch && request.method === "DELETE") {
      if (!staff.can_manage_credentials) {
        const response3 = error("You do not have permission to change credentials.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const found = await getCredentialForStaff(credentialMatch[1], staff);
      if (!found.credential) {
        const response3 = error("Credential not found.", 404);
        logRequest(request, response3.status);
        return response3;
      }
      if (!found.allowed) {
        const response3 = error("You do not have access to this credential.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const sql2 = getSql();
      await sql2`DELETE FROM credentials WHERE id = ${found.credential.id}`;
      const response2 = json({ ok: true });
      logRequest(request, response2.status);
      return response2;
    }
    const revealMatch = pathname.match(/^\/api\/credentials\/([^/]+)\/reveal$/);
    if (revealMatch && request.method === "POST") {
      if (!staff.can_manage_credentials) {
        const response3 = error("You do not have permission to view credentials.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const found = await getCredentialForStaff(revealMatch[1], staff);
      if (!found.credential) {
        const response3 = error("Credential not found.", 404);
        logRequest(request, response3.status);
        return response3;
      }
      if (!found.allowed) {
        const response3 = error("You do not have access to this credential.", 403);
        logRequest(request, response3.status);
        return response3;
      }
      const password = await decryptPassword(
        found.credential.password_ciphertext,
        found.credential.password_iv,
        options.encryptionKey
      );
      const response2 = json({ password });
      logRequest(request, response2.status);
      return response2;
    }
    const response = error("Not found.", 404);
    logRequest(request, response.status);
    return response;
  }
  if (options.serveWeb) {
    return serveStatic(pathname);
  }
  return error("Not found.", 404);
}
async function serveStatic(pathname) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = `web/dist${safePath}`;
  try {
    const file = await Deno.readFile(filePath);
    return new Response(file, {
      headers: { "content-type": contentType(filePath) }
    });
  } catch {
    try {
      const index = await Deno.readFile("web/dist/index.html");
      return new Response(index, {
        headers: { "content-type": "text/html; charset=utf-8" }
      });
    } catch {
      return error("Frontend build not found. Run npm run build first.", 500);
    }
  }
}
function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}

// server/vercel.ts
var vercel_default = {
  fetch(request) {
    return handleRequest(request, {
      encryptionKey: getEnv("CREDENTIALS_ENCRYPTION_KEY") || "",
      sessionSecret: getEnv("SESSION_SECRET") || "",
      serveWeb: false
    });
  }
};
export {
  vercel_default as default
};
