// Helpers every server function uses. No imports, so Node tests can load it.

// A JSON reply. Never cached: replies are per user.
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// A key from the function's secrets, or else from the database's encrypted Vault (readable only by the server).
// deno-lint-ignore no-explicit-any
export async function secret(admin: { rpc: (fn: string, args: Record<string, unknown>) => any }, name: string): Promise<string | undefined> {
  // deno-lint-ignore no-explicit-any
  const fromEnv = (globalThis as any).Deno?.env.get(name);
  if (fromEnv) return fromEnv;
  const { data, error } = await admin.rpc('app_secret', { p_name: name });
  if (error) console.error('vault read failed', name, error.message);
  return data ?? undefined;
}
