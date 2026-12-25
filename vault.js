// Asks the optional Library in Oracle, through the server on this computer. Every request
// follows something the viewer did; nothing is ever sent in the background.
const local = new Set(['localhost', '127.0.0.1']);
const patience = 120_000; // Outlasts the server's own wait, so its answer normally wins.

export const vaultHere = (host = globalThis.location?.hostname) => local.has(host);

// Resolves to the answer, or rejects with an Error whose message can be shown.
export async function requestVault(action, payload = {}, { request = (...args) => fetch(...args), host, signal } = {}) {
  if (!vaultHere(host)) throw new Error('The Library only opens on the computer that runs After Hours.');
  const timeout = AbortSignal.timeout(patience);
  let reply;
  try {
    const response = await request('./vault', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-After-Hours': '1' },
      body: JSON.stringify({ ...payload, action }),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    reply = await response.json();
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('The office did not answer.');
  }
  if (reply?.ok !== true) throw new Error(reply?.error || 'The office refused the request.');
  const { ok, ...result } = reply;
  return result;
}
