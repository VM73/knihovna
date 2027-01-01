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
  return { clenove: [{ user_id: kdo, jmeno: 'Ukázka', vytvoreno: cas }], mista: mista, mistnosti: mistnosti, zanry: zanry, knihy: knihy };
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
    zmen: async function (t, id, data, upraveno) {
      const x = D[t].find(function (y) { return y.id === id && (!upraveno || y.upraveno === upraveno); });
      return x ? kopie(Object.assign(x, data, t === 'knihy' ? { upraveno: novyCas() } : {})) : null;
    },
    smaz: async function (t, id) {
      const i = D[t].findIndex(function (y) { return y.id === id; });
      if (i >= 0) D[t].splice(i, 1);
      if (t === 'mista') D.mistnosti = D.mistnosti.filter(function (m) { return m.misto_id !== id; });
      return i >= 0;
    }
  };
})();
