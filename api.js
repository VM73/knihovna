/* Diagnostika, přihlášení a data. Publishable klíč je veřejný, data chrání RLS (sql/001_init.sql). */
const VERZE = 10; // zvyšuj spolu s CACHE v sw.js
const Q = new URLSearchParams(location.search);
const DEBUG = Q.get('debug') === '1';
const DEMO = Q.get('demo') === '1'; // ?demo=1 = vymyšlené knihy jen v paměti, bez Supabase
const SUPABASE_URL = 'https://klpcgnivfvczvvyoqzal.supabase.co';
const SUPABASE_KEY = 'sb_publishable_6mo7Xg3GQ4GTi9Qu7AAeKw_HKPSXacV';
const SCHEMA = 'knihovna';

/* ---------- Diagnostika (?debug=1). Do logu nepatří e-maily, tokeny ani názvy knih. ---------- */
const dbgEl = document.getElementById('debug');
function log(msg, chyba) {
  (chyba ? console.error : console.log)('[knihovna]', msg);
  if (!DEBUG) return;
  const d = document.createElement('div');
  d.textContent = new Date().toLocaleTimeString('cs-CZ') + (chyba ? ' CHYBA ' : ' ') + msg;
  dbgEl.hidden = false; dbgEl.append(d); dbgEl.scrollTop = 1e9;
  if (chyba) dbgEl.classList.add('chyba');
}
addEventListener('error', function (e) { log(e.message + ' @' + (e.filename || '').split('/').pop() + ':' + e.lineno, true); });
addEventListener('unhandledrejection', function (e) { log(String(e.reason && e.reason.message || e.reason), true); });

/* ---------- Úložiště přihlášení (podle Kalibrace) ----------
   Kopie v paměti a zápis do localStorage odložený (Avast AntiTrack blokuje synchronní zápis z knihovny);
   když localStorage nejde, přihlášení platí do zavření stránky.
   Smazání = null v paměti (ne delete), jinak by čtení vrátilo starou session z localStorage.
   Co nejde smazat, přepíše se prázdnou hodnotou (= žádná session), a start() ověří sezení na serveru. */
const AUTH_KLIC = SCHEMA + '-auth';
const authPamet = {};
const AUTH_NEPLATNE = ['bad_jwt', 'user_not_found', 'user_banned']; // session_not_found zahodí supabase-js sám
const authStorage = {
  getItem: function (k) { if (k in authPamet) return authPamet[k]; try { return localStorage.getItem(k) || null; } catch (e) { return null; } },
  setItem: function (k, v) { authPamet[k] = v; setTimeout(function () { try { localStorage.setItem(k, v); } catch (e) { log('auth: localStorage nejde zapsat'); } }, 0); },
  removeItem: function (k) {
    authPamet[k] = null;
    setTimeout(function () {
      try { localStorage.removeItem(k); } catch (e) { log('auth: localStorage nejde smazat'); }
      try { if (localStorage.getItem(k)) localStorage.setItem(k, ''); } catch (e) { log('auth: localStorage nejde přepsat'); }
    }, 0);
  }
};
let sb = null, db = null, uzivatel = null;

// Odhlášení jen tohoto zařízení. Povede se vždy: supabase-js 2.121 maže místní session hned, ale bez odpovědi serveru
// signOut neskončí. Při chybě nebo po limitu se proto session smaže i tady (starší verze ji při výpadku nechaly).
const ODHLASENI_LIMIT_MS = 5000;
let odhlasovani = null; // běžící signOut; nové přihlášení na něj čeká, jinak by mu opožděný signOut session smazal
function odhlasen() {
  if (!uzivatel) return; // opožděná událost nesmí překreslit rozepsané přihlášení
  uzivatel = null;
  poOdhlaseni();
}
function odhlasit() {
  let smazano = false;
  function jenLokalne(duvod) {
    if (smazano) return;
    smazano = true;
    log('odhlášení offline – session smazána jen lokálně (' + duvod + ')');
    authStorage.removeItem(AUTH_KLIC);
    odhlasen();
  }
  const limit = setTimeout(function () { jenLokalne('server neodpověděl'); }, ODHLASENI_LIMIT_MS);
  odhlasovani = sb.auth.signOut({ scope: 'local' }).catch(function (e) { return { error: e }; }).then(function (r) {
    clearTimeout(limit);
    if (r.error) jenLokalne((r.error.status || '') + ' ' + r.error.message); else odhlasen();
    odhlasovani = null;
  });
}
// Odhlášení v jiné záložce: kopie v paměti této záložky by při obnově tokenu session zapsala zpět.
addEventListener('storage', function (e) {
  if (e.key !== AUTH_KLIC || e.newValue) return; // jen smazání nebo přepsání prázdnou hodnotou
  authPamet[AUTH_KLIC] = null;
  odhlasen();
});

