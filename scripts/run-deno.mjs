import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function findDeno() {
  const binary = process.platform === "win32" ? "deno.exe" : "deno";
  const candidates = [
    process.env.DENO_INSTALL && join(process.env.DENO_INSTALL, "bin", binary),
    join(homedir(), ".deno", "bin", binary),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  return "deno";
}

const child = spawn(findDeno(), process.argv.slice(2), {
  stdio: "inherit",
  shell: false,
});

child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});

child.on("error", (error) => {
  console.error("Could not start Deno. Install it from https://deno.com and reopen the terminal.");
  console.error(error.message);
  process.exit(1);
});
