import postgres from "postgres";
import { getEnv } from "./getEnv.ts";

let sql: ReturnType<typeof postgres> | null = null;

export function getSql(databaseUrl = getEnv("DATABASE_URL")) {
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not set");
  }

  if (!sql) {
    sql = postgres(databaseUrl, {
      max: getEnv("VERCEL") ? 1 : 5,
      idle_timeout: 20,
      connect_timeout: 15,
      ssl: "require",
    });
  }

  return sql;
}

export async function closeSql() {
  if (sql) {
    await sql.end({ timeout: 5 });
    sql = null;
  }
}
