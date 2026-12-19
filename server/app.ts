import { getSql } from "./db.ts";
import { decryptPassword, encryptPassword } from "./crypto.ts";
import { error, json, logRequest, readJson } from "./http.ts";
import {
  clearSessionCookie,
  createSessionCookie,
  readStaffIdFromCookie,
} from "./session.ts";

type StaffRow = {
  id: string;
  firm_id: string;
  name: string;
  email: string;
  can_manage_credentials: boolean;
};

type ClientRow = {
  id: string;
  firm_id: string;
  name: string;
};

type CredentialRow = {
  id: string;
  firm_client_id: string;
  portal_name: string;
  login_url: string;
  username: string;
  password_ciphertext: string;
  password_iv: string;
};

function toSummary(row: CredentialRow) {
  return {
    id: row.id,
    firmClientId: row.firm_client_id,
    portalName: row.portal_name,
    loginUrl: row.login_url,
    username: row.username,
  };
}

async function getStaff(staffId: string | null) {
  if (!staffId) return null;
  const sql = getSql();
  const rows = await sql<StaffRow[]>`
    SELECT id, firm_id, name, email, can_manage_credentials
    FROM staff
    WHERE id = ${staffId}
  `;
  return rows[0] || null;
}

async function getClientForStaff(clientId: string, staff: StaffRow) {
  const sql = getSql();
  const rows = await sql<ClientRow[]>`
    SELECT id, firm_id, name
    FROM firm_clients
    WHERE id = ${clientId}
  `;
  const client = rows[0];
  if (!client) return { client: null, allowed: false };
  return { client, allowed: client.firm_id === staff.firm_id };
}

