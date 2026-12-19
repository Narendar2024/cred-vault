import { handleRequest } from "./app.ts";
import { loadEnvFile } from "./loadEnv.ts";
import { closeSql } from "./db.ts";
import { getEnv } from "./getEnv.ts";

await loadEnvFile();

const encryptionKey = getEnv("CREDENTIALS_ENCRYPTION_KEY") || "";
const sessionSecret = getEnv("SESSION_SECRET") || "test-session-secret";
const hasDatabase = Boolean(getEnv("DATABASE_URL") && encryptionKey);

const PRIYA = "3a91c0e2-7d44-4f18-8b21-6c5d9a0e2001";
const ARJUN = "3a91c0e2-7d44-4f18-8b21-6c5d9a0e2002";
const KAVYA = "3a91c0e2-7d44-4f18-8b21-6c5d9a0e2003";
const HARBOR = "c41e77b0-2a19-4f55-91d0-7e8c3b4a3001";
const LOTUS = "c41e77b0-2a19-4f55-91d0-7e8c3b4a3002";
const CEDAR = "c41e77b0-2a19-4f55-91d0-7e8c3b4a3003";
const HARBOR_GST = "d91b20aa-6c14-4d77-8f30-1a2b3c4d4001";
const CEDAR_CREDENTIAL = "d91b20aa-6c14-4d77-8f30-1a2b3c4d4003";

async function call(path: string, init: RequestInit = {}) {
  return handleRequest(new Request(`http://localhost${path}`, init), {
    encryptionKey,
    sessionSecret,
  });
}

async function signIn(staffId: string) {
  const response = await call("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ staffId }),
  });
  const cookie = response.headers.get("set-cookie") || "";
  return cookie.split(";")[0];
}

Deno.test({
  name: "list responses omit passwords",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(PRIYA);
    const response = await call(`/api/clients/${HARBOR}/credentials`, {
      headers: { cookie },
    });
    const body = await response.json();

    if (response.status !== 200) {
      throw new Error(`Expected 200, got ${response.status}`);
    }
    if (!Array.isArray(body.credentials) || body.credentials.length === 0) {
      throw new Error("Expected seeded credentials");
    }

    for (const credential of body.credentials) {
      if ("password" in credential || "passwordCiphertext" in credential) {
        throw new Error("List response included a password field");
      }
    }

    const raw = JSON.stringify(body);
    if (raw.includes("HarborGst-Demo-19") || raw.includes("password_ciphertext")) {
      throw new Error("List response leaked password material");
    }
  },
});

Deno.test({
  name: "staff cannot read another firm's credential",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(PRIYA);
    const response = await call(`/api/credentials/${CEDAR_CREDENTIAL}/reveal`, {
      method: "POST",
      headers: { cookie },
    });

    if (response.status !== 403) {
      throw new Error(`Expected 403, got ${response.status}`);
    }
  },
});

Deno.test({
  name: "authorized reveal returns the password",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(KAVYA);
    const response = await call(`/api/credentials/${CEDAR_CREDENTIAL}/reveal`, {
      method: "POST",
      headers: { cookie },
    });
    const body = await response.json();

    if (response.status !== 200) {
      throw new Error(`Expected 200, got ${response.status}`);
    }
    if (body.password !== "CedarMca-Demo-19") {
      throw new Error("Reveal did not return the stored password");
    }
  },
});

Deno.test({
  name: "staff without credential permission is denied",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(ARJUN);
    const response = await call(`/api/clients/${HARBOR}/credentials`, {
      headers: { cookie },
    });

    if (response.status !== 403) {
      throw new Error(`Expected 403, got ${response.status}`);
    }
  },
});

Deno.test({
  name: "blank password on update keeps the current password",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(PRIYA);
    const update = await call(`/api/credentials/${HARBOR_GST}`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        portalName: "GST portal",
        loginUrl: "https://gst.example.test",
        username: "harbor.gst",
        password: "",
      }),
    });
    const updated = await update.json();
    if (update.status !== 200) {
      throw new Error(`Expected 200, got ${update.status}`);
    }
    if ("password" in updated.credential) {
      throw new Error("Update response included a password");
    }

    const reveal = await call(`/api/credentials/${HARBOR_GST}/reveal`, {
      method: "POST",
      headers: { cookie },
    });
    const body = await reveal.json();
    if (body.password !== "HarborGst-Demo-19") {
      throw new Error("Blank edit changed the stored password");
    }
  },
});

Deno.test({
  name: "create returns a summary without the password",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(PRIYA);
    const created = await call(`/api/clients/${LOTUS}/credentials`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        portalName: "Restart check",
        loginUrl: "https://restart.example.test",
        username: "lotus.restart",
        password: "LotusRestart-Demo-19",
      }),
    });
    const body = await created.json();

    if (created.status !== 201) {
      throw new Error(`Expected 201, got ${created.status}`);
    }
    if ("password" in body.credential) {
      throw new Error("Create response included a password");
    }

    const listed = await call(`/api/clients/${LOTUS}/credentials`, {
      headers: { cookie },
    });
    const listBody = await listed.json();
    const saved = listBody.credentials.find((item: { id: string }) => item.id === body.credential.id);
    if (!saved) {
      throw new Error("Saved credential was missing from the list");
    }

    const removed = await call(`/api/credentials/${body.credential.id}`, {
      method: "DELETE",
      headers: { cookie },
    });
    if (removed.status !== 200) {
      throw new Error("Could not clean up the created credential");
    }
  },
});

Deno.test({
  name: "staff cannot change another firm's credential",
  ignore: !hasDatabase,
  async fn() {
    const cookie = await signIn(PRIYA);
    const update = await call(`/api/credentials/${CEDAR_CREDENTIAL}`, {
      method: "PATCH",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({ username: "should-not-change" }),
    });
    if (update.status !== 403) {
      throw new Error(`Expected 403 for update, got ${update.status}`);
    }

    const removed = await call(`/api/credentials/${CEDAR_CREDENTIAL}`, {
      method: "DELETE",
      headers: { cookie },
    });
    if (removed.status !== 403) {
      throw new Error(`Expected 403 for delete, got ${removed.status}`);
    }

    const created = await call(`/api/clients/${CEDAR}/credentials`, {
      method: "POST",
      headers: { cookie, "content-type": "application/json" },
      body: JSON.stringify({
        portalName: "Blocked portal",
        loginUrl: "https://blocked.example.test",
        username: "blocked.user",
        password: "Blocked-Demo-19",
      }),
    });
    if (created.status !== 403) {
      throw new Error(`Expected 403 for create, got ${created.status}`);
    }
  },
});

Deno.test({
  name: "close database pool",
  ignore: !hasDatabase,
  async fn() {
    await closeSql();
  },
});
