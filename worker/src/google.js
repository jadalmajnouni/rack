// Checks a Google ID token: signed by Google, meant for this app, not expired.
// https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

const KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
let keys = { list: [], until: 0 };

async function keyFor(kid) {
  const known = keys.list.find((k) => k.kid === kid);
  if (known && Date.now() < keys.until) return known;
  const res = await fetch(KEYS_URL);
  if (!res.ok) throw new Error('Google keys could not be read');
  const age = +(/max-age=(\d+)/.exec(res.headers.get('cache-control') || '')?.[1] || 300);
  keys = { list: (await res.json()).keys, until: Date.now() + age * 1000 };
  return keys.list.find((k) => k.kid === kid);
}

const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const json = (s) => JSON.parse(new TextDecoder().decode(bytes(s)));

// Returns Google's id for the person, or null if the token is no good.
export async function googleUser(token, clientId) {
  if (!clientId || typeof token !== 'string' || token.length > 8000) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  let head, claims, signature;
  try { head = json(parts[0]); claims = json(parts[1]); signature = bytes(parts[2]); } catch { return null; }
  if (head?.alg !== 'RS256') return null;
  if (claims?.aud !== clientId) return null;
  if (!['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)) return null;
  if (!(claims.exp * 1000 > Date.now()) || typeof claims.sub !== 'string' || !claims.sub) return null;
  const jwk = await keyFor(head.kid);
  if (!jwk) return null;
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, algorithm, false, ['verify']);
  const signed = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  return (await crypto.subtle.verify(algorithm, key, signature, signed)) ? claims.sub : null;
}
