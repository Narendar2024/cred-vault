import { getEnv } from "./getEnv.ts";

const required = [
  "DATABASE_URL",
  "CREDENTIALS_ENCRYPTION_KEY",
  "SESSION_SECRET",
] as const;

export function readEnv() {
  const missing = required.filter((name) => !getEnv(name));
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  }

  return {
    databaseUrl: getEnv("DATABASE_URL")!,
    migrationUrl: getEnv("DATABASE_URL_UNPOOLED") || getEnv("DATABASE_URL")!,
    encryptionKey: getEnv("CREDENTIALS_ENCRYPTION_KEY")!,
    sessionSecret: getEnv("SESSION_SECRET")!,
    port: Number(getEnv("PORT") || "8000"),
  };
}
