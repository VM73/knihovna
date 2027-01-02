/* Seznam knih: hledání, filtr, řazení, výběr a hromadný přesun. Vše běží nad načtenými knihami, server se volá jen při přesunu.
   Místo a místnost filtru jsou totéž co výběr v záhlaví, ostatní filtry drží do zavření appky. */
const PRAZDNY_FILTR = { bezMistnosti: false, regal: null, police: null, autor: null, nakladatel: null, jazyk: null, zanr: null, stav: null, prodej: false, bezIsbn: false };
const PSANE = { autor: ['Autor', 'Takový autor v soupisu není.', 'Vyber autora z nabídky, nebo pole vymaž.'], nakladatel: ['Nakladatel', 'Takový nakladatel v soupisu není.', 'Vyber nakladatele z nabídky, nebo pole vymaž.'] };
const NABIDKA_MAX = 8;
const RAZENI = { nazev: 'Název', autor: 'Autor', nove: 'Naposledy přidané' };
const STAVY = { jako_nova: 'Jako nová', dobra: 'Dobrá', opotrebena: 'Opotřebená', poskozena: 'Poškozená', '-': 'Stav nezadaný' };
const DAVKA_PRESUNU = 30; // kolik knih v jednom dotazu, adresa dotazu (asi 4 kB) má omezenou délku
let L = null; // { q, filtr }
let G = null; // rozepsaný filtr na obrazovce Filtr
let V = null; // režim výběru: Set s id knih
let M = null; // hromadný přesun: { knihy: řádky tak, jak je uživatel viděl, zprava }
function zapomenSeznam() { L = { q: '', filtr: Object.assign({}, PRAZDNY_FILTR) }; G = V = M = vytazena = null; }
zapomenSeznam();

function celyFiltr() {
  const v = vyber();
  if (L.filtr.zanr && L.filtr.zanr !== '-' && !podleId('zanry', L.filtr.zanr)) L.filtr.zanr = null; // žánr mezitím někdo smazal
  return Object.assign({}, L.filtr, { misto: v.misto, mistnost: v.mistnost });
}
function nastavMisto(misto, mistnost) { // ze záhlaví i z filtru; regál a police patří k původnímu místu
  pamet('misto', { misto: misto || null, mistnost: mistnost || null });
  Object.assign(L.filtr, { bezMistnosti: false, regal: null, police: null });
}
function najdi(filtr) {
  const isbn = Isbn.naIsbn13(L.q);
  return K.filtruj(S.knihy, filtr).filter(K.hledac(L.q, isbn.chyba ? null : isbn.isbn));
}
function razeni() { const r = pamet('razeni'); return RAZENI[r] ? r : 'nazev'; }
// Hledání a výběr ukážou vždy seznam, uložená volba pohledu se tím nemění
function pohled() { return !V && !K.text(L.q) && pamet('pohled') === 'police' ? 'police' : 'seznam'; }
function prepniPohled(el) { pamet('pohled', el.dataset.pohled); ukazSeznam(); }
function volby(polozky, vybrana) { return polozky.map(function (x) { return '<option value="' + h(x[0]) + '"' + (x[0] === (vybrana || '') ? ' selected' : '') + '>' + h(x[1]) + '</option>'; }).join(''); }
function popisFiltru(f) { // [pole, text]
  const nazev = function (t, id) { const x = podleId(t, id); return x ? x.nazev : 'Neznámé'; };
  return [f.misto && ['misto', nazev('mista', f.misto)], f.mistnost && ['mistnost', nazev('mistnosti', f.mistnost)], f.bezMistnosti && ['bezMistnosti', 'Bez místnosti'], f.regal && ['regal', f.regal], f.police && ['police', f.police],
    f.autor && ['autor', f.autor], f.nakladatel && ['nakladatel', f.nakladatel], f.jazyk && ['jazyk', f.jazyk], f.zanr && ['zanr', f.zanr === '-' ? 'Bez žánru' : nazev('zanry', f.zanr)], f.stav && ['stav', STAVY[f.stav]], f.prodej && ['prodej', f.prodej === true ? 'Na prodej' : PRODEJ[f.prodej]], f.bezIsbn && ['bezIsbn', 'Bez ISBN']].filter(Boolean);
}

