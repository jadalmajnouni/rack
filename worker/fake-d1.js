// Stands in for Cloudflare's D1 in tests, on Node's own SQLite.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';

export function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(new URL('./migrations/0001_start.sql', import.meta.url), 'utf8'));
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  });
  return {
    prepare: (sql) => statement(sql),
    async batch(list) {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const s of list) out.push(await s.all());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    raw: db,
  };
}

export const fakeEnv = (extra = {}) => ({
  DB: fakeD1(),
  LIMIT: { limit: async () => ({ success: true }) },
  SIGN_IN_LIMIT: { limit: async () => ({ success: true }) },
  PIN_LIMIT: { limit: async () => ({ success: true }) },
  GOOGLE_CLIENT_ID: 'client-1',
  ORIGINS: 'https://rack.test',
  ...extra,
});

// Signs tokens the way Google does, with a key made for the test.
export async function fakeGoogle() {
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const { publicKey, privateKey } = await crypto.subtle.generateKey(algorithm, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', publicKey)), kid: 'k1' };
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const token = async (claims = {}, head = {}) => {
    const body = `${part({ alg: 'RS256', kid: 'k1', ...head })}.${part({ iss: 'https://accounts.google.com', aud: 'client-1', sub: 'person-1', exp: Date.now() / 1000 + 600, ...claims })}`;
    return `${body}.${Buffer.from(await crypto.subtle.sign(algorithm.name, privateKey, new TextEncoder().encode(body))).toString('base64url')}`;
  };
  return { token, keys: () => new Response(JSON.stringify({ keys: [jwk] }), { headers: { 'cache-control': 'max-age=600' } }) };
}
