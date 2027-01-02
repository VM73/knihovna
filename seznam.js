/* Seznam knih: hledání, filtr, řazení, výběr a hromadný přesun. Vše běží nad načtenými knihami, server se volá jen při přesunu.
   Místo a místnost filtru jsou totéž co výběr v záhlaví, ostatní filtry drží do zavření appky. */
const PRAZDNY_FILTR = { bezMistnosti: false, regal: null, police: null, zanr: null, stav: null, prodej: false };
const RAZENI = { nazev: 'Název', autor: 'Autor', nove: 'Naposledy přidané' };
const STAVY = { jako_nova: 'Jako nová', dobra: 'Dobrá', opotrebena: 'Opotřebená', poskozena: 'Poškozená', '-': 'Stav nezadaný' };
const DAVKA_PRESUNU = 30; // kolik knih v jednom dotazu, adresa dotazu (asi 4 kB) má omezenou délku
let L = null; // { q, filtr }
let G = null; // rozepsaný filtr na obrazovce Filtr
let V = null; // režim výběru: Set s id knih
let M = null; // hromadný přesun: { knihy: řádky tak, jak je uživatel viděl, zprava }
function zapomenSeznam() { L = { q: '', filtr: Object.assign({}, PRAZDNY_FILTR) }; G = V = M = null; }
zapomenSeznam();

function celyFiltr() { const v = vyber(); return Object.assign({}, L.filtr, { misto: v.misto, mistnost: v.mistnost }); }
function nastavMisto(misto, mistnost) { // ze záhlaví i z filtru; regál a police patří k původnímu místu
  pamet('misto', { misto: misto || null, mistnost: mistnost || null });
  Object.assign(L.filtr, { bezMistnosti: false, regal: null, police: null });
}
function najdi(filtr) {
  const isbn = Isbn.naIsbn13(L.q);
  return K.filtruj(S.knihy, filtr).filter(K.hledac(L.q, isbn.chyba ? null : isbn.isbn));
}
function razeni() { const r = pamet('razeni'); return RAZENI[r] ? r : 'nazev'; }
function volby(polozky, vybrana) { return polozky.map(function (x) { return '<option value="' + h(x[0]) + '"' + (x[0] === (vybrana || '') ? ' selected' : '') + '>' + h(x[1]) + '</option>'; }).join(''); }
function popisFiltru(f) { // [pole, text]
  const nazev = function (t, id) { const x = podleId(t, id); return x ? x.nazev : 'Neznámé'; };
  return [f.misto && ['misto', nazev('mista', f.misto)], f.mistnost && ['mistnost', nazev('mistnosti', f.mistnost)], f.bezMistnosti && ['bezMistnosti', 'Bez místnosti'], f.regal && ['regal', f.regal], f.police && ['police', f.police],
    f.zanr && ['zanr', f.zanr === '-' ? 'Bez žánru' : nazev('zanry', f.zanr)], f.stav && ['stav', STAVY[f.stav]], f.prodej && ['prodej', 'Na prodej']].filter(Boolean);
}

