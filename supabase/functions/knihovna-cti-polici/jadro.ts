// Logika čtení police bez připojení k Supabase a k AI. Obojí dostane zvenku, proto jde celá otestovat (tests/funkce.test.mjs).
import { Buffer } from 'node:buffer';

export const MODEL = 'claude-sonnet-5-6';
export const EFFORT = 'medium';
export const MAX_VYSTUP = 16000;
export const MAX_FOTKA = 6 * 1024 * 1024; // zmenšená fotka z appky má 1 až 3 MB
const MIN_PLATNOST_S = 180; // token musí vydržet celé čtení, jinak by se zaplacený výsledek nezapsal

// Musí být stejné jako PROMPT a SCHEMA ve scripts/cti_polici.py. Bere jen hlavní řadu. Zkouška 2. 1. 2027 na 4 fotkách z etapy 1:
// 49 ze 49 povinných knih, nic navíc, zadní řada ani sousední police v seznamu nejsou. Změna znění znamená novou zkoušku na skutečných fotkách.
export const PROMPT = `Na fotce je police s knihami. Přepiš knihy z hlavní řady, tedy z řady vpředu na jedné focené polici, podle textu na hřbetech, zleva doprava, potom knihy položené naležato vpředu na téže polici.

Pravidla:
- Zadní řadu, knihy ze sousedních polic a knihy useknuté okrajem fotky vynech: nedávej je do seznamu, nepočítej je do necitelnych a nehlas je.
- Knihy stojící za komínem ležatých knih nebo za opřenou knihou jsou zadní řada, i když jdou jejich hřbety přečíst. Knihy stojící vedle komínu ve stejné hloubce patří do hlavní řady.
- Jediná výjimka: částečně useknutá kniha z hlavní řady, u které jde přečíst název, do seznamu patří s jistotou "castecne".
- Piš jen to, co na hřbetu opravdu vidíš. Chybějící nebo nečitelný text nedoplňuj z paměti, ani když knihu poznáváš.
- Zachovej českou diakritiku.
- autor a nakladatel: když na hřbetu nejsou nebo nejdou přečíst, dej null. Nakladatele uveď i podle čitelného loga s názvem.
- jistota: "precteno", když je název i autor celý čitelný. "castecne", když je kterákoli část nejistá, useknutá nebo odhadnutá.
- Neuseknutou knihu z hlavní řady, u které nepřečteš ani název, do seznamu nedávej a započítej ji do necitelnych.
- Každou fyzickou knihu uveď jednou.
- upozorneni: jen to, co se opravdu týká hlavní řady (zakryté knihy, hřbet otočený dozadu, rozmazaná fotka).`;
const UPOZORNENI = ['zakryte', 'hrbetem_dozadu', 'rozmazane']; // starší záznamy v databázi můžou mít i druha_rada, appka ji neukazuje
const textNeboNull = { anyOf: [{ type: 'string' }, { type: 'null' }] };
export const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['knihy', 'necitelnych', 'upozorneni'],
  properties: {
    knihy: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['nazev', 'autor', 'nakladatel', 'jistota'],
      properties: { nazev: { type: 'string' }, autor: textNeboNull, nakladatel: textNeboNull, jistota: { type: 'string', enum: ['precteno', 'castecne'] } }
    } },
    necitelnych: { type: 'integer' },
    upozorneni: { type: 'array', items: { type: 'string', enum: UPOZORNENI } }
  }
};

type Json = Record<string, unknown>;
export type Odpoved = {
  stop_reason: string | null;
  content: Array<{ type: string; text?: string }>;
  usage: { input_tokens: number; output_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };
};
export type Okoli = {
  klicNastaven: boolean;
  uzivatel: () => Promise<string | null>; // null = platný přihlášený uživatel, jinak kód chyby z getUser
  rpc: (funkce: string, parametry?: Json) => Promise<{ data: any; error: { code?: string; message: string } | null }>;
  ai: (fotkaBase64: string) => Promise<Odpoved>; // právě jedno volání, bez opakování
  log: (zprava: string) => void; // nikdy názvy knih, e-maily ani tokeny
  pauza?: number;
};

const text = (v: unknown) => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() || null : null;

// Seznam knih z odpovědi, nebo null, když je neúplná či nemá očekávaný tvar
export function prevezmi(odpoved: string) {
  let o: any;
  try { o = JSON.parse(odpoved); } catch { return null; }
  if (!o || !Array.isArray(o.knihy) || !Number.isInteger(o.necitelnych) || !Array.isArray(o.upozorneni) || o.knihy.length > 300) return null;
  const knihy = [];
  let bezNazvu = 0;
  for (const k of o.knihy) {
    if (!k || typeof k !== 'object') return null;
    const nazev = text(k.nazev);
    if (!nazev) { bezNazvu++; continue; }
    knihy.push({ nazev, autor: text(k.autor), nakladatel: text(k.nakladatel), jistota: k.jistota === 'precteno' ? 'precteno' : 'castecne' });
  }
  return { knihy, necitelnych: Math.max(0, o.necitelnych) + bezNazvu, upozorneni: UPOZORNENI.filter((u) => o.upozorneni.includes(u)) };
}
function platnost(token: string) { // za kolik sekund token vyprší; pravost ověřuje uzivatel()
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).exp - Date.now() / 1000; } catch { return 0; }
}

