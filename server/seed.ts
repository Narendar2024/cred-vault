import postgres from "postgres";
import { encryptPassword } from "./crypto.ts";
import { getEnv } from "./getEnv.ts";
import { loadEnvFile } from "./loadEnv.ts";

await loadEnvFile();

const databaseUrl = getEnv("DATABASE_URL_UNPOOLED") || getEnv("DATABASE_URL");
const encryptionKey = getEnv("CREDENTIALS_ENCRYPTION_KEY");

if (!databaseUrl || !encryptionKey) {
  console.error("DATABASE_URL and CREDENTIALS_ENCRYPTION_KEY are required to seed.");
  Deno.exit(1);
}

const sql = postgres(databaseUrl, { max: 1, ssl: "require" });

const sampleLogins = [
  {
    id: "d91b20aa-6c14-4d77-8f30-1a2b3c4d4001",
    firmClientId: "c41e77b0-2a19-4f55-91d0-7e8c3b4a3001",
    portalName: "GST portal",
    loginUrl: "https://gst.example.test",
    username: "harbor.gst",
    password: "HarborGst-Demo-19",
  },
  {
    id: "d91b20aa-6c14-4d77-8f30-1a2b3c4d4002",
    firmClientId: "c41e77b0-2a19-4f55-91d0-7e8c3b4a3001",
    portalName: "Income Tax portal",
    loginUrl: "https://tax.example.test",
    username: "harbor.tax",
    password: "HarborTax-Demo-19",
  },
  {
    id: "d91b20aa-6c14-4d77-8f30-1a2b3c4d4003",
    firmClientId: "c41e77b0-2a19-4f55-91d0-7e8c3b4a3003",
    portalName: "MCA portal",
    loginUrl: "https://mca.example.test",
    username: "cedar.mca",
    password: "CedarMca-Demo-19",
  },
];

try {
  const seedSql = await Deno.readTextFile("db/002_seed.sql");
  for (const statement of splitSql(seedSql)) {
    await sql.unsafe(statement);
  }

  for (const login of sampleLogins) {
    const encrypted = await encryptPassword(login.password, encryptionKey);
    await sql`
      INSERT INTO credentials (
        id, firm_client_id, portal_name, login_url, username,
        password_ciphertext, password_iv
      ) VALUES (
        ${login.id}, ${login.firmClientId}, ${login.portalName}, ${login.loginUrl},
        ${login.username}, ${encrypted.ciphertext}, ${encrypted.iv}
      )
      ON CONFLICT (id) DO UPDATE SET
        firm_client_id = EXCLUDED.firm_client_id,
        portal_name = EXCLUDED.portal_name,
        login_url = EXCLUDED.login_url,
        username = EXCLUDED.username,
        password_ciphertext = EXCLUDED.password_ciphertext,
        password_iv = EXCLUDED.password_iv,
        updated_at = now()
    `;
  }

  console.log("Seed data applied.");
} finally {
  await sql.end({ timeout: 5 });
}

function splitSql(text: string) {
  return text
    .split(";")
    .map((part) => part.replace(/--.*$/gm, "").trim())
    .filter(Boolean);
}