/* ---------- Seznam ---------- */
function vKnihy() {
  if (!S.mista.length) return hlavni('Knihy', '<div class="karta prazdno"><h2>Začni místem</h2><p>Nejdřív založ místo, kde knihy máte, třeba Doma.</p><a class="tl hlavni" href="#/mista">Přidat místo</a></div>');
  if (!S.knihy.length) return hlavni('Knihy', '<div class="karta prazdno"><h2>Zatím tu nejsou knihy</h2><a class="tl hlavni" href="#/pridat">Přidat knihu</a></div>');
  const psal = document.activeElement && document.activeElement.id === 'hledat';
  hlavni('Knihy', '<div class="hledani"><input type="search" id="hledat" aria-label="Hledat název, autora, ISBN nebo číslo" placeholder="Název, autor, ISBN, číslo" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" value="' + h(L.q) + '">' +
    '<a class="tl" href="#/filtr" id="filtr"></a></div><div id="filtry"></div>' +
    '<div class="nad-seznamem"><p id="nalezeno" role="status"></p><select id="razeni" aria-label="Řazení">' + volby(Object.entries(RAZENI), razeni()) + '</select><button class="text" data-akce="rezimVyberu" id="rezim"></button></div>' +
    '<div id="vysledky"></div><div class="lista" id="vyber-lista" hidden></div>');
  const pole = $('#hledat');
  pole.addEventListener('input', function () { L.q = pole.value; ukazSeznam(); });
  pole.addEventListener('keydown', function (e) { if (e.key === 'Enter') pole.blur(); }); // schová klávesnici
  $('#razeni').addEventListener('change', function (e) { pamet('razeni', e.target.value); ukazSeznam(); });
  $('#vysledky').addEventListener('change', function (e) { if (e.target.checked) V.add(e.target.value); else V.delete(e.target.value); ukazVyber(); });
  if (V) V = new Set(Array.from(V).filter(function (id) { return podleId('knihy', id); })); // smazané jinde
  ukazSeznam();
  if (psal) pole.focus();
}
function ukazSeznam() {
  const f = celyFiltr(), filtry = popisFiltru(f), knihy = K.serazene(najdi(f), razeni()), hledaSe = filtry.length || K.text(L.q);
  $('#filtr').textContent = filtry.length ? 'Filtr (' + filtry.length + ')' : 'Filtr';
  $('#filtry').innerHTML = hledaSe ? '<div class="stitky">' + filtry.map(function (x) { return '<button data-akce="zrusFiltr" data-pole="' + x[0] + '" aria-label="Zrušit filtr ' + h(x[1]) + '">' + h(x[1]) + '<span aria-hidden="true"> ×</span></button>'; }).join('') +
    '<button class="zrusit" data-akce="zrusVse">Zrušit vše</button></div>' : '';
  $('#nalezeno').innerHTML = '<strong id="pocet">' + K.knih(knihy.length) + '</strong>' + (hledaSe ? ' <span class="vedlejsi">z ' + S.knihy.length + '</span>' : '');
  $('#vysledky').innerHTML = !knihy.length ? '<div class="karta prazdno">' + (hledaSe ? '<h2>Nic se nenašlo</h2><p class="vedlejsi">Zkus kratší slovo, nebo zruš filtr.</p>' : '') + '</div>' : '<div class="karta" id="seznam">' + knihy.map(function (k) {
    const text = '<span class="nazev">' + h(k.nazev) + '</span>' + (k.autor ? '<span class="vedlejsi">' + h(k.autor) + '</span>' : '') + '<span class="vedlejsi mensi">' + h(umisteni(k)) + '</span>';
    return V ? '<label class="kniha vyber"><input type="checkbox" value="' + h(k.id) + '"' + (V.has(k.id) ? ' checked' : '') + '><span>' + text + '</span></label>'
      : '<a class="kniha" href="#/kniha/' + h(k.id) + '">' + text + '</a>';
  }).join('') + '</div>';
  $('#rezim').textContent = V ? 'Hotovo' : 'Vybrat';
  ukazVyber();
}
function ukazVyber() {
  const lista = $('#vyber-lista');
  lista.hidden = !V;
  if (!V) return;
  const nalezene = najdi(celyFiltr()), jinde = V.size - nalezene.filter(function (k) { return V.has(k.id); }).length, vse = nalezene.length && V.size - jinde === nalezene.length;
  lista.innerHTML = '<p role="status" id="vybrano">Vybráno: ' + K.knih(V.size) + (jinde ? ', z toho ' + jinde + ' mimo zobrazené' : '') + '</p><div class="vedle">' +
    '<button class="tl" data-akce="' + (vse ? 'zrusVyber' : 'vyberVse') + '"' + (nalezene.length || V.size ? '' : ' disabled') + '>' + (vse ? 'Zrušit výběr' : 'Vybrat všechny (' + nalezene.length + ')') + '</button>' +
    '<button class="tl hlavni" data-akce="presunVybrane"' + (V.size ? '' : ' disabled') + '>Přesunout</button></div>';
}
function zrusFiltr(el) {
  const p = el.dataset.pole, v = vyber();
  if (p === 'misto') nastavMisto(null, null); else if (p === 'mistnost') nastavMisto(v.misto, null); else L.filtr[p] = PRAZDNY_FILTR[p];
  render();
}
function zrusVse() { nastavMisto(null, null); L.q = ''; L.filtr = Object.assign({}, PRAZDNY_FILTR); render(); }
function vyberVse() { najdi(celyFiltr()).forEach(function (k) { V.add(k.id); }); ukazSeznam(); }

