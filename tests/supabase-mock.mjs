// Náhrada Supabase pro Playwright: přihlášení heslem a schéma knihovna v paměti, se stejnými omezeními jako sql/001_init.sql.
// Testy nesahají na skutečnou databázi: cokoli mimo localhost a tuhle náhradu se zastaví.
import { createHash, randomUUID } from 'node:crypto';

export const UID = '0e1d2c3b-4a59-4687-9786-a5b4c3d2e1f0';
export const UID2 = '1e1d2c3b-4a59-4687-9786-a5b4c3d2e1f1';
export const EMAIL = 'tester@example.com';
export const HESLO = 'spravne-heslo';
const HOST = 'https://klpcgnivfvczvvyoqzal.supabase.co';
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');

function session(sid = randomUUID()) {
  const now = Math.floor(Date.now() / 1000);
  const user = { id: UID, email: EMAIL, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
  const token = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub: UID, email: EMAIL, role: 'authenticated', aud: 'authenticated', exp: now + 3600, iat: now, session_id: sid }) + '.podpis';
  return { access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: sid, user };
}
const sidZJwt = (h) => {
  try { return JSON.parse(Buffer.from(h.authorization.split('.')[1], 'base64url').toString()).session_id; } catch { return null; }
};
let tik = 0; // čas s mikrosekundami jako v Postgresu, každý zápis jiný
export const cas = () => new Date().toISOString().replace('Z', String(++tik % 1000).padStart(3, '0') + '+00:00');
const norm = (s) => String(s).trim().toLowerCase();

export const misto = (nazev, x = {}) => ({ id: randomUUID(), nazev, poradi: 1, vytvoreno: cas(), ...x });
export const mistnost = (misto_id, nazev, x = {}) => ({ id: randomUUID(), misto_id, nazev, poradi: 1, vytvoreno: cas(), ...x });
export function kniha(misto_id, nazev, x = {}) {
  const t = cas();
  return { id: randomUUID(), cislo: 1, nazev, podtitul: null, autor: null, isbn: null, nakladatel: null, rok: null, vydani: null, jazyk: null, vazba: null, zanr_id: null,
    sada: null, kusu: 1, misto_id, mistnost_id: null, regal: null, police: null, stav: null, poznamka: null, prodejni_stav: 'nechat', cena_kc: null, zdroj: 'rucne',
    knihovny_cz_id: null, pridal: UID, vytvoreno: t, upravil: UID, upraveno: t, ...x };
}

export const radek = (nazev, autor = null, jistota = 'precteno') => ({ nazev, autor, nakladatel: null, jistota });
export function sken(misto_id, knihy, x = {}) {
  const t = cas();
  return { id: randomUUID(), otisk: randomUUID(), otisk_puvodni: null, stav: 'kontrola', rezervace: null, rezervovano: t, misto_id, mistnost_id: null, regal: null, police: null,
    knihy: knihy && knihy.map((k, i) => ({ id: randomUUID(), poradi: i + 1, ...k })), necitelnych: 0, upozorneni: [], pridal: UID, vytvoreno: t, upravil: UID, upraveno: t, ...x };
}

