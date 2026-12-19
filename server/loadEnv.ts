export async function loadEnvFile() {
  for (const file of [".env.local", ".env"]) {
    try {
      const text = await Deno.readTextFile(file);
      for (const line of text.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith("#")) continue;
        const index = trimmed.indexOf("=");
        if (index === -1) continue;
        const key = trimmed.slice(0, index).trim();
        const value = trimmed.slice(index + 1).trim();
        if (!Deno.env.get(key)) Deno.env.set(key, value);
      }
      return;
    } catch {
      // try the next file
    }
  }
}
