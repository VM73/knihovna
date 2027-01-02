/* Počítač, od šířky 1024 px: vlevo místa, uprostřed filtry, police a tabulka, vpravo detail. Pod 1280 px se detail otevře přes tabulku (app.css).
   Filtr, výběr, hromadná změna i ukládání jsou společné s telefonem (seznam.js, app.js). Kniha v detailu je vytazena z hrbety.js. */
const SIROKY = matchMedia('(min-width: 1024px)');
const POCITAC = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)'); // s myší; iPad na šířku má skener dál
const PRODEJ = { nechat: 'Nechat', na_prodej: 'Na prodej', nabidnuto: 'Nabídnuto', prodano: 'Prodáno' };
const SLOUPCE = { nazev: 'Název', autor: 'Autor', zanr: 'Žánr', umisteni: 'Umístění', prodej: 'Prodej' };
let detailOtevreny = false; // platí jen pod 1280 px
let zobrazene = []; // id knih v pořadí tabulky
let posledniZaskrtnuta = null;
let cekaIsbn = null; // ISBN z hledání, které se má založit na obrazovce Přidat

SIROKY.addEventListener('change', function () { // rozepsanou úpravu změna velikosti okna nezahodí, rozložení se přepne po jejím zavření
  if (stavAppky === 'bezi' && /^(#\/(filtr)?)?$/.test(location.hash) && !$('dialog') && !(F && spinavy())) render();
});

/* ---------- Kostra ---------- */
function vPocitac() {
  G = novyFiltr(celyFiltr());
  hlavni('Knihy', '<div id="pc"><nav id="pc-mista" aria-label="Místa"></nav><section id="pc-stred">' + pripominkaZalohy() + '<div><h2 id="pc-nadpis"></h2><p class="vedlejsi mensi">Hřbety jsou řazené podle názvu, ne jako na polici.</p></div><form id="pc-filtry" autocomplete="off"></form><div id="police" tabindex="0" role="group" aria-label="Police"></div>' +
    '<div class="nad-tabulkou"><p role="status" id="vybrano"></p><button class="text" data-akce="zrusVyber" id="zrus-vyber">Zrušit výběr</button><button class="tl" data-akce="presunVybrane" id="hromadne">Hromadně změnit</button></div>' +
    '<table id="tabulka"><colgroup><col style="width:44px"><col style="width:23%"><col style="width:15%"><col style="width:12.5%"><col><col style="width:12.5%"><col style="width:72px"></colgroup><thead><tr></tr></thead><tbody id="seznam"></tbody></table><div id="nic"></div></section><aside id="pc-detail" aria-label="Detail knihy"></aside></div>');
  $('.zahlavi').insertAdjacentHTML('beforeend', '<input type="search" id="hledat" aria-label="Hledat název, autora, ISBN nebo číslo" placeholder="Název, autor, ISBN nebo číslo  ( / )" autocomplete="off" spellcheck="false" value="' + h(L.q) + '">');
  const hledat = $('#hledat'), telo = $('#seznam'), filtry = $('#pc-filtry');
  hledat.addEventListener('input', function () { L.q = hledat.value; ukazPc(); });
  hledat.addEventListener('keydown', function (e) { if (e.key === 'Enter') najdiEnterem(hledat); });
  filtry.addEventListener('submit', function (e) { e.preventDefault(); });
  filtry.addEventListener('input', function (e) {
    const p = e.target.name;
    if (!PSANE[p]) return;
    const bylo = G[p];
    napsanyFiltr(p, e.target.value);
    if (G[p] !== bylo) pouzijFiltr();
  });
  filtry.addEventListener('change', function (e) {
    const p = e.target.name, v = e.target.value;
    if (PSANE[p]) return;
    G[p] = p === 'prodej' && v === 'na_prodej' ? true : v || null; // true = stejný filtr „Na prodej“ jako v telefonu
    pouzijFiltr(true);
  });
  filtry.addEventListener('focusout', function (e) { // hláška až po odchodu z pole i z nabídky, jinak by nabídka při klepnutí uskočila
    const p = e.target.name, obal = e.target.closest('.pole');
    if (PSANE[p] && !G[p] && K.text(e.target.value) && !obal.contains(e.relatedTarget)) $('#e_' + p).textContent = PSANE[p][2];
  });
  telo.addEventListener('click', function (e) {
    const tr = e.target.closest('tr');
    if (e.target.type === 'checkbox') return zaskrtni(e.target, e.shiftKey);
    if (tr && !tr.classList.contains('uprava') && !e.target.closest('button, label')) vyberKnihu(tr.dataset.id, true);
  });
  telo.addEventListener('dblclick', function (e) {
    const tr = e.target.closest('tr');
    if (tr && !tr.classList.contains('uprava') && !e.target.closest('label, .male')) upravRadekTabulky(tr);
  });
  $('#tabulka thead').addEventListener('change', function (e) { if (e.target.checked) vyberVse(); else { najdi(celyFiltr()).forEach(function (k) { if (V) V.delete(k.id); }); ukazPc(); } });
  ukazPc(true);
}
function ukazPc(iFiltry) { // rozepsaná úprava v řádku přežije
  const f = celyFiltr(), knihy = najdi(f);
  if (vytazena && !podleId('knihy', vytazena)) vytazena = null;
  if (V) { V = new Set(Array.from(V).filter(function (id) { return podleId('knihy', id); })); if (!V.size) V = null; }
  $('#pc-nadpis').textContent = nazevVyberu();
  ukazMistaPc();
  if (iFiltry) ukazFiltryPc();
  $('#zrus-filtry').hidden = !popisFiltru(Object.assign({}, f, { misto: null, mistnost: null })).length && !K.text(L.q);
  $('#police').innerHTML = htmlPolicVRade(knihy); $('#police').hidden = !knihy.length;
  ukazTabulku(knihy); ukazDetailPc(); nactiPismoHrbetu();
}
function ukazMistaPc() {
  const v = vyber();
  const pocet = function (misto, mistnost) { return S.knihy.filter(function (k) { return (!misto || k.misto_id === misto) && (!mistnost || k.mistnost_id === mistnost); }).length; };
  const radek = function (misto, mistnost, nazev) {
    return '<button data-akce="vyberMisto" data-misto="' + h(misto) + '" data-mistnost="' + h(mistnost) + '" aria-pressed="' + ((v.misto || '') === misto && (v.mistnost || '') === mistnost) + '"' + (mistnost ? ' class="mistnost"' : '') + '><span>' + h(nazev) + '</span> <span>' + pocet(misto, mistnost) + '</span></button>';
  };
  const html = '<h2>Místo</h2>' + radek('', '', 'Všechna místa') + serad(S.mista).map(function (m) {
    return radek(m.id, '', m.nazev) + mistnostiMista(m.id).map(function (r) { return radek(m.id, r.id, r.nazev); }).join('');
  }).join('') + '<a class="tl" href="#/mista">Upravit místa</a>';
  const el = $('#pc-mista'), a = document.activeElement, kde = el.contains(a) && a.dataset.akce && [a.dataset.misto, a.dataset.mistnost].join();
  el.innerHTML = html;
  if (kde) el.querySelectorAll('button').forEach(function (t) { if ([t.dataset.misto, t.dataset.mistnost].join() === kde) t.focus({ preventScroll: true }); });
}
function vyberMisto(el) { nastavMisto(el.dataset.misto, el.dataset.mistnost); G = novyFiltr(celyFiltr()); ukazPc(true); }
function ukazFiltryPc() {
  const umist = { misto: G.misto, mistnost: G.mistnost, bezMistnosti: G.bezMistnosti }, a = document.activeElement, kde = $('#pc-filtry').contains(a) && a.id;
  const regaly = nazvyFiltru('regal', umist), police = nazvyFiltru('police', Object.assign({ regal: G.regal }, umist)), jazyky = nazvyFiltru('jazyk', {});
  const pole = function (p, popis, moznosti, v) { return '<div class="pole"><label for="g_' + p + '">' + popis + '</label><select id="g_' + p + '" name="' + p + '">' + volby(moznosti, v === undefined ? G[p] : v) + '</select></div>'; };
  const jen = function (p, popis) { return '<button type="button" id="g_' + p + '" data-akce="prepniFiltr" data-pole="' + p + '" aria-pressed="' + !!G[p] + '">' + popis + '</button>'; };
  $('#pc-filtry').innerHTML = polePsane('autor') + polePsane('nakladatel') + pole('zanr', 'Žánr', volbyZanru()) + pole('jazyk', 'Jazyk', jazyky) + pole('regal', 'Regál', regaly) + pole('police', 'Police', police) +
    pole('stav', 'Stav', [['', 'Všechny']].concat(Object.entries(STAVY))) + pole('prodej', 'Prodej', [['', 'Všechny']].concat(Object.entries(PRODEJ)), G.prodej === true ? 'na_prodej' : G.prodej || '') +
    '<div class="stitky">' + jen('bezIsbn', 'Bez ISBN') + jen('bezMistnosti', 'Bez místnosti') + '<button type="button" class="zrusit" id="zrus-filtry" data-akce="zrusFiltryPc">Zrušit filtry</button></div>';
  ['autor', 'nakladatel'].forEach(function (p) { $('#g_' + p).placeholder = 'Všichni'; });
  if (kde && $('#' + kde)) $('#' + kde).focus({ preventScroll: true });
}
function pouzijFiltr(iFiltry) { ulozFiltr(G); ukazPc(iFiltry); }
function zrusFiltryPc() { L.q = ''; $('#hledat').value = ''; L.filtr = Object.assign({}, PRAZDNY_FILTR); G = novyFiltr(celyFiltr()); ukazPc(true); $('#hledat').focus({ preventScroll: true }); }

/* ---------- Tabulka ---------- */
function textProdeje(k) { return PRODEJ[k.prodejni_stav] + (k.cena_kc && k.prodejni_stav !== 'nechat' ? ', ' + k.cena_kc + ' Kč' : ''); }
function nazevZanru(k) { return k.zanr_id && (podleId('zanry', k.zanr_id) || {}).nazev || ''; }
function razeniTabulky() { const r = pamet('tabulka') || {}; return SLOUPCE[r.sloupec] ? r : { sloupec: 'nazev', dolu: false }; }
function seradTabulku(el) {
  const r = razeniTabulky(), s = el.dataset.sloupec;
  pamet('tabulka', { sloupec: s, dolu: r.sloupec === s && !r.dolu });
  ukazPc(); $('[data-sloupec=' + s + ']').focus({ preventScroll: true });
}
function ukazTabulku(knihy) {
  const r = razeniTabulky(), v = vyber(), poradi = function (k) { return String(Object.keys(PRODEJ).indexOf(k.prodejni_stav) + 1); };
  const hodnota = { nazev: function (k) { return k.nazev; }, autor: function (k) { return K.prijmeni(k.autor); }, zanr: nazevZanru, umisteni: umisteni, prodej: poradi }[r.sloupec];
  const serazene = K.seradPodle(knihy, hodnota, r.dolu), telo = $('#seznam'), uprava = F && F.radek && telo.querySelector('.uprava'), fokus = uprava && uprava.contains(document.activeElement) && document.activeElement;
  zobrazene = serazene.map(function (k) { return k.id; });
  if (uprava) uprava.remove();
  $('#tabulka thead tr').innerHTML = '<th><label class="zas"><input type="checkbox" id="vse" aria-label="Vybrat všechny zobrazené"></label></th>' + Object.entries(SLOUPCE).map(function (s) {
    const on = r.sloupec === s[0];
    return '<th' + (on ? ' aria-sort="' + (r.dolu ? 'descending' : 'ascending') + '"' : '') + '><button data-akce="seradTabulku" data-sloupec="' + s[0] + '">' + s[1] + (on ? '<span aria-hidden="true"> ' + (r.dolu ? '▾' : '▴') + '</span>' : '') + '</button></th>';
  }).join('') + '<th><span class="skryte">Úprava</span></th>';
  telo.innerHTML = serazene.map(function (k) {
    const bunka = function (x) { return '<td>' + h(x) + '</td>'; };
    return '<tr data-id="' + h(k.id) + '"' + (k.id === vytazena ? ' aria-current="true"' : '') + (V && V.has(k.id) ? ' class="vybrany"' : '') + '><td><label class="zas"><input type="checkbox" value="' + h(k.id) + '" aria-label="Vybrat ' + h(k.nazev) + '"' + (V && V.has(k.id) ? ' checked' : '') + '></label></td>' +
      '<td><button class="nazev" data-akce="otevriKnihu" data-id="' + h(k.id) + '">' + h(k.nazev) + '</button></td>' + bunka(k.autor) + bunka(nazevZanru(k)) + bunkaUmisteni(k, v) + bunka(textProdeje(k)) +
      '<td><button class="male" data-akce="upravRadekTabulky" data-id="' + h(k.id) + '" aria-label="Upravit ' + h(k.nazev) + '">Upravit</button></td></tr>';
  }).join('');
  if (uprava) {
    const tr = radekTabulky(F.id);
    if (tr) tr.replaceWith(uprava); else telo.prepend(uprava); // filtr knihu schoval, rozepsaná úprava zůstává nahoře
    if (fokus) fokus.focus({ preventScroll: true });
  }
  const isbn = Isbn.naIsbn13(L.q).isbn;
  $('#nic').innerHTML = knihy.length ? '' : '<div class="karta prazdno"><h2>Nic se nenašlo</h2><p class="vedlejsi">Zkus kratší slovo, nebo zruš filtr či místo.</p>' + (isbn && !K.stejne(S.knihy, { isbn: isbn }).length ? '<button class="tl" data-akce="pridejHledane" data-isbn="' + isbn + '">Přidat knihu s ISBN ' + isbn + '</button>' : '') + '</div>';
  ukazVyberPc();
}
// Nejvýš dva řádky: místo a místnost, pod nimi regál a police. Co je vybrané vlevo, se neopakuje. Celé umístění je v popisku.
function bunkaUmisteni(k, v) {
  const m = podleId('mista', k.misto_id), r = k.mistnost_id && podleId('mistnosti', k.mistnost_id);
  const radky = [[!v.misto && m && m.nazev, !v.mistnost && r && r.nazev], [k.regal, k.police]].map(function (x) { return x.filter(Boolean).join(', '); }).filter(Boolean);
  return '<td class="umisteni" title="' + h(umisteni(k)) + '">' + radky.map(function (x) { return '<div>' + h(x) + '</div>'; }).join('') + '</td>';
}
function radekTabulky(id) { return Array.from($('#seznam').rows).find(function (r) { return r.dataset.id === id; }); }
function ukazVyberPc() {
  const n = V ? V.size : 0, videt = zobrazene.filter(function (id) { return V && V.has(id); }).length, vse = $('#vse');
  $('#vybrano').innerHTML = 'Zobrazeno: <strong id="pocet">' + zobrazene.length + '</strong>, vybráno: <strong>' + n + '</strong>' + (n > videt ? ', z toho ' + (n - videt) + ' mimo zobrazené' : '');
  $('#hromadne').disabled = !n; $('#zrus-vyber').hidden = !n;
  vse.checked = !!videt && videt === zobrazene.length; vse.indeterminate = !!videt && videt < zobrazene.length;
}
function zaskrtni(el, rozsah) { // se Shiftem všechny od posledně zaškrtnuté
  const a = zobrazene.indexOf(posledniZaskrtnuta), b = zobrazene.indexOf(el.value), ids = rozsah && a >= 0 ? zobrazene.slice(Math.min(a, b), Math.max(a, b) + 1) : [el.value];
  if (!V) V = new Set();
  ids.forEach(function (id) { if (el.checked) V.add(id); else V.delete(id); });
  posledniZaskrtnuta = el.value;
  const dotcene = new Set(ids);
  Array.from($('#seznam').rows).forEach(function (r) {
    if (!dotcene.has(r.dataset.id) || r.classList.contains('uprava')) return;
    r.classList.toggle('vybrany', el.checked); r.querySelector('input').checked = el.checked;
  });
  if (!V.size) V = null;
  ukazVyberPc();
}

/* ---------- Vybraná kniha a detail ---------- */
async function vyberKnihu(id, otevrit) {
  if (F && F.radek && F.id !== id) { if (!await smimZavrit()) return false; if ($('#pc')) zavriUpravu(); }
  if (!$('#pc')) return false;
  if (id !== vytazena) P = null; // hledání údajů k předchozí knize už nic neotevře
  vytazena = id;
  if (otevrit) detailOtevreny = true;
  Array.from($('#seznam').rows).forEach(function (r) { if (r.dataset.id === id) r.setAttribute('aria-current', 'true'); else r.removeAttribute('aria-current'); });
  $('#police').querySelectorAll('.hrbet').forEach(function (x) { x.setAttribute('aria-pressed', String(x.dataset.id === id)); });
  ukazDetailPc();
  return true;
}
function ukazVybranou() { // odroluje tabulku i pás polic
  const r = vytazena && radekTabulky(vytazena), x = $('#police .hrbet[aria-pressed=true]'), pas = $('#police');
  if (r) r.scrollIntoView({ block: 'nearest' });
  if (!x) return;
  const a = x.getBoundingClientRect(), b = pas.getBoundingClientRect();
  if (a.left < b.left || a.right > b.right) pas.scrollLeft += a.left - b.left - b.width / 2;
}
function ukazDetailPc() {
  const k = vytazena && podleId('knihy', vytazena), el = $('#pc-detail'), upravuje = F && F.radek;
  el.classList.toggle('otevreny', !!k && detailOtevreny);
  if (!k) { el.innerHTML = '<p class="vedlejsi">Klepni na knihu v tabulce nebo na polici.</p>'; return; }
  el.innerHTML = '<button class="ikona zavrit" data-akce="zavriDetail" aria-label="Zavřít detail">' + ikona('krizek', 22) + '</button>' + obalka(k, true) + '<div><h2 class="nazev" id="nazev">' + h(k.nazev) + '</h2>' + (k.podtitul ? '<p>' + h(k.podtitul) + '</p>' : '') + (k.autor ? '<p class="vedlejsi">' + h(k.autor) + '</p>' : '') + '</div>' +
    htmlUdaju(udajeKnihy(k).concat([['Stav', STAVY[k.stav]], ['Prodej', textProdeje(k)], ['Poznámka', k.poznamka]])) +
    (upravuje ? '' : '<div class="tlacitka"><a class="tl hlavni" href="#/kniha/' + h(k.id) + '/uprava">Upravit všechny údaje</a><button class="tl" data-akce="upravRadekTabulky" data-id="' + h(k.id) + '">Upravit v tabulce</button>' + (k.knihovny_cz_id ? '' : '<button class="tl" data-akce="najdiUdaje" data-id="' + h(k.id) + '">Najít údaje na Knihovny.cz</button>') +
      '<button class="tl pozor" data-akce="smazKnihu" data-id="' + h(k.id) + '">Smazat</button></div><p class="err" id="chyba" role="alert"></p>');
}
function zavriDetail() { detailOtevreny = false; $('#pc-detail').classList.remove('otevreny'); const r = vytazena && radekTabulky(vytazena), t = r && r.querySelector('.nazev'); if (t) t.focus({ preventScroll: true }); }

/* ---------- Úprava v řádku: stejný formulář, kontrola i souběh jako na telefonu (F, uloz, konflikt v app.js) ---------- */
async function smimZavrit() { return !F || !spinavy() || potvrd('Zahodit rozepsané údaje?', 'Změna ještě není uložená.', 'Zahodit', 'Pokračovat v psaní'); }
function zavriUpravu() {
  const id = F && F.id;
  F = null;
  if (!SIROKY.matches) return render(); // okno se během úpravy zúžilo
  ukazPc();
  const r = id && radekTabulky(id); if (r) r.querySelector('.nazev').focus({ preventScroll: true });
}
async function upravRadekTabulky(el) {
  const id = el.dataset.id;
  if (F && F.radek && F.id === id) return;
  if (!await vyberKnihu(id, false)) return;
  const k = podleId('knihy', id), tr = radekTabulky(id);
  if (!k || !tr) return;
  P = null; detailOtevreny = false;
  const vyberPole = function (p, popis, moznosti) { return '<div class="pole"><label for="f_' + p + '">' + popis + '</label><select id="f_' + p + '" name="' + p + '">' + volby(moznosti, k[p]) + '</select></div>'; };
  const uprava = document.createElement('tr');
  uprava.className = 'uprava'; uprava.dataset.id = id;
  uprava.innerHTML = '<td colspan="7"><form id="frm" novalidate aria-label="Úprava knihy"><div class="mrizka">' + HLAVNI_POLE.map(function (p) { return pole(p, k[p[0]]); }).join('') +
    vyberPole('zanr_id', 'Žánr', [['', 'Bez žánru']].concat(serad(S.zanry).map(function (z) { return [z.id, z.nazev]; }))) + poleUmisteni(k) +
    vyberPole('stav', 'Stav', [['', 'Nezadaný']].concat(Object.entries(STAVY).filter(function (x) { return x[0] !== '-'; }))) + vyberPole('prodejni_stav', 'Prodej', Object.entries(PRODEJ)) + '</div>' +
    '<div id="konflikt"></div><p class="err" id="chyba" role="alert"></p><div class="tlacitka"><button class="tl hlavni" value="ulozit">Uložit</button><button type="button" class="tl" data-akce="zrusUpravu">Zrušit</button></div></form></td>';
  uprava.querySelectorAll('.mrizka > .stitky').forEach(function (s) { // nabídka regálů a polic patří pod své pole
    const obal = document.createElement('div'), p = s.previousElementSibling;
    obal.className = 's-nabidkou'; p.before(obal); obal.append(p, s);
  });
  tr.replaceWith(uprava);
  F = { id: id, nova: false, radek: true, zaklad: Object.assign({}, k), upraveno: k.upraveno, otisk: '', p: null, z: null };
  F.otisk = otisk($('#frm'));
  napojFormular($('#frm'));
  ukazDetailPc();
  uprava.scrollIntoView({ block: 'nearest' }); $('#f_nazev').focus({ preventScroll: true });
}
async function zrusUpravu() { if (await smimZavrit() && F && F.radek) zavriUpravu(); }

/* ---------- Klávesy a USB čtečka ---------- */
// Čtečka píše jako klávesnice a končí Enterem. Jediná nalezená kniha se rovnou otevře a další kód ten předchozí přepíše.
function najdiEnterem(pole) {
  const isbn = Isbn.naIsbn13(pole.value).isbn;
  if (isbn) { L.q = pole.value = isbn; ukazPc(); }
  pole.select();
  if (zobrazene.length === 1) vyberKnihu(zobrazene[0], true).then(function (ok) { if (ok) ukazVybranou(); });
}
async function pridejHledane(el) { const isbn = el.dataset.isbn; if (!await smimZavrit()) return; cekaIsbn = isbn; jdi('#/pridat'); }
function piseSe(el) { return el.matches('textarea, select, [contenteditable]') || el.matches('input') && !/^(checkbox|radio|button|submit)$/.test(el.type); }
document.addEventListener('keydown', async function (e) {
  if (!$('#pc') || stavAppky !== 'bezi' || $('dialog') || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  const el = e.target, pise = piseSe(el), veFormulari = el.closest('#frm');
  if (e.key === 'Escape' && (veFormulari || !pise)) {
    e.preventDefault();
    if (F && F.radek) return zrusUpravu();
    if (detailOtevreny) zavriDetail();
    return;
  }
  if (e.key === 'Enter' && veFormulari && el.matches('select')) { e.preventDefault(); return $('#frm').requestSubmit(); }
  if (pise) return;
  if (e.key === '/') { e.preventDefault(); $('#hledat').focus(); return $('#hledat').select(); }
  if (/^(Digit|Numpad)\d$/.test(e.code) && e.key.length === 1) { $('#hledat').focus(); return $('#hledat').select(); } // čtečka: i první číslice skončí v hledání
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' || !zobrazene.length) return;
  e.preventDefault();
  const i = zobrazene.indexOf(vytazena), dalsi = i < 0 ? 0 : Math.max(0, Math.min(zobrazene.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
  if (!await vyberKnihu(zobrazene[dalsi], false)) return;
  ukazVybranou();
  const r = radekTabulky(vytazena), t = r && r.querySelector('.nazev'); if (t) t.focus({ preventScroll: true });
});
