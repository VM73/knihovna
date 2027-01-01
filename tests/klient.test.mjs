// Skutečný supabase-js ve stejné verzi a nastavení jako Edge Function proti místnímu serveru.
// Zdvojenou hlavičku „Bearer X, Bearer X“ server odmítne jako produkce.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { nastaveniKlienta } from '../supabase/functions/knihovna-cti-polici/klient.ts';

const TOKEN = 'zkusebni.token.podpis', cti = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('getUser i rpc smi pošlou přesně jeden Bearer token', async () => {
  const prislo = [];
  const server = http.createServer((q, r) => {
    const cesta = q.url.split('?')[0]; prislo.push([cesta, q.headers.authorization]);
    const ok = q.headers.authorization === 'Bearer ' + TOKEN;
    r.writeHead(ok ? 200 : 403, { 'content-type': 'application/json' });
    r.end(JSON.stringify(!ok ? { code: 403, error_code: 'bad_jwt', msg: 'invalid JWT' } : cesta === '/auth/v1/user' ? { id: 'u1', aud: 'authenticated' } : true));
  });
  await new Promise((h) => server.listen(0, '127.0.0.1', h));
  try {
    const sb = createClient('http://127.0.0.1:' + server.address().port, 'sb_publishable_zkusebni', nastaveniKlienta('Bearer ' + TOKEN));
    const u = await sb.auth.getUser(TOKEN), s = await sb.schema('knihovna').rpc('smi');
    assert.deepEqual(prislo, [['/auth/v1/user', 'Bearer ' + TOKEN], ['/rest/v1/rpc/smi', 'Bearer ' + TOKEN]]);
    assert.equal(u.error, null); assert.equal(u.data.user.id, 'u1'); assert.equal(s.data, true);
  } finally { server.closeAllConnections(); server.close(); }
});
test('funkce používá stejné nastavení a stejnou verzi knihovny jako test', () => {
  const index = cti('supabase/functions/knihovna-cti-polici/index.ts');
  assert.match(index, /createClient\([^;]*nastaveniKlienta\(authorization\)\)/);
  assert.equal(index.match(/supabase-js@([\d.]+)/)[1], JSON.parse(cti('node_modules/@supabase/supabase-js/package.json')).version);
});
