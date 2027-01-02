/* Čisté funkce bez DOM a sítě. Testy v tests/vypocty.test.mjs. */
(function (g) {
  // Oříznuté mezery; prázdné pole je null, nikdy prázdný text
  function text(v) {
    const s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s || null;
  }
  function klic(v) { return (text(v) || '').toLocaleLowerCase('cs'); }
  function bezDia(v) { return klic(v).normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
  const cesky = new Intl.Collator('cs', { numeric: true, sensitivity: 'base' }); // stejné pořadí jako localeCompare, jen mnohem rychlejší
  function podle(a, b) { return cesky.compare(String(a), String(b)); }

  // Různé názvy regálu nebo police. „Regál 1“ a „regál 1“ je totéž: ukáže se častější zápis, při shodě ten s velkým písmenem.
  // Na pořadí knih nesmí záležet, ze serveru chodí podle náhodného id.
  function nazvy(knihy, pole) {
    const pocty = new Map(), n = new Map();
    knihy.forEach(function (k) { if (k[pole]) pocty.set(k[pole], (pocty.get(k[pole]) || 0) + 1); });
    Array.from(pocty.keys()).sort(function (a, b) { return pocty.get(b) - pocty.get(a) || (a < b ? -1 : 1); }).forEach(function (x) { if (!n.has(klic(x))) n.set(klic(x), x); });
    return Array.from(n.values()).sort(podle);
  }
  // Už použité názvy regálu nebo police ve stejném místě a místnosti
  function pouzite(knihy, pole, misto, mistnost, regal) {
    return nazvy(knihy.filter(function (k) {
      return k.misto_id === misto && (k.mistnost_id || null) === (mistnost || null) && (!regal || klic(k.regal) === klic(regal));
    }), pole);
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

  // Hledání: každé napsané slovo musí být v názvu, podtitulu nebo autorovi, nebo být číslem knihy či částí ISBN.
  const texty = new WeakMap(); // řádek se při změně vymění za nový, uložený text proto nezastará
  function textKnihy(k) {
    if (!texty.has(k)) texty.set(k, bezDia([k.nazev, k.podtitul, k.autor].filter(Boolean).join(' ')));
    return texty.get(k);
  }
  function hledac(dotaz, isbn13) { // isbn13 = celý dotaz je platné ISBN (i desetimístné)
    const slova = bezDia(dotaz).split(' ').filter(Boolean), cislice = bezDia(dotaz).replace(/[\s-]/g, '');
    const kusIsbn = function (v) { return /^\d{4,}$/.test(v) ? v : null; }, celek = kusIsbn(cislice);
    const casti = slova.map(function (s) { const m = s.match(/^k?0*(\d+)$/); return { s: s, cislo: m ? Number(m[1]) : null, kod: /^k\d+$/.test(s), isbn: kusIsbn(s.replace(/-/g, '')) }; });
    return function (k) {
      if (!slova.length || isbn13 && k.isbn === isbn13 || celek && k.isbn && k.isbn.includes(celek)) return true;
      const t = textKnihy(k);
      return casti.every(function (c) {
        return t.includes(c.s) || c.cislo !== null && k.cislo === c.cislo || c.kod && cislo(k.cislo).toLowerCase().startsWith(c.s) || !!c.isbn && !!k.isbn && k.isbn.includes(c.isbn);
      });
    };
  }
  function filtruj(knihy, f) { // zanr a stav: '-' = nevyplněno
    const shodne = function (v, hledane) { return !hledane || (hledane === '-' ? !v : v === hledane); };
    const regal = f.regal && klic(f.regal), police = f.police && klic(f.police), autor = f.autor && klic(f.autor), nakladatel = f.nakladatel && klic(f.nakladatel), jazyk = f.jazyk && klic(f.jazyk);
    return knihy.filter(function (k) {
      return (!f.misto || k.misto_id === f.misto) && (!f.mistnost || k.mistnost_id === f.mistnost) && (!f.bezMistnosti || !k.mistnost_id) &&
        (!regal || klic(k.regal) === regal) && (!police || klic(k.police) === police) && shodne(k.zanr_id, f.zanr) && shodne(k.stav, f.stav) && (!f.prodej || k.prodejni_stav === (f.prodej === true ? 'na_prodej' : f.prodej)) &&
        (!autor || autori(k).some(function (a) { return klic(a) === autor; })) && (!nakladatel || klic(k.nakladatel) === nakladatel) && (!jazyk || klic(k.jazyk) === jazyk) && (!f.bezIsbn || !k.isbn);
    });
  }
  // Víc autorů je v jednom poli oddělených čárkou, filtr nabízí každého zvlášť
  function autori(k) { return String(k.autor || '').split(',').map(text).filter(Boolean); }
  function jmenaAutoru(knihy) { return nazvy([].concat.apply([], knihy.map(function (k) { return autori(k).map(function (a) { return { autor: a }; }); })), 'autor'); }
  // Nabídka k napsanému textu: každé slovo musí být začátkem některého slova v názvu. Bez textu nic.
  function naseptej(nazvy, psano) {
    const slova = bezDia(psano).split(' ').filter(Boolean);
    return slova.length ? nazvy.filter(function (n) { const casti = bezDia(n).split(/[^\p{L}\p{N}]+/u); return slova.every(function (s) { return casti.some(function (c) { return c.startsWith(s); }) || bezDia(n).includes(s) && s.length > 2; }); }) : [];
  }

  // Vzhled hřbetu a náhradní obálky se počítá jen z názvu, kniha ho proto má pořád stejný. Změna výpočtu by přebarvila celou knihovnu.
  function vazba(nazev) {
    let n = 2166136261;
    for (const z of bezDia(nazev)) n = Math.imul(n ^ z.codePointAt(0), 16777619) >>> 0;
    n = Math.imul(n ^ n >>> 15, 2246822507) >>> 0; n = (n ^ n >>> 13) >>> 0;
    return { barva: n % 7, sirka: 44 + (n >>> 8) % 13, vyska: 166 + (n >>> 16) % 23 };
  }
  // Knihy po policích: místo a místnost podle pořadí v nastavení, pak regál a police. Na polici podle názvu.
  // Kniha bez regálu nebo bez police patří do poslední skupiny (zbytek).
  function naPolice(knihy, mista, mistnosti) {
    const poradi = function (radky) { return new Map(radky.map(function (x, i) { return [x.id, i]; })); }, pm = poradi(mista), pr = poradi(mistnosti);
    const skupiny = new Map(), zbytek = [];
    serazene(knihy, 'nazev').forEach(function (k) {
      if (!k.regal || !k.police) { zbytek.push(k); return; }
      const c = JSON.stringify([k.misto_id, k.mistnost_id || null, klic(k.regal), klic(k.police)]);
      if (!skupiny.has(c)) skupiny.set(c, { misto_id: k.misto_id, mistnost_id: k.mistnost_id || null, knihy: [] });
      skupiny.get(c).knihy.push(k);
    });
    const r = Array.from(skupiny.values()), kde = function (p, x) { return p.has(x) ? p.get(x) : Infinity; }, rozdil = function (a, b) { return a === b ? 0 : a < b ? -1 : 1; };
    r.forEach(function (p) { p.regal = nazvy(p.knihy, 'regal')[0]; p.police = nazvy(p.knihy, 'police')[0]; });
    r.sort(function (a, b) { return rozdil(kde(pm, a.misto_id), kde(pm, b.misto_id)) || rozdil(kde(pr, a.mistnost_id), kde(pr, b.mistnost_id)) || podle(a.regal, b.regal) || podle(a.police, b.police); });
    return zbytek.length ? r.concat({ zbytek: true, knihy: zbytek }) : r;
  }
  // Autor se řadí podle příjmení prvního autora, tedy podle posledního slova před čárkou. Bez autora až na konec.
  function prijmeni(autor) { const prvni = (text(autor) || '').split(',')[0].trim(); return prvni ? prvni.split(' ').pop() + ' ' + prvni : ''; }
  function serazene(knihy, typ) {
    const nazev = function (a, b) { return podle(a.nazev, b.nazev) || a.cislo - b.cislo; };
    if (typ === 'nove') return knihy.slice().sort(function (a, b) { return a.vytvoreno < b.vytvoreno ? 1 : a.vytvoreno > b.vytvoreno ? -1 : b.cislo - a.cislo; });
    if (typ !== 'autor') return knihy.slice().sort(nazev);
    return knihy.map(function (k) { return { k: k, p: prijmeni(k.autor) }; }).sort(function (a, b) { return !a.p - !b.p || podle(a.p, b.p) || nazev(a.k, b.k); }).map(function (x) { return x.k; });
  }

  // Tabulka na počítači: řazení podle libovolného sloupce oběma směry, prázdné vždy na konci
  function seradPodle(knihy, hodnota, dolu) {
    return knihy.map(function (k) { return { k: k, v: hodnota(k) || '' }; }).sort(function (a, b) { return !a.v - !b.v || (dolu ? -1 : 1) * podle(a.v, b.v) || podle(a.k.nazev, b.k.nazev) || a.k.cislo - b.k.cislo; }).map(function (x) { return x.k; });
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
  // Otisk obsahu zálohy: pozná změnu soupisu, názvy z něj vyčíst nejdou. U knih stačí id a upraveno, ostatní tabulky upraveno nemají.
  function otiskSoupisu(data) {
    const radky = data.knihy.map(function (k) { return k.id + k.upraveno; });
    ['mista', 'mistnosti', 'zanry'].forEach(function (t) { data[t].forEach(function (x) { radky.push(JSON.stringify([t, x.id, x.misto_id, x.nazev, x.poradi])); }); });
    const s = radky.sort().join('\n');
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  // z = poslední záloha z tohoto zařízení { cas, knih, otisk, odlozeno }, časy v milisekundách
  const DEN = 86400000;
  function pripomenoutZalohu(z, ted, data) {
    return !!z && ted - z.cas > 30 * DEN && !(ted < z.odlozeno) && otiskSoupisu(data) !== z.otisk;
  }
  // Začátek dnešního dne v Praze, stejně jako ho počítá databáze u stropu čtení
  function pulnoc(ted) {
    const posun = function (t) {
      const c = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Prague', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(t).map(function (x) { return [x.type, Number(x.value)]; }));
      return { den: Date.UTC(c.year, c.month - 1, c.day), rozdil: Date.UTC(c.year, c.month - 1, c.day, c.hour, c.minute, c.second) - Math.floor(t / 1000) * 1000 };
    };
    const d = posun(ted.getTime());
    return new Date(d.den - posun(d.den - d.rozdil).rozdil); // v den změny času je posun o půlnoci jiný než teď
  }
  function den(cas) { // RRRR-MM-DD podle hodin zařízení
    return cas.getFullYear() + '-' + String(cas.getMonth() + 1).padStart(2, '0') + '-' + String(cas.getDate()).padStart(2, '0');
  }
  g.K = { text, klic, bezDia, podle, nazvy, pouzite, hledac, filtruj, prijmeni, seradPodle, jmenaAutoru, naseptej, vazba, naPolice, serazene, sjednot, zmeny, cislo, pocet, knih, stejne, stejneNaPolici, rozmerFotky, zaloha, otiskSoupisu, pripomenoutZalohu, DEN, den, pulnoc };
})(globalThis);