export async function obsluz(req: Request, o: Okoli): Promise<Response> {
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': req.headers.get('access-control-request-headers') || 'authorization, apikey, content-type, x-client-info' };
  const odpovez = (status: number, telo: Json) => new Response(JSON.stringify(telo), { status, headers: { ...cors, 'content-type': 'application/json' } });
  const chyba = (status: number, duvod: string) => { o.log('odmítnuto: ' + duvod); return odpovez(status, { stav: 'chyba', duvod }); };
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return chyba(405, 'metoda');

  // 1. Přihlášení a členství
  const token = (req.headers.get('authorization') || '').replace(/^Bearer /i, '');
  const odmitnuti = platnost(token) < MIN_PLATNOST_S ? 'krátká platnost tokenu' : await o.uzivatel();
  if (odmitnuti !== null) { o.log('přihlášení: ' + odmitnuti); return chyba(401, 'prihlaseni'); }
  const clen = await o.rpc('smi');
  if (clen.error) return chyba(502, 'databaze');
  if (clen.data !== true) return chyba(403, 'pristup');
  if (!o.klicNastaven) return chyba(503, 'klic');

  // 2. Fotka
  if (Number(req.headers.get('content-length') || 0) > MAX_FOTKA + 20000) return chyba(413, 'velikost');
  let foto: Uint8Array, udaje: Json;
  try {
    const f = await req.formData(), soubor = f.get('foto') as File;
    if (soubor.size > MAX_FOTKA) return chyba(413, 'velikost');
    foto = new Uint8Array(await soubor.arrayBuffer());
    udaje = JSON.parse(String(f.get('udaje')));
  } catch { return chyba(400, 'pozadavek'); }
  if (!(foto[0] === 0xff && foto[1] === 0xd8 && foto[2] === 0xff)) return chyba(415, 'typ');
  const otisk = Buffer.from(await crypto.subtle.digest('SHA-256', foto as BufferSource)).toString('hex');

  // 3. Rezervace: strop, stejná fotka i souběh dvou zařízení rozhoduje databáze
  const r = await o.rpc('rezervuj_cteni', {
    p_otisk: otisk, p_otisk_puvodni: text(udaje.otisk_puvodni), p_znovu: udaje.znovu === true,
    p_misto_id: text(udaje.misto_id), p_mistnost_id: text(udaje.mistnost_id), p_regal: text(udaje.regal), p_police: text(udaje.police),
    p_model: MODEL, p_effort: EFFORT, p_delka_promptu: PROMPT.length, p_velikost: foto.length
  });
  if (r.error) { o.log('rezervace: ' + r.error.code); return chyba(502, 'databaze'); }
  if (r.data.stav !== 'rezervovano') { o.log('bez čtení: ' + r.data.stav); return odpovez(200, r.data); }

  // 4. Jedno volání AI
  const zacatek = Date.now();
  let vysledek = 'chyba', duvod = '', seznam: ReturnType<typeof prevezmi> = null, a: Odpoved | null = null, delka = 0;
  try {
    a = await o.ai(Buffer.from(foto).toString('base64'));
    const t = a.content.filter((b) => b.type === 'text').pop()?.text || '';
    delka = t.length;
    if (a.stop_reason === 'end_turn') seznam = prevezmi(t); // max_tokens i schema_enforcement_failed můžou mít useknutý JSON
    vysledek = seznam ? 'ok' : a.stop_reason === 'refusal' ? 'odmitnuto' : 'neuplne';
    duvod = seznam ? '' : vysledek;
  } catch (e: any) {
    duvod = !e?.status ? 'spojeni' : e.status >= 500 ? 'pretizeno' : 'odmitl_api';
    o.log('AI: ' + (e?.status || e?.name || 'chyba') + ' ' + (e?.type || ''));
  }
  const trvani = Date.now() - zacatek, u = a?.usage;
  o.log(`AI ${vysledek} ${a?.stop_reason || ''} ${trvani} ms, tokeny ${u?.input_tokens ?? 0}/${u?.output_tokens ?? 0}, cache ${u?.cache_creation_input_tokens ?? 0}/${u?.cache_read_input_tokens ?? 0}, knih ${seznam?.knihy.length ?? 0}`);

  // 5. Zápis výsledku a spotřeby. Opakuje se jen zápis, nikdy AI.
  const parametry = {
    p_rezervace: r.data.rezervace, p_vysledek: vysledek, p_knihy: seznam && seznam.knihy, p_necitelnych: seznam ? seznam.necitelnych : 0, p_upozorneni: seznam ? seznam.upozorneni : [],
    p_vstup: u?.input_tokens ?? null, p_vystup: u?.output_tokens ?? null, p_cache_zapis: u?.cache_creation_input_tokens ?? null, p_cache_cteni: u?.cache_read_input_tokens ?? null,
    p_delka_odpovedi: delka, p_trvani_ms: trvani
  };
  for (let pokus = 1; ; pokus++) {
    const z = await o.rpc('dokonci_cteni', parametry).catch((e) => ({ data: null, error: { message: String(e?.name) } as { code?: string; message: string } }));
    if (!z.error) {
      if (!z.data) return odpovez(200, { stav: 'bezi' }); // mezitím fotku znovu čte někdo jiný
      return odpovez(200, seznam ? { stav: 'hotovo', sken: z.data, nove: true } : { stav: 'chyba', duvod, sken: z.data });
    }
    o.log('zápis výsledku, pokus ' + pokus + ': ' + (z.error.code || z.error.message));
    if (pokus === 3) return odpovez(502, { stav: 'chyba', duvod: 'zapis' });
    await new Promise((h) => setTimeout(h, (o.pauza ?? 1000) * pokus));
  }
}
