import { handleRequest } from "./app.ts";
import { readEnv } from "./env.ts";
import { loadEnvFile } from "./loadEnv.ts";

await loadEnvFile();

const env = readEnv();
const serveWeb = Deno.args.includes("--serve-web");

Deno.serve({ port: env.port }, (request) =>
  handleRequest(request, {
    encryptionKey: env.encryptionKey,
    sessionSecret: env.sessionSecret,
    serveWeb,
  }));

console.log(`API listening on http://localhost:${env.port}`);