/* ---------- Seznam ---------- */
function vKnihy() {
  if (!S.mista.length) return hlavni('Knihy', '<div class="karta prazdno"><h2>Začni místem</h2><p>Nejdřív založ místo, kde knihy máte, třeba Doma.</p><a class="tl hlavni" href="#/mista">Přidat místo</a></div>');
  if (!S.knihy.length) return hlavni('Knihy', '<div class="karta prazdno"><h2>Zatím tu nejsou knihy</h2><a class="tl hlavni" href="#/pridat">Přidat knihu</a></div>');
  if (SIROKY.matches) return vPocitac();
  const psal = document.activeElement && document.activeElement.id === 'hledat';
  hlavni('Knihy', pripominkaZalohy() + '<div class="hledani"><input type="search" id="hledat" aria-label="Hledat název, autora, ISBN nebo číslo" placeholder="Název, autor, ISBN, číslo" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" value="' + h(L.q) + '">' +
    '<a class="tl" href="#/filtr" id="filtr"></a></div><div id="filtry"></div>' +
    '<div><div class="nad-seznamem"><p id="nalezeno" role="status"></p><div class="pohledy" role="group" aria-label="Zobrazení knih"><button data-akce="pohled" data-pohled="police">Police</button><button data-akce="pohled" data-pohled="seznam">Seznam</button></div></div>' +
    '<div class="nad-seznamem"><p class="vedlejsi mensi" id="poradi">Řazeno podle názvu, ne jako na polici.</p><select id="razeni" aria-label="Řazení">' + volby(Object.entries(RAZENI), razeni()) + '</select><button class="text" data-akce="rezimVyberu" id="rezim"></button></div></div>' +
    '<div id="vysledky"></div><div class="lista" id="vytazena" hidden></div><div class="lista" id="vyber-lista" hidden></div>');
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
  if ($('#pc')) return ukazPc();
  const f = celyFiltr(), filtry = popisFiltru(f), p = pohled(), naPolici = p === 'police', knihy = naPolici ? najdi(f) : K.serazene(najdi(f), razeni()), hledaSe = filtry.length || K.text(L.q);
  $('#filtr').textContent = filtry.length ? 'Filtr (' + filtry.length + ')' : 'Filtr';
  $('#filtry').innerHTML = hledaSe ? '<div class="stitky">' + filtry.map(function (x) { return '<button data-akce="zrusFiltr" data-pole="' + x[0] + '" aria-label="Zrušit filtr ' + h(x[1]) + '">' + h(x[1]) + '<span aria-hidden="true"> ×</span></button>'; }).join('') +
    '<button class="zrusit" data-akce="zrusVse">Zrušit vše</button></div>' : '';
  $('#nalezeno').innerHTML = '<strong id="pocet">' + K.knih(knihy.length) + '</strong>' + (hledaSe ? ' <span class="vedlejsi">z ' + S.knihy.length + '</span>' : '');
  document.querySelectorAll('[data-akce=pohled]').forEach(function (t) {
    t.setAttribute('aria-pressed', String(t.dataset.pohled === p));
    t.disabled = t.dataset.pohled === 'police' && !!(V || K.text(L.q)); // police jen bez hledání a výběru
  });
  $('#poradi').hidden = !naPolici; $('#razeni').hidden = naPolici;
  $('#rezim').textContent = V ? 'Hotovo' : 'Vybrat';
  ukazVyber();
  if (naPolici && knihy.length) return ukazPolice(knihy);
  $('#vysledky').innerHTML = !knihy.length ? '<div class="karta prazdno">' + (hledaSe ? '<h2>Nic se nenašlo</h2><p class="vedlejsi">Zkus kratší slovo, nebo zruš filtr.</p>' : '') + '</div>' : '<div class="karta" id="seznam">' + knihy.map(function (k) {
    const text = '<span class="text-knihy"><span class="nazev">' + h(k.nazev) + '</span>' + (k.autor ? '<span class="vedlejsi">' + h(k.autor) + '</span>' : '') + '<span class="vedlejsi mensi">' + h(umisteni(k)) + '</span></span>', obal = obalka(k);
    return V ? '<label class="kniha vyber"><input type="checkbox" value="' + h(k.id) + '"' + (V.has(k.id) ? ' checked' : '') + '>' + obal + text + '</label>'
      : '<a class="kniha s-obalkou" href="#/kniha/' + h(k.id) + '">' + obal + text + '</a>';
  }).join('') + '</div>';
  ukazVytazenou();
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
function vyberVse() { if (!V) V = new Set(); najdi(celyFiltr()).forEach(function (k) { V.add(k.id); }); ukazSeznam(); }

/* ---------- Filtr ---------- */
function nazvyFiltru(p, f) { // jen názvy, které v dosavadním výběru opravdu jsou
  const n = K.nazvy(K.filtruj(S.knihy, f), p);
  if (G[p] && !n.some(function (x) { return K.klic(x) === K.klic(G[p]); })) G[p] = null;
  return [['', 'Všechny']].concat(n.map(function (x) { return [x, x]; }));
}
function volbyZanru() { return [['', 'Všechny']].concat(serad(S.zanry).map(function (z) { return [z.id, z.nazev]; }), [['-', 'Bez žánru']]); }
function ulozFiltr(g) { nastavMisto(g.misto, g.mistnost); Object.keys(PRAZDNY_FILTR).forEach(function (p) { L.filtr[p] = g[p]; }); }
function napsanyFiltr(p, text) { // autor, nakladatel: platí jen hodnota ze soupisu
  G.psano[p] = text;
  G[p] = hodnotyPole(p).find(function (x) { return K.bezDia(x) === K.bezDia(text); }) || null;
  $('#n_' + p).innerHTML = nabidkaPole(p); $('#e_' + p).textContent = '';
}
function vFiltr() {
  if (!S.mista.length || SIROKY.matches) return jdi('#/');
  if (!G) G = novyFiltr(celyFiltr());
  const umist = { misto: G.misto, mistnost: G.mistnost, bezMistnosti: G.bezMistnosti };
  const regaly = nazvyFiltru('regal', umist), police = nazvyFiltru('police', Object.assign({ regal: G.regal }, umist)), jazyky = nazvyFiltru('jazyk', {});
  const pole = function (p, popis, moznosti) { return '<div class="pole"><label for="g_' + p + '">' + popis + '</label><select id="g_' + p + '" name="' + p + '">' + moznosti + '</select></div>'; };
  const mistnosti = function (m) { return mistnostiMista(m.id).map(function (r) { return [r.id, r.nazev]; }); };
  const jen = function (p, popis) { return '<button type="button" data-akce="prepniFiltr" data-pole="' + p + '" aria-pressed="' + !!G[p] + '">' + popis + '</button>'; };
  podstranka('Filtr', '#/', '<form id="frm"><div class="karta vnitrek">' +
    pole('misto', 'Místo', volby([['', 'Všechna místa']].concat(serad(S.mista).map(function (m) { return [m.id, m.nazev]; })), G.misto)) +
    pole('mistnost', 'Místnost', volby([['', 'Všechny']], G.mistnost) + (G.misto ? volby(mistnosti(podleId('mista', G.misto)), G.mistnost)
      : serad(S.mista).map(function (m) { const r = mistnosti(m); return r.length ? '<optgroup label="' + h(m.nazev) + '">' + volby(r, G.mistnost) + '</optgroup>' : ''; }).join(''))) +
    pole('regal', 'Regál', volby(regaly, G.regal)) + pole('police', 'Police', volby(police, G.police)) + '</div><div class="karta vnitrek">' + polePsane('autor') + polePsane('nakladatel') +
    pole('jazyk', 'Jazyk', volby(jazyky, G.jazyk)) +
    pole('zanr', 'Žánr', volby(volbyZanru(), G.zanr)) +
    pole('stav', 'Stav knihy', volby([['', 'Všechny']].concat(Object.entries(STAVY)), G.stav)) + '</div>' +
    '<div><h2>Ukázat jen</h2><div class="stitky" style="margin-top:10px">' + jen('prodej', 'Na prodej') + jen('bezMistnosti', 'Bez místnosti') + jen('bezIsbn', 'Bez ISBN') + '</div></div>' +
    '<div class="lista"><div class="vedle uzsi"><button type="button" class="tl" data-akce="vymazFiltr">Vymazat</button><button class="tl hlavni" id="zobrazit">' + textZobrazit() + '</button></div></div></form>');
  const frm = $('#frm');
  frm.addEventListener('change', function (e) {
    const p = e.target.name;
    if (PSANE[p]) return; // vyřídí input
    G[p] = e.target.value || null;
    if (p === 'misto') G.mistnost = null;
    if (p === 'mistnost' && G.mistnost) { G.misto = podleId('mistnosti', G.mistnost).misto_id; G.bezMistnosti = false; }
    prekresliFiltr('#g_' + p);
  });
  frm.addEventListener('input', function (e) {
    const p = e.target.name;
    if (!PSANE[p]) return;
    napsanyFiltr(p, e.target.value);
    $('#zobrazit').textContent = textZobrazit();
  });
  frm.addEventListener('submit', function (e) {
    e.preventDefault();
    const g = G, nevybrane = Object.keys(PSANE).find(function (p) { return !G[p] && K.text(G.psano[p]); });
    if (nevybrane) { $('#e_' + nevybrane).textContent = PSANE[nevybrane][2]; $('#g_' + nevybrane).focus(); return; }
    ulozFiltr(g);
    jdi('#/');
  });
}
function novyFiltr(f) { return Object.assign(f, { psano: { autor: f.autor || '', nakladatel: f.nakladatel || '' } }); }
function textZobrazit() { return 'Zobrazit ' + K.pocet(najdi(G).length, 'knihu', 'knihy', 'knih'); }
// Autor a nakladatel: píše se, ale platí jen hodnota, která v soupisu opravdu je
function hodnotyPole(p) { return p === 'autor' ? K.jmenaAutoru(S.knihy) : K.nazvy(S.knihy, p); }
function nabidkaPole(p) {
  if (G[p] || !K.text(G.psano[p])) return '';
  const n = K.naseptej(hodnotyPole(p), G.psano[p]);
  if (!n.length) return '<p class="vedlejsi mensi">' + PSANE[p][1] + '</p>';
  return '<div class="stitky">' + n.slice(0, NABIDKA_MAX).map(function (x) { return '<button type="button" data-akce="vyberHodnotu" data-pole="' + p + '" data-hodnota="' + h(x) + '">' + h(x) + '</button>'; }).join('') + '</div>' +
    (n.length > NABIDKA_MAX ? '<p class="vedlejsi mensi">A ještě ' + (n.length - NABIDKA_MAX) + ', piš dál.</p>' : '');
}
function polePsane(p) {
  return '<div class="pole"><label for="g_' + p + '">' + PSANE[p][0] + '</label><input type="search" id="g_' + p + '" name="' + p + '" value="' + h(G.psano[p]) + '" placeholder="Všichni, nebo začni psát" autocomplete="off" autocorrect="off" spellcheck="false" aria-describedby="e_' + p + '">' +
    '<div id="n_' + p + '" role="status">' + nabidkaPole(p) + '</div><p class="err" id="e_' + p + '" role="alert"></p></div>';
}
function vyberHodnotu(el) { const p = el.dataset.pole; G[p] = G.psano[p] = el.dataset.hodnota; prekresliFiltr('#zobrazit'); }
function prekresliFiltr(kam) {
  if ($('#pc')) return pouzijFiltr(true); // na počítači platí filtr hned
  const y = scrollY; vFiltr(); scrollTo(0, y); $(kam).focus({ preventScroll: true });
}
function prepniFiltr(el) {
  const p = el.dataset.pole;
  G[p] = !G[p];
  if (p === 'bezMistnosti' && G[p]) G.mistnost = null;
  prekresliFiltr('[data-pole=' + p + ']');
}
function vymazFiltr() { G = novyFiltr(Object.assign({ misto: null, mistnost: null }, PRAZDNY_FILTR)); prekresliFiltr('[data-akce=vymazFiltr]'); }

/* ---------- Hromadný přesun ---------- */
// Na počítači (M.vse) jde změnit i žánr, stav a prodejní stav, pravidla jsou stejná.
const DALSI_CIL = { zanr_id: 'Žánr', stav: 'Stav', prodejni_stav: 'Prodej' };
function nazevHodnoty(p, v) { return p === 'zanr_id' ? (podleId('zanry', v) || {}).nazev || 'neznámý' : p === 'stav' ? STAVY[v] : p === 'prodejni_stav' ? PRODEJ[v] : v; }
function popisKnihy(k) { return umisteni(k) + (M.vse ? Object.keys(DALSI_CIL).filter(function (p) { return k[p]; }).map(function (p) { return ', ' + nazevHodnoty(p, k[p]); }).join('') : ''); }
// M.cil obsahuje jen to, co se má změnit: pole v něm není = beze změny, null = vymazat.
function spolecne(p) { // společná hodnota vybraných knih, null = všude prázdno, undefined = různé
  const x = M.knihy[0][p] || null;
  return M.knihy.every(function (k) { return (k[p] || null) === x; }) ? x : undefined;
}
function jinam(k, cil) { return !!cil.misto_id && k.misto_id !== cil.misto_id; }
// Co se u knihy opravdu změní. Změna místa bez vybrané místnosti místnost vymaže, patří k původnímu místu.
function zmenaKnihy(k, cil) {
  const z = jinam(k, cil) ? { misto_id: cil.misto_id, mistnost_id: cil.mistnost_id || null } : {};
  ['mistnost_id', 'regal', 'police'].concat(Object.keys(DALSI_CIL)).forEach(function (p) { if (p in cil && (k[p] || null) !== cil[p]) z[p] = cil[p]; });
  return z;
}
function jeTam(k, cil) { return !Object.keys(zmenaKnihy(k, cil)).length; }
function coVymaze(knihy, cil) { // věty do formuláře i do potvrzení
  const maz = function (p, popis, kde, proc) {
    const n = knihy.filter(function (k) { const z = zmenaKnihy(k, cil); return (!kde || kde(k)) && k[p] && p in z && !z[p]; }).length;
    return n && 'U ' + n + (n === 1 ? ' knihy' : ' knih') + ' se vymaže ' + popis + (proc || '') + '.';
  };
  return [maz('mistnost_id', 'místnost', function (k) { return jinam(k, cil); }, ', protože patří k původnímu místu'), maz('mistnost_id', 'místnost', function (k) { return !jinam(k, cil); }), maz('regal', 'regál'), maz('police', 'police'), maz('zanr_id', 'žánr'), maz('stav', 'stav')].filter(Boolean);
}
function popisCile(knihy, cil) {
  const nazev = function (t, id) { return (podleId(t, id) || {}).nazev; }, pryc = knihy.filter(function (k) { return jinam(k, cil); }).length;
  const text = function (p) { return !(p in cil) ? 'beze změny' : cil[p] || 'vymazat'; };
  return ['Místo: ' + (pryc ? nazev('mista', cil.misto_id) : 'beze změny'),
    'Místnost: ' + (cil.mistnost_id ? nazev('mistnosti', cil.mistnost_id) : 'mistnost_id' in cil ? 'vymazat' : !pryc ? 'beze změny' : pryc === knihy.length ? 'bez místnosti' : 'bez místnosti, u knih, které už tam jsou, beze změny'),
    'Regál: ' + text('regal'), 'Police: ' + text('police')].concat(M.vse ? Object.entries(DALSI_CIL).map(function (x) { return x[1] + ': ' + (cil[x[0]] ? nazevHodnoty(x[0], cil[x[0]]) : text(x[0])); }) : []);
}
function nazvyCile(p, cil) { // už použité názvy tam, kam knihy půjdou
  const misto = cil.misto_id || spolecne('misto_id'), r = 'mistnost_id' in cil ? cil.mistnost_id : cil.misto_id && M.knihy.some(function (k) { return jinam(k, cil); }) ? null : spolecne('mistnost_id');
  const regal = p === 'police' && ('regal' in cil ? cil.regal : spolecne('regal'));
  return misto ? K.nazvy(S.knihy.filter(function (k) { return k.misto_id === misto && (r === undefined || (k.mistnost_id || null) === r) && (!regal || K.klic(k.regal) === K.klic(regal)); }), p) : [];
}
function bezeZmeny(p, t) {
  const x = spolecne(p);
  return 'Beze změny (' + (x === undefined ? 'různé' : x === null ? 'nevyplněno' : DALSI_CIL[p] ? nazevHodnoty(p, x) : t ? (podleId(t, x) || {}).nazev || 'neznámé' : x) + ')';
}
function volbyMistnosti(cil) {
  const pryc = M.knihy.filter(function (k) { return jinam(k, cil); }), zustavaji = M.knihy.filter(function (k) { return !jinam(k, cil); }), misto = cil.misto_id || spolecne('misto_id');
  const ted = pryc.length ? null : spolecne('mistnost_id');
  return volby([['', !pryc.length ? bezeZmeny('mistnost_id', 'mistnosti') : zustavaji.length ? 'Přesunuté bez místnosti, ostatní beze změny' : 'Bez místnosti']]
    .concat(misto ? mistnostiMista(misto).filter(function (r) { return r.id !== ted; }).map(function (r) { return [r.id, r.nazev]; }) : [])
    .concat(zustavaji.some(function (k) { return k.mistnost_id; }) ? [['-', 'Vymazat místnost']] : []), cil.mistnost_id === null ? '-' : cil.mistnost_id);
}
function ukazCil() { // nabídky názvů, tlačítka Vymazat a věty o mazání
  const frm = $('#frm'), cil = M.cil;
  ['regal', 'police'].forEach(function (p) {
    const maze = cil[p] === null, el = $('#n_' + p);
    frm[p].placeholder = maze ? 'Vymaže se' : bezeZmeny(p);
    const html = nazvyCile(p, cil).map(function (n) { return '<button type="button" data-akce="nabidka" data-pole="' + p + '" data-hodnota="' + h(n) + '" aria-pressed="' + (K.klic(n) === K.klic(frm[p].value)) + '">' + h(n) + '</button>'; }).join('') +
      (maze || M.knihy.some(function (k) { return k[p]; }) ? '<button type="button" data-akce="vymazPole" data-pole="' + p + '" aria-pressed="' + maze + '">' + (p === 'regal' ? 'Vymazat regál' : 'Vymazat polici') + '</button>' : '');
    if (el.dataset.html === html) return; // překreslení mezi stiskem a puštěním by klepnutí zahodilo
    el.dataset.html = el.innerHTML = html;
    el.hidden = !html;
  });
  const text = coVymaze(M.knihy, cil).join(' ');
  if ($('#vymaze').textContent !== text) $('#vymaze').textContent = text;
}
function zmenaCile(e) {
  const p = e.target.name, frm = $('#frm'), cil = M.cil, v = e.target.value;
  if (DALSI_CIL[p]) { if (v === '-') cil[p] = null; else if (v) cil[p] = v; else delete cil[p]; $('#chyba').textContent = ''; return ukazCil(); }
  if (!CIL.includes(p)) return;
  if (p === 'misto_id') { delete cil.mistnost_id; if (v) cil.misto_id = v; else delete cil.misto_id; frm.mistnost_id.innerHTML = volbyMistnosti(cil); }
  else if (p === 'mistnost_id') {
    if (v === '-') cil.mistnost_id = null; else if (v) { cil.mistnost_id = v; cil.misto_id = podleId('mistnosti', v).misto_id; } // místnost určuje i místo, kdyby knihu mezitím někdo přesunul
    else { delete cil.mistnost_id; if (!frm.misto_id.value) delete cil.misto_id; }
  } else if (K.text(v)) cil[p] = K.text(v); else if (cil[p] !== null) delete cil[p]; // prázdné pole = beze změny, maže jen tlačítko Vymazat
  $('#chyba').textContent = '';
  ukazCil();
}
function vymazPole(el) {
  const p = el.dataset.pole;
  if (M.cil[p] === null) delete M.cil[p]; else { M.cil[p] = null; $('#frm')[p].value = ''; }
  ukazCil(); $('[data-akce=vymazPole][data-pole=' + p + ']').focus({ preventScroll: true });
}
function vPresun() {
  if (!V || !V.size) return jdi('#/');
  if (!M) M = { knihy: S.knihy.filter(function (k) { return V.has(k.id); }), zprava: '', cil: {}, vse: SIROKY.matches };
  if (!M.knihy.length) { V = null; return jdi('#/'); }
  const cil = M.cil, misto = spolecne('misto_id');
  if (cil.misto_id && !podleId('mista', cil.misto_id)) { delete cil.misto_id; delete cil.mistnost_id; } // smazané jinde
  if (cil.mistnost_id && !podleId('mistnosti', cil.mistnost_id)) delete cil.mistnost_id;
  if (cil.zanr_id && !podleId('zanry', cil.zanr_id)) delete cil.zanr_id;
  const kolik = K.pocet(M.knihy.length, 'knihu', 'knihy', 'knih'), dalsi = function (p, hodnoty, maze) {
    return '<div class="pole"><label for="f_' + p + '">' + DALSI_CIL[p] + '</label><select id="f_' + p + '" name="' + p + '">' + volby([['', bezeZmeny(p)]].concat(hodnoty, maze && M.knihy.some(function (k) { return k[p]; }) ? [['-', 'Vymazat']] : []), cil[p] === null ? '-' : cil[p]) + '</select></div>';
  };
  podstranka((M.vse ? 'Hromadně změnit ' : 'Přesunout ') + kolik, '#/', '<form id="frm" novalidate>' + (M.zprava ? '<div class="karta vnitrek konflikt" role="alert" id="zprava">' + M.zprava + '</div>' : '') +
    '<div class="karta vnitrek presun"><h2>Kam</h2><p class="vedlejsi mensi">Změní se jen to, co tady vybereš.</p>' +
    '<div class="pole"><label for="f_misto_id">Místo</label><select id="f_misto_id" name="misto_id">' + volby([['', bezeZmeny('misto_id', 'mista')]].concat(serad(S.mista).filter(function (m) { return m.id !== misto; }).map(function (m) { return [m.id, m.nazev]; })), cil.misto_id) + '</select></div>' +
    '<div class="pole"><label for="f_mistnost_id">Místnost</label><select id="f_mistnost_id" name="mistnost_id">' + volbyMistnosti(cil) + '</select></div>' +
    pole(['regal', 'Regál'], cil.regal) + '<div class="stitky" id="n_regal" hidden></div>' + pole(['police', 'Police'], cil.police) + '<div class="stitky" id="n_police" hidden></div>' +
    (M.vse ? '<h2>Další údaje</h2>' + dalsi('zanr_id', serad(S.zanry).map(function (z) { return [z.id, z.nazev]; }), true) + dalsi('stav', Object.entries(STAVY).filter(function (x) { return x[0] !== '-'; }), true) + dalsi('prodejni_stav', Object.entries(PRODEJ)) : '') +
    '<p id="vymaze" role="status"></p></div>' +
    '<p class="err" id="chyba" role="alert"></p><button class="tl hlavni" id="presunout">' + (M.vse ? 'Změnit ' : 'Přesunout ') + kolik + '</button>' +
    '<details class="karta vnitrek"><summary>Vybrané knihy</summary><ul>' + M.knihy.map(function (k) { return '<li>' + h(k.nazev) + ' <span class="vedlejsi">(' + h(popisKnihy(k)) + ')</span></li>'; }).join('') + '</ul></details></form>');
  ukazCil();
  const frm = $('#frm');
  ['change', 'input'].forEach(function (x) { frm.addEventListener(x, zmenaCile); });
  frm.addEventListener('submit', function (e) { e.preventDefault(); presun(M); });
}
const CIL = ['misto_id', 'mistnost_id', 'regal', 'police'];
async function presun(m) {
  const tl = $('#presunout'), cil = Object.assign({}, m.cil);
  if (tl.disabled) return;
  ['regal', 'police'].forEach(function (p) { if (cil[p]) cil[p] = K.sjednot(cil[p], nazvyCile(p, cil)); }); // „regál 1“ se uloží jako existující „Regál 1“
  if (!Object.keys(cil).length) { $('#chyba').textContent = 'Vyber, co se má změnit.'; return; }
  const presunout = m.knihy.filter(function (k) { return !jeTam(k, cil); }), uzTam = m.knihy.length - presunout.length;
  if (!presunout.length) { $('#chyba').textContent = m.vse ? 'Všechny vybrané knihy už to tak mají.' : 'Všechny vybrané knihy už tam jsou.'; return; }
  if (!await potvrd((m.vse ? 'Změnit ' : 'Přesunout ') + K.pocet(presunout.length, 'knihu', 'knihy', 'knih') + '?', popisCile(m.knihy, cil).concat(coVymaze(presunout, cil),
    uzTam ? m.vse ? 'U ' + uzTam + (uzTam === 1 ? ' vybrané knihy' : ' vybraných knih') + ' se nic nezmění.' : K.pocet(uzTam, 'vybraná kniha už tam je', 'vybrané knihy už tam jsou', 'vybraných knih už tam je') + '.' : []).join('\n'), m.vse ? 'Změnit' : 'Přesunout')) return;
  if (M !== m) return;
  m.zprava = ''; tl.disabled = true; $('#chyba').textContent = '';
  const id = function (k) { return k.id; }, zbyva = new Map(presunout.map(function (k) { return [k.id, k]; })), jinde = [];
  let smazane = 0, chyba = '';
  try {
    // Knihy, které místo mění, a ty, které v něm už jsou, mají jiný zápis. Co je beze změny, se neposílá.
    const bezMista = Object.assign({}, cil); delete bezMista.misto_id;
    const davky = [[true, Object.assign({}, cil, { mistnost_id: cil.mistnost_id || null })], [false, bezMista]].flatMap(function (x) {
      const knihy = presunout.filter(function (k) { return jinam(k, cil) === x[0]; }), d = [];
      for (let i = 0; i < knihy.length; i += DAVKA_PRESUNU) d.push([knihy.slice(i, i + DAVKA_PRESUNU), x[1]]);
      return d;
    });
    let poslano = 0;
    for (const x of davky) {
      const davka = x[0];
      tl.textContent = (m.vse ? 'Měním ' : 'Přesouvám ') + (poslano += davka.length) + ' z ' + presunout.length + '…';
      const zmenene = await Api.zmenVic('knihy', davka, x[1]);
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
  const hotovo = presunout.length - zbyva.size - jinde.length - smazane, co = hotovo ? (m.vse ? 'Změněno: ' : 'Přesunuto: ') + K.knih(hotovo) : '', smazano = smazane ? K.pocet(smazane, 'knihu mezitím někdo smazal', 'knihy mezitím někdo smazal', 'knih mezitím někdo smazal') : '';
  if (M !== m) return oznam(zbyva.size || jinde.length ? (m.vse ? 'Změna se nedokončila. ' : 'Přesun se nedokončil. ') + co : co); // uživatel mezitím odešel jinam
  if (!zbyva.size && !jinde.length) { V = null; oznam([co, smazano].filter(Boolean).join(', ')); return jdi('#/'); }
  if (jinde.some(function (k) { return !podleId('mista', k.misto_id) || k.mistnost_id && !podleId('mistnosti', k.mistnost_id); })) {
    try { Object.assign(S, await Api.nacti(['mista', 'mistnosti'])); } catch (e) { log('místa: ' + e.message); }
    if (M !== m) return;
  }
  m.knihy = jinde.concat(Array.from(zbyva.values())); V = new Set(m.knihy.map(id));
  m.zprava = (co ? '<p>' + co + '.</p>' : '') + (smazano ? '<p>' + smazano + '.</p>' : '') + (chyba ? '<p class="err">' + h(chyba) + ' Zbývá ' + K.knih(zbyva.size) + ', zkus to znovu.</p>' : '') +
    (jinde.length ? '<p class="err">' + K.pocet(jinde.length, 'knihu', 'knihy', 'knih') + ' mezitím změnil někdo jiný, proto se ' + (m.vse ? (jinde.length === 1 ? 'nezměnila. Teď má' : jinde.length < 5 ? 'nezměnily. Teď mají' : 'nezměnilo. Teď mají') : jinde.length === 1 ? 'nepřesunula. Teď je tady' : jinde.length < 5 ? 'nepřesunuly. Teď jsou tady' : 'nepřesunulo. Teď jsou tady') + ':</p><ul>' + jinde.map(function (k) { return '<li>' + h(k.nazev) + ': ' + h(popisKnihy(k)) + '</li>'; }).join('') + '</ul><p>Když to chceš ' + (m.vse ? 'změnit i tak, klepni znovu na Změnit' : 'přesunout i tak, klepni znovu na Přesunout') + '.</p>' : '');
  render(); scrollTo(0, 0);
}
