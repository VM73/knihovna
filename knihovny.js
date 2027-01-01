/* Hledání knihy podle ISBN, nebo podle názvu a autora na Knihovny.cz. Dotaz jen na pokyn uživatele, stejný podruhé nejde ven.
   Ochrana proti robotům se neobchází: když server dotazy odmítne, appka se na půl hodiny odmlčí a nabídne ruční zadání.
   Čisté funkce (vydani) mají testy v tests/knihovny.test.mjs. */
(function (g) {
  const ADRESA = 'https://www.knihovny.cz/api/v1/search';
  const POLE = ['id', 'title', 'primaryAuthors', 'cleanIsbn', 'publishers', 'publicationDates', 'edition', 'formats', 'languages'];
  const MAX_DOTAZU = 20; // na zařízení, dokud neodpoví provozovatel Knihovny.cz
  const MAX_ODPOVEDI = 200, MAX_VYDANI = 4;
  const PAUZA_MS = 700, LIMIT_MS = 15000, ODMLKA_MS = 30 * 60000;
  const KLIC_ODPOVEDI = 'knihovna-odpovedi', KLIC_DOTAZU = 'knihovna-dotazu';

  /* ---------- Převod odpovědi na vydání ---------- */
  const JAZYKY = { cze: 'čeština', ces: 'čeština', czech: 'čeština', slo: 'slovenština', slk: 'slovenština', slovak: 'slovenština', eng: 'angličtina', english: 'angličtina',
    ger: 'němčina', deu: 'němčina', german: 'němčina', fre: 'francouzština', fra: 'francouzština', french: 'francouzština', pol: 'polština', polish: 'polština', rus: 'ruština', russian: 'ruština' };
  function seznam(v) { return (Array.isArray(v) ? v : [v]).filter(function (x) { return typeof x === 'string' && x.trim(); }); }
  function bezKonce(v) { return K.text(String(v || '').replace(/[\s,;:/]+$/, '')); } // katalogy nechávají na konci čárku nebo lomítko
  function osoba(v) { return bezKonce(v.replace(/[,\s]*\(?(asi |cca )?\d{3,4}\??\s*[-–]\s*(\d{3,4}\??)?\)?[.\s]*$/, '')); } // bez roků života
  function druh(formaty) {
    const f = seznam(formaty).join(' ').toUpperCase();
    // BOOKS až nakonec: obsahuje ho i „EBOOKS“ a „AUDIOBOOKS“
    return /BRAIL|BLIND|NEVIDOM/.test(f) ? 'pro nevidomé' : /EBOOK/.test(f) ? 'e-kniha' : /AUDIO/.test(f) ? 'audiokniha' : /BOOKS/.test(f) ? 'kniha' : 'jiný typ';
  }
  // Úprava zápisu z katalogu. Jde použít opakovaně, upraví i odpovědi uložené starší verzí.
  function ucesej(v) {
    return Object.assign({}, v, { podtitul: K.text(String(v.podtitul || '').replace(/[[\]]/g, '').replace(/\s+;\s+/g, ', ')), nakladatel: K.text(String(v.nakladatel || '').replace(/\s+:\s+/g, ', ')) });
  }
  function zaznam(r) {
    const nazev = (bezKonce(r.title) || '').split(/\s+:\s+/), rok = seznam(r.publicationDates).join(' ').match(/1[4-9]\d\d|20\d\d/);
    const jazyk = seznam(r.languages).map(function (j) { return JAZYKY[K.klic(j)] || j; });
    // languages vrací API u běžných (MARC) záznamů vždy prázdné: čte pole language, ale index Knihovny.cz má jazyk v language_display_mv
    return ucesej({ id: K.text(r.id), nazev: nazev[0], podtitul: K.text(nazev.slice(1).join(': ')), autor: K.text(seznam(r.primaryAuthors).map(osoba).filter(Boolean).join(', ')),
      nakladatel: K.text(seznam(r.publishers).slice(0, 1).map(bezKonce).join('')), rok: rok ? Number(rok[0]) : null, vydani: bezKonce(seznam(r.edition)[0]),
      jazyk: K.text(jazyk.join(', ')), isbn: Isbn.naIsbn13(seznam(r.cleanIsbn)[0]).isbn || null, druh: druh(r.formats) });
  }
  function slova(v) { return K.bezDia(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean); }
  function sedi(a, b) { return !a || !b || a === b; }
  // Stejné vydání z různých knihoven: liší se jen zápisem nebo tím, co katalog nevyplnil
  function stejneVydani(a, b) {
    const cely = function (v) { return slova(v.nazev + ' ' + (v.podtitul || '')).join(' '); }, jmeno = function (v) { return slova(v.autor).sort().join(' '); };
    return a.druh === b.druh && (cely(a) === cely(b) || slova(a.nazev).join(' ') === slova(b.nazev).join(' ') && sedi(a.podtitul && cely(a), b.podtitul && cely(b))) &&
      sedi(jmeno(a), jmeno(b)) && sedi(slova(a.nakladatel).join(' '), slova(b.nakladatel).join(' ')) && sedi(a.rok, b.rok);
  }
  // Nejvýš 4 vydání: tištěné knihy první, pak shoda ISBN. celkem = kolik různých vydání se našlo.
  function vydani(odpoved, isbn) {
    const vaha = function (v) { return (v.druh === 'kniha' ? 2 : 0) + (isbn && v.isbn === isbn ? 1 : 0); }, ruzna = [];
    (odpoved.records || []).map(zaznam).filter(function (v) { return v.nazev; }).sort(function (a, b) { return vaha(b) - vaha(a); }).forEach(function (v) {
      const uz = ruzna.find(function (x) { return stejneVydani(x, v); });
      if (!uz) return ruzna.push(v);
      Object.keys(v).forEach(function (p) { if (uz[p] == null) uz[p] = v[p]; });
    });
    return { vydani: ruzna.slice(0, MAX_VYDANI), celkem: ruzna.length };
  }

  /* ---------- Uložené odpovědi a počítadlo ----------
     Obojí má kopii v paměti: když localStorage nejde, platí jen do zavření stránky. */
  let odpovedi = new Map(), dotazuVPameti = 0, generace = 0;
  function ulozene() {
    let m = new Map();
    if (!DEMO) try { m = new Map(JSON.parse(localStorage.getItem(KLIC_ODPOVEDI)) || []); } catch (e) { log('odpovědi: localStorage nejde číst'); }
    odpovedi.forEach(function (v, k) { m.delete(k); m.set(k, v); });
    return m;
  }
  function zapamatuj(isbn, v) {
    const m = ulozene(); m.delete(isbn); m.set(isbn, v);
    odpovedi = new Map(Array.from(m).slice(-MAX_ODPOVEDI));
    if (!DEMO) try { localStorage.setItem(KLIC_ODPOVEDI, JSON.stringify(Array.from(odpovedi))); } catch (e) { log('odpovědi: localStorage nejde zapsat'); }
  }
  // Při odhlášení. Co nejde smazat, přepíše se prázdnou hodnotou; podruhé odloženě kvůli Avastu (viz authStorage v api.js).
  function zapomen() {
    odpovedi = new Map(); generace++;
    const smaz = function () {
      try { localStorage.removeItem(KLIC_ODPOVEDI); } catch (e) { log('odpovědi: localStorage nejde smazat'); }
      try { if (localStorage.getItem(KLIC_ODPOVEDI)) localStorage.setItem(KLIC_ODPOVEDI, ''); } catch (e) { log('odpovědi: localStorage nejde přepsat'); }
    };
    if (!DEMO) { smaz(); setTimeout(smaz, 0); }
  }
  function dotazu() { // počítadlo odhlášení přežije
    let n = 0;
    if (!DEMO) try { n = Number(localStorage.getItem(KLIC_DOTAZU)) || 0; } catch (e) { log('počítadlo: localStorage nejde číst'); }
    return Math.max(n, dotazuVPameti);
  }
  function zapocitej() {
    dotazuVPameti = dotazu() + 1;
    if (!DEMO) try { localStorage.setItem(KLIC_DOTAZU, dotazuVPameti); } catch (e) { log('počítadlo: localStorage nejde zapsat'); }
  }

  /* ---------- Dotaz ---------- */
  let fronta = Promise.resolve(), konecPosledniho = -Infinity, odmlkaDo = 0;
  function chyba(text, druhChyby) { return Object.assign(new Error(text), { druh: druhChyby }); }
  // co = ISBN-13, nebo název a autor. Vrací { vydani, celkem }. Dotazy jdou po jednom a s pauzou.
  function najdi(co) {
    const moje = generace, beh = fronta.then(function () { return dotaz(co, moje); });
    fronta = beh.catch(function () {});
    return beh;
  }
  async function dotaz(co, moje) {
    const uz = ulozene().get(co);
    if (uz) return { vydani: uz.vydani.map(ucesej), celkem: uz.celkem };
    if (Date.now() < odmlkaDo) throw chyba('Knihovny.cz teď další dotazy nepřijímá. Vyplň knihu ručně.', 'zastaveno');
    if (dotazu() >= MAX_DOTAZU) throw chyba('Zkušební limit ' + MAX_DOTAZU + ' dotazů na Knihovny.cz je vyčerpaný. Vyplň knihu ručně.', 'limit');
    const cekat = konecPosledniho + PAUZA_MS - performance.now();
    if (cekat > 0) await new Promise(function (r) { setTimeout(r, cekat); });
    if (moje !== generace) throw chyba('Hledání skončilo odhlášením.', 'odhlaseni');
    zapocitej();
    const v = vydani(DEMO ? demoOdpoved(co) : await posli(co), /^\d{13}$/.test(co) ? co : null);
    log('Knihovny.cz: ' + v.celkem + ' vydání');
    if (moje === generace) zapamatuj(co, v);
    return v;
  }
  async function posli(co) {
    const q = new URLSearchParams({ lookfor: co, type: 'AllFields', limit: '10' }), t = performance.now();
    POLE.forEach(function (p) { q.append('field[]', p); });
    try {
      const r = await fetch(ADRESA + '?' + q, { signal: AbortSignal.timeout(LIMIT_MS) });
      log('Knihovny.cz HTTP ' + r.status + ', ' + Math.round(performance.now() - t) + ' ms');
      if (r.status === 403 || r.status === 418 || r.status === 429) {
        odmlkaDo = Date.now() + ODMLKA_MS;
        throw chyba('Knihovny.cz teď další dotazy nepřijímá (' + r.status + '). Vyplň knihu ručně, hledání zkus později.', 'zastaveno');
      }
      if (!r.ok) throw chyba('Knihovny.cz teď neodpovídá (' + r.status + '). Vyplň knihu ručně, nebo to zkus za chvíli.', 'vypadek');
      const d = await r.json();
      if (!d || d.status !== 'OK') throw new Error('neznámá odpověď');
      return d;
    } catch (e) {
      if (e.druh) throw e;
      log('Knihovny.cz: ' + e.name + ' ' + e.message);
      throw chyba('Knihovny.cz se nepodařilo načíst. Vyplň knihu ručně, nebo zkontroluj připojení a hledej znovu.', 'vypadek');
    } finally { konecPosledniho = performance.now(); }
  }
  g.Knihovny = { vydani, najdi, zapomen, zbyva: function () { return Math.max(0, MAX_DOTAZU - dotazu()); }, MAX_DOTAZU };
})(globalThis);