// Připojí Supabase a vrátí přihlášeného uživatele, nebo null. Při výpadku s vypršeným tokenem vyhodí chybu.
async function pripoj() {
  sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { storage: authStorage, storageKey: AUTH_KLIC, persistSession: true, autoRefreshToken: true },
    global: { fetch: fetchSLimitem }
  });
  db = sb.schema(SCHEMA);
  sb.auth.onAuthStateChange(function (udalost) {
    log('auth ' + udalost);
    if (udalost === 'SIGNED_OUT') odhlasen();
  });
  let r = await sb.auth.getSession();
  if (r.data.session) {
    // Session z localStorage může být po odhlášení (blokované mazání). Zahodí se jen odmítnutá, při výpadku zůstane.
    const u = await sb.auth.getUser();
    if (u.error) {
      log('auth: ověření sezení ' + (u.error.code || u.error.status || '') + ' ' + u.error.message);
      if (AUTH_NEPLATNE.includes(u.error.code)) await sb.auth.signOut({ scope: 'local' });
    }
    r = await sb.auth.getSession();
  }
  // vypršený token a výpadek: session zůstává uložená, přihlašovací formulář by vypadal jako odhlášení
  if (!r.data.session && r.error && r.error.name === 'AuthRetryableFetchError') throw new Error('Server přihlášení není dostupný. Přihlášení zůstává uložené, zkus to za chvíli znovu.');
  return uzivatel = r.data.session ? r.data.session.user : null;
}
async function prihlas(email, heslo) {
  await odhlasovani;
  let r = await sb.auth.signInWithPassword({ email: email, password: heslo });
  log('přihlášení ' + (r.error ? r.error.status + ' ' + r.error.message : 'ok'));
  if (r.error) throw new Error(/invalid login/i.test(r.error.message) ? 'Špatný e-mail nebo heslo.' : jeVypadek(r.error) ? 'Server neodpovídá. Zkontroluj připojení.' : r.error.message);
  r = await sb.auth.getSession();
  if (!r.data.session) { // bez session by dotazy šly jako anon a skončily „permission denied“
    log('session se neuložila', true);
    throw new Error('Prohlížeč neuložil přihlášení. Obnov stránku a zkus to znovu, případně pro tuto adresu vypni blokování sledování (např. Avast AntiTrack).');
  }
  uzivatel = r.data.session.user;
}

