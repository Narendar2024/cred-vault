export function getEnv(name: string) {
  const deno = (globalThis as { Deno?: { env: { get(key: string): string | undefined } } }).Deno;
  if (deno?.env) return deno.env.get(name);
  return process.env[name];
}