/* ---------- Filtr ---------- */
function vFiltr() {
  if (!S.mista.length) return jdi('#/');
  if (!G) G = celyFiltr();
  const nazvy = function (p, f) { // jen názvy, které v dosavadním výběru opravdu jsou
    const n = K.nazvy(K.filtruj(S.knihy, f), p);
    if (G[p] && !n.some(function (x) { return K.klic(x) === K.klic(G[p]); })) G[p] = null;
    return [['', 'Všechny']].concat(n.map(function (x) { return [x, x]; }));
  };
  const umist = { misto: G.misto, mistnost: G.mistnost, bezMistnosti: G.bezMistnosti };
  const regaly = nazvy('regal', umist), police = nazvy('police', Object.assign({ regal: G.regal }, umist));
  const pole = function (p, popis, moznosti) { return '<div class="pole"><label for="g_' + p + '">' + popis + '</label><select id="g_' + p + '" name="' + p + '">' + moznosti + '</select></div>'; };
  const mistnosti = function (m) { return mistnostiMista(m.id).map(function (r) { return [r.id, r.nazev]; }); };
  const jen = function (p, popis) { return '<button type="button" data-akce="prepniFiltr" data-pole="' + p + '" aria-pressed="' + !!G[p] + '">' + popis + '</button>'; };
  podstranka('Filtr', '#/', '<form id="frm"><div class="karta vnitrek">' +
    pole('misto', 'Místo', volby([['', 'Všechna místa']].concat(serad(S.mista).map(function (m) { return [m.id, m.nazev]; })), G.misto)) +
    pole('mistnost', 'Místnost', volby([['', 'Všechny']], G.mistnost) + (G.misto ? volby(mistnosti(podleId('mista', G.misto)), G.mistnost)
      : serad(S.mista).map(function (m) { const r = mistnosti(m); return r.length ? '<optgroup label="' + h(m.nazev) + '">' + volby(r, G.mistnost) + '</optgroup>' : ''; }).join(''))) +
    pole('regal', 'Regál', volby(regaly, G.regal)) + pole('police', 'Police', volby(police, G.police)) + '</div><div class="karta vnitrek">' +
    pole('zanr', 'Žánr', volby([['', 'Všechny']].concat(serad(S.zanry).map(function (z) { return [z.id, z.nazev]; }), [['-', 'Bez žánru']]), G.zanr)) +
    pole('stav', 'Stav knihy', volby([['', 'Všechny']].concat(Object.entries(STAVY)), G.stav)) + '</div>' +
    '<div><h2>Ukázat jen</h2><div class="stitky" style="margin-top:10px">' + jen('prodej', 'Na prodej') + jen('bezMistnosti', 'Bez místnosti') + '</div></div>' +
    '<div class="lista"><div class="vedle uzsi"><button type="button" class="tl" data-akce="vymazFiltr">Vymazat</button><button class="tl hlavni" id="zobrazit">Zobrazit ' + K.pocet(najdi(G).length, 'knihu', 'knihy', 'knih') + '</button></div></div></form>');
  const frm = $('#frm');
  frm.addEventListener('change', function (e) {
    const p = e.target.name;
    G[p] = e.target.value || null;
    if (p === 'misto') G.mistnost = null;
    if (p === 'mistnost' && G.mistnost) { G.misto = podleId('mistnosti', G.mistnost).misto_id; G.bezMistnosti = false; }
    prekresliFiltr('#g_' + p);
  });
  frm.addEventListener('submit', function (e) {
    e.preventDefault();
    const g = G;
    nastavMisto(g.misto, g.mistnost);
    Object.keys(PRAZDNY_FILTR).forEach(function (p) { L.filtr[p] = g[p]; });
    jdi('#/');
  });
}
function prekresliFiltr(kam) { const y = scrollY; vFiltr(); scrollTo(0, y); $(kam).focus({ preventScroll: true }); }
function prepniFiltr(el) {
  const p = el.dataset.pole;
  G[p] = !G[p];
  if (p === 'bezMistnosti' && G[p]) G.mistnost = null;
  prekresliFiltr('[data-pole=' + p + ']');
}
function vymazFiltr() { G = Object.assign({ misto: null, mistnost: null }, PRAZDNY_FILTR); prekresliFiltr('[data-akce=vymazFiltr]'); }

