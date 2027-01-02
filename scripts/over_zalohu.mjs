// Kontrola souboru zálohy: npm run over-zalohu -- "cesta k souboru"
// Soubor obnoví do dočasné databáze v paměti tohoto počítače, přesně podle sql/obnova_zalohy.sql. Nic neukládá a nic nikam neposílá.
// Vypisuje jen výsledek a počty. Obsah zálohy se nesmí objevit ani v chybě, proto se hlášky databáze a JSONu nikdy nevypisují.
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const TABULKY = ['mista', 'mistnosti', 'zanry', 'knihy'], POPISKY = { mista: 'Místa', mistnosti: 'Místnosti', zanry: 'Žánry', knihy: 'Knihy' };
const sql = (f) => readFileSync(new URL('../sql/' + f, import.meta.url), 'utf8');
class Vada extends Error {} // jen předem napsané texty, bez údajů ze souboru

async function over(cesta) {
  if (!cesta) throw new Vada('Chybí cesta k souboru. Použití: npm run over-zalohu -- "cesta k souboru"');
  let bajty, text, z;
  try { bajty = readFileSync(cesta); } catch { throw new Vada('Soubor nejde otevřít. Zkontroluj cestu.'); }
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bajty); z = JSON.parse(text); } catch { throw new Vada('Soubor je poškozený, useknutý nebo to není záloha.'); }
  if (z?.appka !== 'knihovna' || z.format !== 1) throw new Vada('Tohle není záloha Knihovny.');
  if (!TABULKY.every((t) => Array.isArray(z[t]) && Number.isInteger(z.pocty?.[t]))) throw new Vada('Záloha je neúplná, chybí v ní celá část soupisu.');
  for (const t of TABULKY) if (z[t].length !== z.pocty[t]) throw new Vada('Záloha je neúplná, nesedí počet: ' + POPISKY[t].toLowerCase() + '.');

  const db = new PGlite();
  try {
    await db.exec(`create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
    await db.exec(sql('001_init.sql')); await db.exec(sql('002_fotka_police.sql'));
    // Řádek bez některého sloupce by databáze přijala a údaj by tiše chyběl, neznámý sloupec by zahodila
    for (const t of TABULKY) {
      const sloupce = (await db.query('select column_name as s from information_schema.columns where table_schema = $1 and table_name = $2', ['knihovna', t])).rows.map((r) => r.s);
      if (!z[t].every((r) => r && typeof r === 'object' && Object.keys(r).length === sloupce.length && sloupce.every((s) => s in r))) throw new Vada('Záloha je neúplná nebo z jiné verze databáze, nesedí údaje: ' + POPISKY[t].toLowerCase() + '.');
    }
    // Účty, které knihy přidaly, v projektu zůstávají, tady je zastoupí jejich id
    for (const id of new Set(z.knihy.flatMap((k) => [k.pridal, k.upravil]).filter(Boolean))) await db.query('insert into auth.users values ($1)', [id]);
    const obnova = sql('obnova_zalohy.sql').split('SEM_VLOZ_OBSAH_ZALOHY');
    if (obnova.length !== 2) throw new Vada('Soubor sql/obnova_zalohy.sql má jinou podobu, než skript čeká.');
    try { await db.exec(obnova.join(text)); } catch (e) {
      throw new Vada('Databáze zálohu odmítla' + (/^[0-9A-Z]{5}$/.test(e?.code) ? ' (kód ' + e.code + ')' : '') + '.');
    }
    const pocty = {};
    for (const t of TABULKY) pocty[t] = (await db.query('select count(*)::int as n from knihovna.' + t)).rows[0].n;
    if (TABULKY.some((t) => pocty[t] !== z.pocty[t])) throw new Vada('Po obnově nesedí počty.');
    return pocty;
  } finally { await db.close().catch(() => {}); }
}

try {
  const pocty = await over(process.argv[2]);
  console.log('Zálohu jde obnovit.');
  for (const t of TABULKY) console.log(POPISKY[t] + ': ' + pocty[t]);
} catch (e) {
  console.log('Zálohu nejde obnovit. ' + (e instanceof Vada ? e.message : 'Kontrola se nedokončila.'));
  process.exitCode = 1;
}
