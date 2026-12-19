import { handleRequest } from "./app.ts";
import { getEnv } from "./getEnv.ts";

export default {
  fetch(request: Request) {
    return handleRequest(request, {
      encryptionKey: getEnv("CREDENTIALS_ENCRYPTION_KEY") || "",
      sessionSecret: getEnv("SESSION_SECRET") || "",
      serveWeb: false,
    });
  },
};
