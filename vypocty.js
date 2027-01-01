/* Čisté funkce bez DOM a sítě. Testy v tests/vypocty.test.mjs. */
(function (g) {
  // Oříznuté mezery; prázdné pole je null, nikdy prázdný text
  function text(v) {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s || null;
  }
  function klic(v) { return (text(v) || '').toLocaleLowerCase('cs'); }
  function bezDia(v) { return klic(v).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  function podle(a, b) { return String(a).localeCompare(String(b), 'cs', { numeric: true, sensitivity: 'base' }); }

  // Už použité názvy regálu nebo police ve stejném místě a místnosti
  function pouzite(knihy, pole, misto, mistnost, regal) {
    const nazvy = new Map();
    knihy.forEach(function (k) {
      if (!k[pole] || k.misto_id !== misto || (k.mistnost_id || null) !== (mistnost || null)) return;
      if (regal && klic(k.regal) !== klic(regal)) return;
      if (!nazvy.has(klic(k[pole]))) nazvy.set(klic(k[pole]), k[pole]);
    });
    return Array.from(nazvy.values()).sort(podle);
  }
  // „regál  1“ se uloží jako existující „Regál 1“
  function sjednot(v, existujici) {
    const t = text(v);
    return t && existujici.find(function (x) { return klic(x) === klic(t); }) || t;
  }
  // Jen změněná pole. Místo a místnost jdou vždy spolu, jinak databáze změnu místa odmítne.
  function zmeny(puvodni, nove) {
    const z = {};
    Object.keys(nove).forEach(function (p) {
      const a = puvodni[p] == null ? null : puvodni[p], b = nove[p] == null ? null : nove[p];
      if (a !== b) z[p] = b;
    });
    if ('misto_id' in z || 'mistnost_id' in z) { z.misto_id = nove.misto_id; z.mistnost_id = nove.mistnost_id || null; }
    return z;
  }
  function cislo(n) { return 'K' + String(n).padStart(4, '0'); }
  function pocet(n, jedna, dve, pet) { return n + ' ' + (n === 1 ? jedna : n >= 2 && n <= 4 ? dve : pet); }
  function knih(n) { return pocet(n, 'kniha', 'knihy', 'knih'); }
  // Stejná kniha v soupisu: stejné ISBN, nebo stejný název a autor
  function stejne(knihy, k) {
    return knihy.filter(function (x) {
      if (x.id === k.id) return false;
      if (k.isbn && x.isbn) return k.isbn === x.isbn;
      return bezDia(x.nazev) === bezDia(k.nazev) && bezDia(x.autor) === bezDia(k.autor);
    });
  }

  // Stejná kniha podle hřbetu: stejný název, a autor buď chybí, nebo má společné slovo (na hřbetu bývá jen příjmení)
  function stejneNaPolici(knihy, k) {
    const slova = function (v) { return bezDia(v).split(/[^\p{L}\p{N}]+/u).filter(Boolean); }, nazev = slova(k.nazev).join(' '), autor = slova(k.autor);
    return knihy.filter(function (x) {
      const a = slova(x.autor);
      return x.id !== k.id && slova(x.nazev).join(' ') === nazev && (!a.length || !autor.length || a.join(' ') === autor.join(' ') || a.some(function (s) { return s.length > 2 && autor.includes(s); }));
    });
  }
  // Největší velikost, kterou model využije: delší strana 2576 px a 4784 tokenů. Nikdy nezvětšuje. Stejně jako scripts/cti_polici.py.
  function rozmerFotky(w, h) {
    let m = Math.min(1, 2576 / Math.max(w, h));
    while (Math.ceil(Math.round(w * m) / 28) * Math.ceil(Math.round(h * m) / 28) > 4784) m *= 0.995;
    return { w: Math.max(1, Math.round(w * m)), h: Math.max(1, Math.round(h * m)) };
  }

  // Obsah souboru zálohy. Když v datech chybí místo, místnost nebo žánr některé knihy, záloha nevznikne.
  function zaloha(data, verze, cas) {
    const id = function (t) { return new Map(data[t].map(function (x) { return [x.id, x]; })); };
    const mista = id('mista'), mistnosti = id('mistnosti'), zanry = id('zanry');
    const vadna = data.knihy.find(function (k) {
      return !mista.has(k.misto_id) || k.zanr_id && !zanry.has(k.zanr_id) ||
        k.mistnost_id && (!mistnosti.has(k.mistnost_id) || mistnosti.get(k.mistnost_id).misto_id !== k.misto_id);
    }) || data.mistnosti.find(function (m) { return !mista.has(m.misto_id); });
    if (vadna) throw new Error('Soupis se během zálohy změnil. Zkus to znovu.');
    const pocty = {};
    ['mista', 'mistnosti', 'zanry', 'knihy'].forEach(function (t) { pocty[t] = data[t].length; });
    return { appka: 'knihovna', format: 1, vytvoreno: cas.toISOString(), verze_appky: verze, pocty: pocty,
      mista: data.mista, mistnosti: data.mistnosti, zanry: data.zanry,
      knihy: data.knihy.slice().sort(function (a, b) { return a.cislo - b.cislo; }) };
  }
  function den(cas) { // RRRR-MM-DD podle hodin zařízení
    return cas.getFullYear() + '-' + String(cas.getMonth() + 1).padStart(2, '0') + '-' + String(cas.getDate()).padStart(2, '0');
  }
  g.K = { text, klic, bezDia, podle, pouzite, sjednot, zmeny, cislo, pocet, knih, stejne, stejneNaPolici, rozmerFotky, zaloha, den };
})(globalThis);