/* ---------- Data ---------- */
// Zaseknutý dotaz na data skončí po 20 s, ať formulář nezůstane viset. Přihlášení má vlastní limity.
const DATA_LIMIT_MS = 20000, CTENI_LIMIT_MS = 160000; // Edge Function běží nejvýš 150 s
function fetchSLimitem(url, volby) {
  const limit = String(url).includes('/rest/v1/') ? DATA_LIMIT_MS : String(url).includes('/functions/v1/') ? CTENI_LIMIT_MS : 0;
  if (!limit || volby && volby.signal) return fetch(url, volby);
  return fetch(url, Object.assign({}, volby, { signal: AbortSignal.timeout(limit) }));
}
function jeVypadek(e) { return !e.code && /fetch|load failed|network|abort|timeout|timed out/i.test((e.name || '') + ' ' + e.message); }
async function dotaz(popis, d) {
  const r = await d;
  log(popis + ' ' + (r.status || '') + (r.error ? ' ' + (r.error.code || '') + ' ' + r.error.message : ''));
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code || '', status: r.status, details: r.error.details });
  return r;
}
// Server vrací nejvýš 1000 řádků na dotaz. Počet se porovná s počtem v databázi, neúplná data se nevrátí.
async function nactiVse(tabulka, pokus) {
  const klic = tabulka === 'clenove' ? 'user_id' : 'id', radky = [];
  let pocet = 1;
  while (radky.length < pocet) {
    const r = await dotaz('select ' + tabulka, db.from(tabulka).select('*', { count: 'exact' }).order(klic).range(radky.length, radky.length + 999));
    pocet = r.count;
    if (!r.data.length) break;
    radky.push.apply(radky, r.data);
  }
  if (radky.length === pocet && new Set(radky.map(function (x) { return x[klic]; })).size === pocet) return radky;
  log(tabulka + ': načteno ' + radky.length + ', v databázi ' + pocet);
  if (pokus) throw new Error('Soupis se nepodařilo načíst celý. Zkus to znovu.');
  return nactiVse(tabulka, 1); // někdo zrovna přidával nebo mazal
}
async function nactiTabulky(nazvy) {
  const r = await Promise.all(nazvy.map(function (t) { return nactiVse(t); })), data = {};
  nazvy.forEach(function (t, i) { data[t] = r[i]; });
  return data;
}
const ApiSupabase = {
  smi: async function () { return (await dotaz('rpc smi', db.rpc('smi'))).data === true; },
  nacti: nactiTabulky,
  radek: async function (t, id) { return (await dotaz('select 1 ' + t, db.from(t).select('*').eq('id', id))).data[0] || null; },
  vloz: async function (t, radky) { return (await dotaz('insert ' + t, db.from(t).insert(radky).select())).data; },
  // upraveno = původní hodnota jako text ze serveru (Date by ztratil mikrosekundy). null = mezitím změněno nebo smazáno.
  // puvodni = další podmínky { sloupec: hodnota } u tabulek, které upraveno nemají (žánry)
  zmen: async function (t, id, data, upraveno, puvodni) {
    let d = db.from(t).update(data).match(Object.assign({ id: id }, puvodni));
    if (upraveno) d = d.eq('upraveno', upraveno);
    return (await dotaz('update ' + t, d.select())).data[0] || null;
  },
  // Stejná změna více řádků naráz. Každý má podmínku na vlastní původní upraveno: co mezitím změnil někdo jiný, zůstane a ve výsledku chybí.
  zmenVic: async function (t, radky, data) {
    return (await dotaz('update ' + radky.length + ' ' + t, db.from(t).update(data).or(radky.map(function (r) { return 'and(id.eq.' + r.id + ',upraveno.eq."' + r.upraveno + '")'; }).join(',')).select())).data;
  },
  radky: async function (t, id) { return (await dotaz('select ' + id.length + ' ' + t, db.from(t).select('*').in('id', id))).data; },
  smaz: async function (t, id, upraveno, puvodni) {
    let d = db.from(t).delete().match(Object.assign({ id: id }, puvodni));
    if (upraveno) d = d.eq('upraveno', upraveno);
    return (await dotaz('delete ' + t, d.select())).data.length > 0;
  },
  // Rozpracované police. null = migrace 002 ještě neběžela (nebo se vrátila), appka fotku police neukáže.
  skeny: async function () {
    try { return await nactiVse('skeny'); } catch (e) { if (e.code === 'PGRST205' || e.code === '42P01') return null; throw e; }
  },
  // Kolik čtení fotek dnes proběhlo za celou rodinu, i nepovedených (databáze je do stropu počítá stejně)
  ctenoDnes: async function (odKdy) { return (await dotaz('select spotreba_ai', db.from('spotreba_ai').select('id', { count: 'exact' }).gte('cas', odKdy.toISOString()).limit(1))).count; },
  // Pošle fotku jednou a vrátí odpověď Edge Function { stav, duvod, sken }. Chyba = spojení se přerušilo a výsledek není známý.
  cti: async function (foto, udaje) {
    const s = (await sb.auth.getSession()).data.session;
    if (s && s.expires_at - Date.now() / 1000 < 300) await sb.auth.refreshSession(); // přihlášení musí vydržet celé čtení
    const telo = new FormData(); telo.append('foto', foto, 'police.jpg'); telo.append('udaje', JSON.stringify(udaje));
    const r = await sb.functions.invoke('knihovna-cti-polici', { body: telo });
    if (!r.error) return r.data;
    const o = r.error.context;
    log('čtení HTTP ' + (o && o.status || r.error.name));
    if (o && o.status === 404) return { stav: 'chyba', duvod: 'nenasazeno' };
    const d = o && typeof o.json === 'function' ? await o.json().catch(function () { return null; }) : null;
    if (d && d.stav) return d;
    throw new Error('spojení se přerušilo');
  },
  ulozSken: async function (id, upraveno) { return (await dotaz('rpc uloz_sken', db.rpc('uloz_sken', { p_id: id, p_upraveno: upraveno }))).data; }
};
const Api = DEMO ? ApiDemo : ApiSupabase;
