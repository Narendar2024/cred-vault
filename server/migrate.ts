import postgres from "postgres";
import { getEnv } from "./getEnv.ts";
import { loadEnvFile } from "./loadEnv.ts";

await loadEnvFile();

const databaseUrl = getEnv("DATABASE_URL_UNPOOLED") || getEnv("DATABASE_URL");
if (!databaseUrl) {
  console.error("DATABASE_URL_UNPOOLED or DATABASE_URL is required for migrations.");
  Deno.exit(1);
}

const sql = postgres(databaseUrl, { max: 1, ssl: "require" });

try {
  const migration = await Deno.readTextFile("db/001_init.sql");
  for (const statement of splitSql(migration)) {
    await sql.unsafe(statement);
  }
  console.log("Migration applied.");
} finally {
  await sql.end({ timeout: 5 });
}

function splitSql(text: string) {
  return text
    .split(";")
    .map((part) => part.replace(/--.*$/gm, "").trim())
    .filter(Boolean);
}
