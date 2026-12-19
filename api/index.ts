import { handleRequest } from "../server/app.ts";

export default {
  fetch(request: Request) {
    return handleRequest(request, {
      encryptionKey: process.env.CREDENTIALS_ENCRYPTION_KEY || "",
      sessionSecret: process.env.SESSION_SECRET || "",
      serveWeb: false,
    });
  },
};