async function getCredentialForStaff(credentialId: string, staff: StaffRow) {
  const sql = getSql();
  const rows = await sql<(CredentialRow & { firm_id: string })[]>`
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

function isNonEmpty(value: unknown) {
  return typeof value === "string" && value.trim().length > 0;
}

export async function handleRequest(
  request: Request,
  options: { encryptionKey: string; sessionSecret: string; serveWeb?: boolean },
) {
  const url = new URL(request.url);
  const { pathname } = url;

  if (request.method === "GET" && pathname === "/api/health") {
    const sql = getSql();
    await sql`SELECT 1`;
    const response = json({ ok: true });
    logRequest(request, response.status);
    return response;
  }

  if (request.method === "GET" && pathname === "/api/staff") {
    const sql = getSql();
    const staff = await sql`
      SELECT staff.id, staff.name, staff.email, staff.can_manage_credentials, firms.name AS firm_name
      FROM staff
      JOIN firms ON firms.id = staff.firm_id
      ORDER BY firms.name, staff.name
    `;
    const response = json({
      staff: staff.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        firmName: row.firm_name,
        canManageCredentials: row.can_manage_credentials,
      })),
    });
    logRequest(request, response.status);
    return response;
  }

  if (request.method === "POST" && pathname === "/api/session") {
    const body = await readJson(request);
    const staffId = body && typeof body.staffId === "string" ? body.staffId : "";
    const staff = await getStaff(staffId);
    if (!staff) {
      const response = error("Select a valid demo staff member.", 400);
      logRequest(request, response.status);
      return response;
    }

    const cookie = await createSessionCookie(
      staff.id,
      options.sessionSecret,
      url.protocol === "https:",
    );
    const response = json({
      staff: {
        id: staff.id,
        name: staff.name,
        email: staff.email,
        firmId: staff.firm_id,
        canManageCredentials: staff.can_manage_credentials,
      },
    }, 200, { "set-cookie": cookie });
    logRequest(request, response.status);
    return response;
  }

  if (request.method === "DELETE" && pathname === "/api/session") {
    const response = json({ ok: true }, 200, {
      "set-cookie": clearSessionCookie(url.protocol === "https:"),
    });
    logRequest(request, response.status);
    return response;
  }

  const staffId = await readStaffIdFromCookie(
    request.headers.get("cookie"),
    options.sessionSecret,
  );
  const staff = await getStaff(staffId);

  if (pathname.startsWith("/api/")) {
    if (!staff) {
      const response = error("Sign in with a demo staff identity first.", 401);
      logRequest(request, response.status);
      return response;
    }

    if (request.method === "GET" && pathname === "/api/me") {
      const sql = getSql();
      const firms = await sql`SELECT id, name FROM firms WHERE id = ${staff.firm_id}`;
      const response = json({
        staff: {
          id: staff.id,
          name: staff.name,
          email: staff.email,
          firmId: staff.firm_id,
          canManageCredentials: staff.can_manage_credentials,
        },
        firm: firms[0] ? { id: firms[0].id, name: firms[0].name } : null,
      });
      logRequest(request, response.status);
      return response;
    }

    if (request.method === "GET" && pathname === "/api/clients") {
      const sql = getSql();
      const clients = await sql<ClientRow[]>`
        SELECT id, firm_id, name
        FROM firm_clients
        WHERE firm_id = ${staff.firm_id}
        ORDER BY name
      `;
      const response = json({
        clients: clients.map((client) => ({
          id: client.id,
          firmId: client.firm_id,
          name: client.name,
        })),
      });
      logRequest(request, response.status);
      return response;
    }

    const clientMatch = pathname.match(/^\/api\/clients\/([^/]+)$/);
    if (request.method === "GET" && clientMatch) {
      const access = await getClientForStaff(clientMatch[1], staff);
      if (!access.client) {
        const response = error("Client not found.", 404);
        logRequest(request, response.status);
        return response;
      }
      if (!access.allowed) {
        const response = error("You do not have access to this client.", 403);
        logRequest(request, response.status);
        return response;
      }
      const response = json({
        client: {
          id: access.client.id,
          firmId: access.client.firm_id,
          name: access.client.name,
        },
      });
      logRequest(request, response.status);
      return response;
    }

    const listMatch = pathname.match(/^\/api\/clients\/([^/]+)\/credentials$/);
    if (listMatch && request.method === "GET") {
      if (!staff.can_manage_credentials) {
        const response = error("You do not have permission to view credentials.", 403);
        logRequest(request, response.status);
        return response;
      }

      const access = await getClientForStaff(listMatch[1], staff);
      if (!access.client) {
        const response = error("Client not found.", 404);
        logRequest(request, response.status);
        return response;
      }
      if (!access.allowed) {
        const response = error("You do not have access to this client.", 403);
        logRequest(request, response.status);
        return response;
      }

      const sql = getSql();
      const rows = await sql<CredentialRow[]>`
        SELECT id, firm_client_id, portal_name, login_url, username,
               password_ciphertext, password_iv
        FROM credentials
        WHERE firm_client_id = ${access.client.id}
        ORDER BY portal_name
      `;
      const response = json({ credentials: rows.map(toSummary) });
      logRequest(request, response.status);
      return response;
    }

    if (listMatch && request.method === "POST") {
      if (!staff.can_manage_credentials) {
        const response = error("You do not have permission to change credentials.", 403);
        logRequest(request, response.status);
        return response;
      }

      const access = await getClientForStaff(listMatch[1], staff);
      if (!access.client || !access.allowed) {
        const response = error(
          access.client ? "You do not have access to this client." : "Client not found.",
          access.client ? 403 : 404,
        );
        logRequest(request, response.status);
        return response;
      }

      const body = await readJson(request);
      if (
        !body ||
        !isNonEmpty(body.portalName) ||
        !isNonEmpty(body.loginUrl) ||
        !isNonEmpty(body.username) ||
        !isNonEmpty(body.password)
      ) {
        const response = error("Portal name, URL, username and password are required.", 400);
        logRequest(request, response.status);
        return response;
      }

      const encrypted = await encryptPassword(body.password.trim(), options.encryptionKey);
      const sql = getSql();
      const inserted = await sql<CredentialRow[]>`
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
      const response = json({ credential: toSummary(inserted[0]) }, 201);
      logRequest(request, response.status);
      return response;
    }

    const credentialMatch = pathname.match(/^\/api\/credentials\/([^/]+)$/);
    if (credentialMatch && request.method === "PATCH") {
      if (!staff.can_manage_credentials) {
        const response = error("You do not have permission to change credentials.", 403);
        logRequest(request, response.status);
        return response;
      }

      const found = await getCredentialForStaff(credentialMatch[1], staff);
      if (!found.credential) {
        const response = error("Credential not found.", 404);
        logRequest(request, response.status);
        return response;
      }
      if (!found.allowed) {
        const response = error("You do not have access to this credential.", 403);
        logRequest(request, response.status);
        return response;
      }

      const body = await readJson(request);
      if (!body) {
        const response = error("Send the fields you want to update.", 400);
        logRequest(request, response.status);
        return response;
      }

      const portalName = isNonEmpty(body.portalName)
        ? body.portalName.trim()
        : found.credential.portal_name;
      const loginUrl = isNonEmpty(body.loginUrl)
        ? body.loginUrl.trim()
        : found.credential.login_url;
      const username = isNonEmpty(body.username)
        ? body.username.trim()
        : found.credential.username;

      let ciphertext = found.credential.password_ciphertext;
      let iv = found.credential.password_iv;
      if (typeof body.password === "string" && body.password.trim()) {
        const encrypted = await encryptPassword(body.password.trim(), options.encryptionKey);
        ciphertext = encrypted.ciphertext;
        iv = encrypted.iv;
      }

      const sql = getSql();
      const updated = await sql<CredentialRow[]>`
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
      const response = json({ credential: toSummary(updated[0]) });
      logRequest(request, response.status);
      return response;
    }

    if (credentialMatch && request.method === "DELETE") {
      if (!staff.can_manage_credentials) {
        const response = error("You do not have permission to change credentials.", 403);
        logRequest(request, response.status);
        return response;
      }

      const found = await getCredentialForStaff(credentialMatch[1], staff);
      if (!found.credential) {
        const response = error("Credential not found.", 404);
        logRequest(request, response.status);
        return response;
      }
      if (!found.allowed) {
        const response = error("You do not have access to this credential.", 403);
        logRequest(request, response.status);
        return response;
      }

      const sql = getSql();
      await sql`DELETE FROM credentials WHERE id = ${found.credential.id}`;
      const response = json({ ok: true });
      logRequest(request, response.status);
      return response;
    }

    const revealMatch = pathname.match(/^\/api\/credentials\/([^/]+)\/reveal$/);
    if (revealMatch && request.method === "POST") {
      if (!staff.can_manage_credentials) {
        const response = error("You do not have permission to view credentials.", 403);
        logRequest(request, response.status);
        return response;
      }

      const found = await getCredentialForStaff(revealMatch[1], staff);
      if (!found.credential) {
        const response = error("Credential not found.", 404);
        logRequest(request, response.status);
        return response;
      }
      if (!found.allowed) {
        const response = error("You do not have access to this credential.", 403);
        logRequest(request, response.status);
        return response;
      }

      const password = await decryptPassword(
        found.credential.password_ciphertext,
        found.credential.password_iv,
        options.encryptionKey,
      );
      const response = json({ password });
      logRequest(request, response.status);
      return response;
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

async function serveStatic(pathname: string) {
  const safePath = pathname === "/" ? "/index.html" : pathname;
  const filePath = `web/dist${safePath}`;

  try {
    const file = await Deno.readFile(filePath);
    return new Response(file, {
      headers: { "content-type": contentType(filePath) },
    });
  } catch {
    try {
      const index = await Deno.readFile("web/dist/index.html");
      return new Response(index, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    } catch {
      return error("Frontend build not found. Run npm run build first.", 500);
    }
  }
}

function contentType(filePath: string) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".json")) return "application/json";
  return "application/octet-stream";
}