// server: výsledek jiného mocku = druhé zařízení proti témuž serveru
export async function mockSupabase(page, { pristup = true, skeny = true, server } = {}) {
  const store = server?.store || {
    clenove: [{ user_id: UID, jmeno: 'Tester', vytvoreno: cas() }, { user_id: UID2, jmeno: 'Druhý člen', vytvoreno: cas() }],
    mista: [], mistnosti: [], knihy: [], ...(skeny ? { skeny: [], spotreba_ai: [] } : {}), // bez skeny = před migrací 002
    zanry: ['Román', 'Detektivka', 'Ostatní'].map((nazev, i) => ({ id: randomUUID(), nazev, poradi: i + 1 }))
  };
  // auth.selhani: logout / user / token -> HTTP status, 'sit' nebo Promise (odpověď až po splnění); neplatna: error_code pro JWT
  const auth = server?.auth || { sezeni: new Set(), selhani: {}, neplatna: null, odhlaseni: [] };
  // rest.selhani: 'POST knihy' -> status, 'sit' nebo 'ztracena' (zapíše se, ale odpověď nedorazí); pocet: falešný počet řádků; pred: funkce před zápisem
  const rest = server?.rest || { selhani: {}, pocet: null, pred: null, zapisy: [] };
  // Edge Function je napodobená, AI se nevolá. seznam: co „přečte“; odpoved: vlastní odpověď { status, telo } nebo 'sit'
  const fce = server?.fce || { volani: [], seznam: [], necitelnych: 0, upozorneni: [], odpoved: null };
  const hlavicky = [], cizi = [];
  const ctx = page.context();
  await ctx.route((u) => u.hostname !== 'localhost' && u.origin !== HOST && u.protocol.startsWith('http'), (r) => { cizi.push(r.request().url()); return r.abort(); });
  await ctx.route(HOST + '/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), m = req.method(), h = req.headers();
    const json = (status, body, dalsi) => route.fulfill({ status, headers: { ...CORS, 'content-type': 'application/json', ...dalsi }, body: body === undefined ? '' : JSON.stringify(body) });
    if (m === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });

    if (url.pathname.startsWith('/functions/v1/')) {
      const telo = req.postDataBuffer() || Buffer.alloc(0), t = telo.toString('latin1'), od = t.indexOf('\xff\xd8\xff'); // WebKit tělo s fotkou Playwrightu nevydá
      const foto = od < 0 ? null : telo.subarray(od, t.indexOf('\r\n--', od)), u = Buffer.from(t.match(/name="udaje"\r\n\r\n([^\r]*)/)?.[1] || '{}', 'latin1').toString();
      const v = { udaje: JSON.parse(u), foto, prihlasen: (h.authorization || '').startsWith('Bearer eyJ') };
      fce.volani.push(v);
      // Bez těla fotky vezme otisk, pod kterým si ji appka uložila do telefonu
      const otisk = foto ? createHash('sha256').update(foto).digest('hex') : await page.evaluate(() => new Promise((h) => { const r = indexedDB.open('knihovna-fotky'); r.onsuccess = () => {
        const q = r.result.transaction('fotky').objectStore('fotky').getAll(); q.onsuccess = () => { r.result.close(); h(q.result.sort((a, b) => b.cas - a.cas)[0].otisk); }; }; }));
      const s = () => { const x = sken(v.udaje.misto_id || store.mista[0].id, fce.seznam, { otisk, otisk_puvodni: v.udaje.otisk_puvodni || null,
        mistnost_id: v.udaje.mistnost_id || null, regal: v.udaje.regal || null, police: v.udaje.police || null, necitelnych: fce.necitelnych, upozorneni: fce.upozorneni }); store.skeny.push(x); store.spotreba_ai?.push({ id: randomUUID(), cas: cas() }); return x; };
      const o = fce.odpoved ? await fce.odpoved(v, s) : { telo: { stav: 'hotovo', sken: s(), nove: true } };
      return o === 'sit' ? route.abort('connectionreset') : json(o.status || 200, o.telo);
    }

    const sluzba = url.pathname.replace('/auth/v1/', ''), porucha = auth.selhani[sluzba];
    if (porucha === 'sit') return route.abort('connectionfailed');
    if (porucha instanceof Promise) await porucha;
    else if (porucha) return json(porucha, { code: porucha, error_code: porucha === 429 ? 'over_request_rate_limit' : 'unexpected_failure', msg: 'výpadek' });
    if (sluzba === 'token') {
      const b = req.postDataJSON();
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        if (!auth.sezeni.has(b.refresh_token)) return json(400, { code: 400, error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token: Refresh Token Not Found' });
        return json(200, session(b.refresh_token));
      }
      if (b.password !== HESLO) return json(400, { code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' });
      const nova = session();
      auth.sezeni.add(nova.refresh_token);
      return json(200, nova);
    }
    if (sluzba === 'logout' || sluzba === 'user') {
      const sid = sidZJwt(h), rozsah = url.searchParams.get('scope');
      if (sluzba === 'logout') auth.odhlaseni.push(rozsah);
      if (!sid) return json(401, { code: 401, error_code: 'no_authorization', msg: 'This endpoint requires a valid Bearer token' });
      if (auth.neplatna) return json(403, { code: 403, error_code: auth.neplatna, msg: 'odmítnuto: ' + auth.neplatna });
      if (!auth.sezeni.has(sid)) return json(403, { code: 403, error_code: 'session_not_found', msg: 'Session from session_id claim in JWT does not exist' });
      if (sluzba === 'user') return json(200, session(sid).user);
      if (rozsah === 'local') auth.sezeni.delete(sid); else auth.sezeni.clear();
      return route.fulfill({ status: 204, headers: CORS });
    }

    const t = url.pathname.replace('/rest/v1/', '');
    hlavicky.push(m === 'GET' ? h['accept-profile'] : h['content-profile']);
    if (!(h.authorization || '').startsWith('Bearer eyJ')) { // jako produkce: bez přihlášení anon, a ten nemá ani právo na schéma
      return json(401, { code: '42501', details: null, hint: null, message: 'permission denied for schema knihovna' });
    }
    const p = rest.selhani[m + ' ' + t];
    if (p === 'sit') return route.abort('connectionfailed');
    if (typeof p === 'number') return json(p, { message: 'výpadek' });
    const hotovo = (status, body, dalsi) => p === 'ztracena' ? route.abort('connectionreset') : json(status, body, dalsi);
    const chyba = (status, code, message) => json(status, { code, message, details: null, hint: null });
    if (t === 'rpc/smi') return json(200, pristup);
    if (t === 'rpc/uloz_sken') {
      const b = req.postDataJSON(), s = store.skeny.find((x) => x.id === b.p_id);
      if (s.stav === 'ulozeno') return json(200, { stav: 'uz_ulozeno' });
      if (s.stav !== 'kontrola' || s.upraveno !== b.p_upraveno) return json(200, { stav: 'konflikt' });
      if (s.knihy.some((k) => !['nova', 'kus', 'preskocit'].includes(k.akce))) return chyba(400, '22023', 'Seznam není zkontrolovaný');
      for (const k of s.knihy.filter((x) => x.akce === 'nova')) store.knihy.push(kniha(s.misto_id, k.nazev, { id: k.id, autor: k.autor, mistnost_id: s.mistnost_id, regal: s.regal, police: s.police, zdroj: 'fotka_police', cislo: 1 + Math.max(0, ...store.knihy.map((x) => x.cislo)) }));
      for (const k of s.knihy.filter((x) => x.akce === 'kus')) store.knihy.find((x) => x.id === k.kus_id).kusu++;
      s.stav = 'ulozeno'; s.upraveno = cas();
      return hotovo(200, { stav: 'ulozeno' });
    }
    if (!store[t]) return json(404, { code: 'PGRST205', message: 'neznámá tabulka ' + t });
    if (t === 'spotreba_ai' && m !== 'GET') return chyba(403, '42501', 'permission denied for table spotreba_ai');
    if (t === 'clenove' && m !== 'GET') return chyba(403, '42501', 'permission denied for table clenove');

    const filtry = [...url.searchParams].filter(([, v]) => v.startsWith('eq.')).map(([k, v]) => [k, v.slice(3)]);
    const odKdy = [...url.searchParams].filter(([, v]) => v.startsWith('gte.')).map(([k, v]) => [k, Date.parse(v.slice(4))]);
    const seznamy = [...url.searchParams].filter(([, v]) => v.startsWith('in.(')).map(([k, v]) => [k, v.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, ''))]);
    const nebo = url.searchParams.get('or') && [...url.searchParams.get('or').matchAll(/and\(id\.eq\.([^,]+),upraveno\.eq\."([^"]+)"\)/g)].map((x) => x[1] + x[2]);
    const vyhovuje = (r) => (!nebo || nebo.includes(r.id + r.upraveno)) && filtry.every(([k, v]) => String(r[k]) === v) && odKdy.every(([k, v]) => Date.parse(r[k]) >= v) && seznamy.every(([k, v]) => v.includes(String(r[k])));
    if (m === 'GET') {
      const radky = pristup ? store[t].filter(vyhovuje) : [];
      const razeni = (url.searchParams.get('order') || '').split('.')[0];
      if (razeni) radky.sort((a, b) => (a[razeni] < b[razeni] ? -1 : 1));
      const od = Number(url.searchParams.get('offset') || 0), kolik = Math.min(1000, Number(url.searchParams.get('limit') || 1000)); // strop PostgREST
      const cast = radky.slice(od, od + kolik), pocet = rest.pocet?.[t] ?? radky.length;
      return json(200, cast, { 'content-range': (cast.length ? od + '-' + (od + cast.length - 1) : '*') + '/' + pocet });
    }
    if (rest.pred) { const f = rest.pred; rest.pred = null; f(store); } // někdo jiný byl rychlejší
    const vada = (r) => {
      if (t === 'skeny') return r.misto_id && !store.mista.some((x) => x.id === r.misto_id) ? [409, '23503', 'violates foreign key constraint'] : null;
      if ('nazev' in r && !norm(r.nazev ?? '')) return [400, '23514', 'violates check constraint'];
      if (t !== 'knihy' && store[t].some((x) => x.id !== r.id && norm(x.nazev) === norm(r.nazev) && (x.misto_id || null) === (r.misto_id || null))) return [409, '23505', 'duplicate key value violates unique constraint'];
      if (t === 'mistnosti' && !store.mista.some((x) => x.id === r.misto_id)) return [409, '23503', 'violates foreign key constraint'];
      if (t === 'knihy') {
        if (!store.mista.some((x) => x.id === r.misto_id) || r.mistnost_id && !store.mistnosti.some((x) => x.id === r.mistnost_id && x.misto_id === r.misto_id)) return [409, '23503', 'violates foreign key constraint'];
        if (Object.values(r).includes('')) return [400, '23514', 'prázdný text'];
        if (r.isbn && !/^97[89]\d{10}$/.test(r.isbn) || !(r.kusu >= 1)) return [400, '23514', 'violates check constraint'];
      }
      return null;
    };
    if (m === 'POST') {
      const b = req.postDataJSON(), nove = [];
      for (const r of Array.isArray(b) ? b : [b]) {
        const novy = t === 'knihy' ? kniha(r.misto_id, r.nazev, { cislo: 1 + Math.max(0, ...store.knihy.map((k) => k.cislo)), ...r }) : { id: randomUUID(), poradi: 0, vytvoreno: cas(), ...r };
        const v = store[t].some((x) => x.id === novy.id) ? [409, '23505', 'duplicate key value violates unique constraint "' + t + '_pkey"'] : vada(novy);
        if (v) return chyba(...v);
        nove.push(novy);
      }
      store[t].push(...nove); rest.zapisy.push({ m, t, data: b });
      return hotovo(201, nove);
    }
    if (!filtry.length && !seznamy.length && !nebo) return chyba(400, '21000', 'UPDATE/DELETE requires a WHERE clause');
    const cil = store[t].filter(vyhovuje);
    if (m === 'PATCH') {
      const b = req.postDataJSON();
      for (const r of cil) { const v = vada({ ...r, ...b }); if (v) return chyba(...v); }
      cil.forEach((r) => Object.assign(r, b, t === 'knihy' || t === 'skeny' ? { upravil: UID, upraveno: cas() } : {}));
      rest.zapisy.push({ m, t, data: b });
      return hotovo(200, cil);
    }
    if (m === 'DELETE') {
      const sloupec = { mista: 'misto_id', mistnosti: 'mistnost_id' }[t];
      if (sloupec && cil.some((r) => store.knihy.some((k) => k[sloupec] === r.id))) return chyba(409, '23503', 'violates foreign key constraint');
      store[t] = store[t].filter((r) => !cil.includes(r));
      if (t === 'zanry') for (const k of store.knihy) if (cil.some((r) => r.id === k.zanr_id)) Object.assign(k, { zanr_id: null, upravil: UID, upraveno: cas() }); // on delete set null spustí i trigger knihy_podpis
      if (t === 'mista') store.mistnosti = store.mistnosti.filter((r) => !cil.some((c) => c.id === r.misto_id));
      return hotovo(200, cil);
    }
    return json(405, { message: 'metoda ' + m });
  });
  return { store, hlavicky, auth, rest, fce, cizi };
}
export async function prihlas(page, heslo = HESLO) {
  await page.locator('#f_email').fill(EMAIL);
  await page.locator('#f_heslo').fill(heslo);
  await page.getByRole('button', { name: 'Přihlásit' }).click();
}