/* ---------- Hromadný přesun ---------- */
function vPresun() {
  if (!V || !V.size) return jdi('#/');
  if (!M) M = { knihy: S.knihy.filter(function (k) { return V.has(k.id); }), zprava: '' };
  if (!M.knihy.length) { V = null; return jdi('#/'); }
  // Předvyplní se jen to, co mají všechny vybrané knihy společné
  const p0 = M.knihy[0], stejne = function (p) { return M.knihy.every(function (k) { return (k[p] || null) === (p0[p] || null); }); }, u = M.cil || { misto_id: p0.misto_id };
  if (!M.cil && stejne('misto_id') && stejne('mistnost_id')) {
    u.mistnost_id = p0.mistnost_id;
    if (stejne('regal')) { u.regal = p0.regal; if (stejne('police')) u.police = p0.police; }
  }
  podstranka('Přesunout ' + K.pocet(M.knihy.length, 'knihu', 'knihy', 'knih'), '#/', '<form id="frm" novalidate>' + (M.zprava ? '<div class="karta vnitrek konflikt" role="alert" id="zprava">' + M.zprava + '</div>' : '') +
    '<div class="karta vnitrek"><h2>Kam</h2><p id="kde">' + h(umisteni(u)) + '</p>' + poleUmisteni(u) + '<p class="vedlejsi mensi">Všechny vybrané knihy dostanou přesně tohle umístění. Prázdné pole se u nich vymaže.</p></div>' +
    '<p class="err" id="chyba" role="alert"></p><button class="tl hlavni" id="presunout">Přesunout ' + K.pocet(M.knihy.length, 'knihu', 'knihy', 'knih') + '</button>' +
    '<details class="karta vnitrek"><summary>Vybrané knihy</summary><ul>' + M.knihy.map(function (k) { return '<li>' + h(k.nazev) + ' <span class="vedlejsi">(' + h(umisteni(k)) + ')</span></li>'; }).join('') + '</ul></details></form>');
  nabidky();
  const frm = $('#frm');
  ['change', 'input'].forEach(function (x) { frm.addEventListener(x, zmenaUmisteni); });
  frm.addEventListener('submit', function (e) { e.preventDefault(); presun(M); });
}
const CIL = ['misto_id', 'mistnost_id', 'regal', 'police'];
function jeTam(k, cil) { return CIL.every(function (p) { return (k[p] || null) === (cil[p] || null); }); }
async function presun(m) {
  const tl = $('#presunout'), d = precti($('#frm')).data, cil = {};
  if (tl.disabled) return;
  CIL.forEach(function (p) { cil[p] = d[p] || null; });
  m.cil = cil; m.zprava = '';
  const presunout = m.knihy.filter(function (k) { return !jeTam(k, cil); }), uzTam = m.knihy.length - presunout.length, kam = umisteni(cil);
  if (!presunout.length) { $('#chyba').textContent = 'Všechny vybrané knihy už tam jsou.'; return; }
  const prazdne = [!cil.mistnost_id && 'místnosti', !cil.regal && 'regálu', !cil.police && 'police'].filter(Boolean);
  if (!await potvrd('Přesunout ' + K.pocet(presunout.length, 'knihu', 'knihy', 'knih') + '?', 'Kam: ' + kam + (prazdne.length ? ' (bez ' + prazdne.join(', ') + ')' : '') + '.' +
    (uzTam ? ' ' + K.pocet(uzTam, 'vybraná kniha už tam je', 'vybrané knihy už tam jsou', 'vybraných knih už tam je') + '.' : ''), 'Přesunout')) return;
  if (M !== m) return;
  tl.disabled = true; $('#chyba').textContent = '';
  const id = function (k) { return k.id; }, zbyva = new Map(presunout.map(function (k) { return [k.id, k]; })), jinde = [];
  let smazane = 0, chyba = '';
  try {
    for (let i = 0; i < presunout.length; i += DAVKA_PRESUNU) {
      tl.textContent = 'Přesouvám ' + Math.min(i + DAVKA_PRESUNU, presunout.length) + ' z ' + presunout.length + '…';
      const davka = presunout.slice(i, i + DAVKA_PRESUNU);
      const zmenene = await Api.zmenVic('knihy', davka, cil);
      if (stavAppky !== 'bezi') return; // odhlášení
      zmenene.forEach(function (r) { nahrad('knihy', r); zbyva.delete(r.id); });
      const chybi = davka.map(id).filter(function (x) { return zbyva.has(x); });
      if (!chybi.length) continue;
      const ted = new Map((await Api.radky('knihy', chybi)).map(function (r) { return [r.id, r]; }));
      chybi.forEach(function (x) {
        const r = ted.get(x);
        zbyva.delete(x);
        if (!r) { odeber('knihy', x); smazane++; return; }
        nahrad('knihy', r);
        if (!jeTam(r, cil)) jinde.push(r); // už tam je = můj dřívější pokus se povedl, jen nepřišla odpověď
      });
    }
  } catch (e) { chyba = popisChyby(e); }
  if (stavAppky !== 'bezi') return;
  const hotovo = presunout.length - zbyva.size - jinde.length - smazane, co = hotovo ? 'Přesunuto: ' + K.knih(hotovo) : '', smazano = smazane ? K.pocet(smazane, 'knihu mezitím někdo smazal', 'knihy mezitím někdo smazal', 'knih mezitím někdo smazal') : '';
  if (M !== m) return oznam(zbyva.size || jinde.length ? 'Přesun se nedokončil. ' + co : co); // uživatel mezitím odešel jinam
  if (!zbyva.size && !jinde.length) { V = null; oznam([co, smazano].filter(Boolean).join(', ')); return jdi('#/'); }
  if (jinde.some(function (k) { return !podleId('mista', k.misto_id) || k.mistnost_id && !podleId('mistnosti', k.mistnost_id); })) {
    try { Object.assign(S, await Api.nacti(['mista', 'mistnosti'])); } catch (e) { log('místa: ' + e.message); }
    if (M !== m) return;
  }
  m.knihy = jinde.concat(Array.from(zbyva.values())); V = new Set(m.knihy.map(id));
  m.zprava = (co ? '<p>' + co + '.</p>' : '') + (smazano ? '<p>' + smazano + '.</p>' : '') + (chyba ? '<p class="err">' + h(chyba) + ' Zbývá ' + K.knih(zbyva.size) + ', zkus to znovu.</p>' : '') +
    (jinde.length ? '<p class="err">' + K.pocet(jinde.length, 'knihu', 'knihy', 'knih') + ' mezitím změnil někdo jiný, proto se ' + (jinde.length === 1 ? 'nepřesunula. Teď je tady' : jinde.length < 5 ? 'nepřesunuly. Teď jsou tady' : 'nepřesunulo. Teď jsou tady') + ':</p><ul>' + jinde.map(function (k) { return '<li>' + h(k.nazev) + ': ' + h(umisteni(k)) + '</li>'; }).join('') + '</ul><p>Když to chceš přesunout i tak, klepni znovu na Přesunout.</p>' : '');
  render(); scrollTo(0, 0);
}
