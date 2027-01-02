/* ?demo=1: vymyšlené knihy jen v paměti. Nic neposílá a nic neukládá. */
const DemoData = (function () {
  const cas = '2027-01-01T10:00:00.000001+00:00', kdo = 'u1';
  const mista = [{ id: 'm1', nazev: 'Dům', poradi: 1, vytvoreno: cas }, { id: 'm2', nazev: 'Chalupa', poradi: 2, vytvoreno: cas }];
  const mistnosti = [['r1', 'm1', 'Obývací pokoj'], ['r2', 'm1', 'Ložnice'], ['r3', 'm2', 'Ložnice']]
    .map(function (x, i) { return { id: x[0], misto_id: x[1], nazev: x[2], poradi: i, vytvoreno: cas }; });
  const zanry = ['Román', 'Detektivka', 'Sci-fi', 'Dětské', 'Ostatní'].map(function (n, i) { return { id: 'z' + i, nazev: n, poradi: i }; });
  const knihy = [
    ['Zahrada za mlhou', 'Jana Vzorová', 'r1', 'Regál 1', 'Police 1', 'z0'], ['Poslední maják', 'Petr Ukázka', 'r1', 'Regál 1', 'Police 1', 'z1'],
    ['Vlak do Nikam', 'Jana Vzorová', 'r1', 'Regál 1', 'Police 2', 'z0'], ['Hvězdný prach a hřebíky', 'Karel Příklad', 'r2', null, null, 'z2'],
    ['Kocour na střeše', 'Eva Smyšlená', 'r3', 'Skříň', 'Police 1', 'z3']
  ].map(function (x, i) {
    return { id: 'k' + i, cislo: i + 1, nazev: x[0], podtitul: null, autor: x[1], isbn: null, nakladatel: 'Ukázkové nakladatelství', rok: 2001 + i, vydani: null,
      jazyk: 'čeština', vazba: null, zanr_id: x[5], sada: null, kusu: 1, misto_id: x[2] === 'r3' ? 'm2' : 'm1', mistnost_id: x[2], regal: x[3], police: x[4],
      stav: null, poznamka: null, prodejni_stav: 'nechat', cena_kc: null, zdroj: 'rucne', knihovny_cz_id: null, pridal: kdo, vytvoreno: cas, upravil: kdo, upraveno: cas };
  });
  return { clenove: [{ user_id: kdo, jmeno: 'Ukázka', vytvoreno: cas }], mista: mista, mistnosti: mistnosti, zanry: zanry, knihy: knihy, skeny: [] };
})();
// Vymyšlená odpověď Knihovny.cz: dvě vydání, ISBN končící nulou „nezná“
function demoOdpoved(isbn) {
  const r = function (id, rok, vydani, format) { return { id: 'demo.' + id, title: 'Město pod hladinou : druhý příběh', primaryAuthors: ['Jana Vzorová, 1970-'], cleanIsbn: isbn, publishers: ['Ukázkové nakladatelství,'], publicationDates: [rok], edition: vydani, formats: ['0/' + format + '/'], languages: ['Czech'] }; };
  return { status: 'OK', records: /0$/.test(isbn) ? [] : [r(1, '2019', 'Vydání druhé', 'BOOKS'), r(2, '2021', '1. elektronické vydání', 'EBOOK')] };
}
const ApiDemo = (function () {
  let n = 2;
  const kopie = function (x) { return JSON.parse(JSON.stringify(x)); };
  const novyCas = function () { return new Date().toISOString().replace('Z', String(++n).padStart(3, '0') + '+00:00'); };
  const D = DemoData;
  return {
    smi: async function () { return true; },
    nacti: async function (nazvy) { const r = {}; nazvy.forEach(function (t) { r[t] = kopie(D[t]); }); return r; },
    radek: async function (t, id) { const x = D[t].find(function (y) { return y.id === id; }); return x ? kopie(x) : null; },
    vloz: async function (t, radky) {
      return kopie(radky.map(function (r) {
        const x = Object.assign({ id: crypto.randomUUID(), poradi: 0, vytvoreno: novyCas() }, r);
        if (t === 'knihy') Object.assign(x, { cislo: 1 + Math.max.apply(null, D.knihy.map(function (k) { return k.cislo; }).concat(0)), pridal: 'u1', upravil: 'u1', upraveno: novyCas() });
        D[t].push(x); return x;
      }));
    },
    zmen: async function (t, id, data, upraveno, puvodni) {
      const x = D[t].find(function (y) { return y.id === id && (!upraveno || y.upraveno === upraveno) && Object.entries(puvodni || {}).every(function (p) { return y[p[0]] === p[1]; }); });
      return x ? kopie(Object.assign(x, data, t === 'knihy' || t === 'skeny' ? { upraveno: novyCas() } : {})) : null;
    },
    zmenVic: async function (t, radky, data) {
      const r = [];
      for (const x of radky) { const z = await this.zmen(t, x.id, data, x.upraveno); if (z) r.push(z); }
      return r;
    },
    radky: async function (t, id) { return kopie(D[t].filter(function (x) { return id.includes(x.id); })); },
    smaz: async function (t, id) {
      const i = D[t].findIndex(function (y) { return y.id === id; });
      if (i >= 0) D[t].splice(i, 1);
      if (t === 'zanry') D.knihy.forEach(function (k) { if (k.zanr_id === id) Object.assign(k, { zanr_id: null, upraveno: novyCas() }); });
      if (t === 'mista') D.mistnosti = D.mistnosti.filter(function (m) { return m.misto_id !== id; });
      return i >= 0;
    },
    skeny: async function () { return kopie(D.skeny); },
    ctenoDnes: async function () { return D.skeny.length; },
    cti: async function (foto, udaje) { // vymyšlený seznam, fotka nikam neodejde
      await new Promise(function (r) { setTimeout(r, 1200); });
      const o = await Fotka.otisk(foto), uz = D.skeny.find(function (x) { return x.otisk === o; });
      if (uz) return { stav: 'hotovo', sken: kopie(uz) };
      const knihy = [['Poslední maják', 'Ukázka', 'precteno'], ['Ticho nad řek', null, 'castecne'], ['Modrá hodina', 'Jana Vzorová', 'precteno'], ['Cesta za solí', 'Petr Ukázka', 'precteno'], ['Dům bez oken', 'Eva Smyšlená', 'precteno'], ['Lampář z přístavu', 'Karel Příklad', 'precteno']]
        .map(function (k, i) { return { id: crypto.randomUUID(), poradi: i + 1, nazev: k[0], autor: k[1], nakladatel: null, jistota: k[2] }; });
      const s = { id: crypto.randomUUID(), otisk: o, otisk_puvodni: udaje.otisk_puvodni, stav: 'kontrola', rezervovano: novyCas(), misto_id: udaje.misto_id, mistnost_id: udaje.mistnost_id || null, regal: udaje.regal || null, police: udaje.police || null,
        knihy: knihy, necitelnych: 1, upozorneni: ['zakryte'], pridal: 'u1', vytvoreno: novyCas(), upravil: 'u1', upraveno: novyCas() };
      D.skeny.push(s);
      return { stav: 'hotovo', sken: kopie(s), nove: true };
    },
    ulozSken: async function (id) {
      const s = D.skeny.find(function (x) { return x.id === id; });
      await this.vloz('knihy', s.knihy.filter(function (k) { return k.akce === 'nova'; }).map(function (k) {
        return Object.assign({}, D.knihy[0], { id: k.id, nazev: k.nazev, autor: k.autor, nakladatel: null, rok: null, jazyk: null, zanr_id: null, kusu: 1, misto_id: s.misto_id, mistnost_id: s.mistnost_id, regal: s.regal, police: s.police, zdroj: 'fotka_police', vytvoreno: novyCas() });
      }));
      s.knihy.filter(function (k) { return k.akce === 'kus'; }).forEach(function (k) { D.knihy.find(function (x) { return x.id === k.kus_id; }).kusu++; });
      s.stav = 'ulozeno';
      return { stav: 'ulozeno' };
    }
  };
})();
