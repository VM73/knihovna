/* Obrazovky. Výpočty jsou ve vypocty.js, data a přihlášení v api.js. */
const app = document.getElementById('app');
const TABULKY = ['clenove', 'mista', 'mistnosti', 'zanry', 'knihy'];
const OBVYKLE_MISTNOSTI = ['Obývací pokoj', 'Ložnice', 'Dětský pokoj', 'Pracovna', 'Chodba'];
function prazdnaData() { return { clenove: [], mista: [], mistnosti: [], zanry: [], knihy: [], skeny: null }; }
let S = prazdnaData();
let stavAppky = 'nacitam'; // nacitam | prihlaseni | bezPristupu | vypadek | bezi
let vypadekText = '', nactenoV = 0;
let upravaMist = false;
let F = null; // rozepsaný formulář knihy
let P = null; // kniha hledaná na Knihovny.cz: { isbn, kamera, schvaleno, vydani, celkem, vyber, zprava, znovu }, u uložené knihy i { knihaId, dotaz }
let navazatSken = false;
let zalohaSoubor = null; // připravená záloha: { soubor, cas, knih, otisk }
let zalohaUkazky = null, hnedZalohovat = false;

/* ---------- Pomocné ---------- */
function h(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function $(sel) { return document.querySelector(sel); }
function podleId(t, id) { return S[t].find(function (x) { return x.id === id; }); }
function serad(radky) { return radky.slice().sort(function (a, b) { return a.poradi - b.poradi || K.podle(a.nazev, b.nazev); }); }
function mistnostiMista(id) { return serad(S.mistnosti.filter(function (m) { return m.misto_id === id; })); }
function umisteni(k) {
  const m = podleId('mista', k.misto_id), r = k.mistnost_id && podleId('mistnosti', k.mistnost_id);
  return [m && m.nazev, r && r.nazev, k.regal, k.police].filter(Boolean).join(', ');
}
function jmenoClena(uid) { const c = S.clenove.find(function (x) { return x.user_id === uid; }); return c ? c.jmeno : ''; }
function datum(t) { return new Date(t).toLocaleDateString('cs-CZ'); } // jen k zobrazení
function pamet(klic, hodnota) { // volby tohoto zařízení
  try {
    if (hodnota === undefined) return JSON.parse(localStorage.getItem('knihovna-' + klic));
    localStorage.setItem('knihovna-' + klic, JSON.stringify(hodnota));
  } catch (e) { log('volba zařízení nejde uložit'); }
  return hodnota === undefined ? null : hodnota;
}
let hlaskaCas;
function oznam(text) {
  const el = $('#hlaska'); el.textContent = text; el.hidden = false;
  clearTimeout(hlaskaCas); hlaskaCas = setTimeout(function () { el.hidden = true; }, 3500);
}
function popisChyby(e) {
  log(e.message + (e.code ? ' (' + e.code + ')' : ''), true);
  if (jeVypadek(e)) return 'Server neodpověděl. Zkontroluj připojení a zkus to znovu.';
  if (e.code === '23505') return 'Tenhle název už tu je.';
  if (e.code === '23503') return 'Nejde to, údaje mezitím změnil někdo jiný, nebo jsou tu ještě knihy.';
  if (e.code === '42501') return 'Účet k tomu nemá přístup. Zkus se odhlásit a znovu přihlásit.';
  return 'Nepovedlo se to: ' + e.message;
}
const IKONY = {
  dum: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', dolu: '<path d="M6 9l6 6 6-6"/>', nahoru: '<path d="M6 15l6-6 6 6"/>', krizek: '<path d="M5 5l14 14M19 5L5 19"/>', zpet: '<path d="M15 5l-7 7 7 7"/>',
  nastaveni: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
};
function ikona(n, v) { return '<svg width="' + v + '" height="' + v + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IKONY[n] + '</svg>'; }

/* Dialog: vrátí { volba, data }. Esc nebo Zrušit = volba ''. */
function dialog(html) {
  const d = document.createElement('dialog');
  d.innerHTML = '<form method="dialog">' + html + '</form>';
  document.body.append(d);
  d.showModal();
  return new Promise(function (hotovo) {
    d.addEventListener('close', function () {
      const data = new FormData(d.querySelector('form')); d.remove();
      hotovo({ volba: d.returnValue, data: data });
    });
  });
}
function zavriDialogy() { document.querySelectorAll('dialog').forEach(function (d) { d.returnValue = ''; d.close(); }); }
async function potvrd(nadpis, text, tlacitko, zpet) {
  return (await dialog('<h2>' + h(nadpis) + '</h2>' + (text ? '<p>' + h(text) + '</p>' : '') + '<div class="tlacitka"><button class="tl hlavni" value="ano">' + h(tlacitko) + '</button>' +
    '<button class="tl" value="">' + h(zpet || 'Zrušit') + '</button></div>')).volba === 'ano';
}
// Ptá se na název tak dlouho, dokud se neuloží nebo uživatel nezruší. Při chybě zůstane, co napsal.
// dalsi = text třetího tlačítka, po jeho stisku vrátí 'navic'
async function zeptejNaNazev(nadpis, hodnota, navic, uloz, dalsi) {
  let chyba = '', zvolene = [];
  for (;;) {
    const r = await dialog('<h2>' + h(nadpis) + '</h2><div class="pole"><label for="d_nazev">Název</label><input id="d_nazev" name="nazev" maxlength="80" autocomplete="off" autofocus value="' + h(hodnota) + '"></div>' +
      (navic.length ? '<div><p class="vedlejsi">Místnosti, další jde přidat později</p>' + navic.map(function (n) {
        return '<label class="zaskrt"><input type="checkbox" name="navic" value="' + h(n) + '"' + (zvolene.includes(n) ? ' checked' : '') + '>' + h(n) + '</label>'; }).join('') + '</div>' : '') +
      '<p class="err" role="alert">' + h(chyba) + '</p><div class="vedle"><button class="tl hlavni" value="ano">Uložit</button><button class="tl" value="">Zrušit</button></div>' + (dalsi ? '<button class="tl pozor" value="navic">' + h(dalsi) + '</button>' : ''));
    if (r.volba !== 'ano') return r.volba;
    hodnota = r.data.get('nazev'); zvolene = r.data.getAll('navic');
    const nazev = K.text(hodnota);
    if (!nazev) { chyba = 'Napiš název.'; continue; }
    try { return await uloz(nazev, zvolene); } catch (e) { chyba = popisChyby(e); }
  }
}

/* ---------- Data ---------- */
async function nactiData() {
  const r = await Promise.all([Api.smi(), Api.nacti(TABULKY), Api.skeny()]);
  S = Object.assign(r[1], { skeny: r[2] }); nactenoV = Date.now();
  stavAppky = r[0] ? 'bezi' : 'bezPristupu';
  log('načteno: ' + S.mista.length + ' míst, ' + S.mistnosti.length + ' místností, ' + S.knihy.length + ' knih');
}
function nahrad(t, radek) {
  const i = S[t].findIndex(function (x) { return x.id === radek.id; });
  if (i >= 0) S[t][i] = radek; else S[t].push(radek);
}
function odeber(t, id) { S[t] = S[t].filter(function (x) { return x.id !== id; }); }
// Po návratu do appky se načtou změny od ostatních. Rozepsaný formulář ani otevřený dialog to nepřeruší.
document.addEventListener('visibilitychange', async function () {
  if (document.visibilityState !== 'visible') Skener.vypni();
  if (document.visibilityState !== 'visible' || stavAppky !== 'bezi' || Date.now() - nactenoV < 30000) return;
  try { await nactiData(); if (!F && !$('dialog') && !zalohaSoubor && !/^#\/(pridat|filtr|presun)/.test(location.hash)) render(); } catch (e) { log('obnovení dat: ' + e.message); }
});

function poOdhlaseni() {
  Knihovny.zapomen(); Fotka.zapomen(); C = Z = null; zapomenFotky(); zapomenSeznam();
  S = prazdnaData(); F = null; zalohaSoubor = null; upravaMist = false; stavAppky = 'prihlaseni';
  zavriDialogy();
  history.replaceState(null, '', '#/');
  render();
}

/* ---------- Výběr místa (platí pro tohle zařízení) ---------- */
function vyber() {
  const v = pamet('misto') || {};
  if (!podleId('mista', v.misto)) return { misto: null, mistnost: null };
  const m = podleId('mistnosti', v.mistnost);
  return { misto: v.misto, mistnost: m && m.misto_id === v.misto ? v.mistnost : null };
}
function nazevVyberu() {
  const v = vyber();
  return v.misto ? umisteni({ misto_id: v.misto, mistnost_id: v.mistnost }) : 'Všechna místa';
}

/* ---------- Kostra ---------- */
function hlavni(aktivni, obsah) {
  const odkaz = function (adresa, text) { return '<a href="' + adresa + '"' + (aktivni === text ? ' aria-current="page"' : '') + '>' + text + '</a>'; };
  app.innerHTML = '<header class="zahlavi"><div class="radek"><h1>Knihovna</h1><div class="vpravo"><a class="misto" href="#/mista" aria-label="Místo: ' + h(nazevVyberu()) + '. Změnit místo">' + ikona('dum', 17) +
    '<span>' + h(nazevVyberu()) + '</span>' + ikona('dolu', 14) + '</a><a class="ikona" href="#/nastaveni" aria-label="Nastavení">' + ikona('nastaveni', 22) + '</a></div></div>' +
    '<nav class="prepinac" aria-label="Hlavní">' + odkaz('#/', 'Knihy') + odkaz('#/pridat', 'Přidat') + odkaz('#/prodej', 'Prodej') + '</nav></header><main>' + obsah + '</main>';
}
function podstranka(nadpis, zpet, obsah, vpravo) {
  app.innerHTML = '<header class="zahlavi"><div class="radek"><a class="ikona zpet" href="' + zpet + '" aria-label="Zpět">' + ikona('zpet', 22) + '</a><h1>' + h(nadpis) + '</h1>' + (vpravo || '') + '</div></header><main>' + obsah + '</main>';
}
function jednoducha(obsah) { app.innerHTML = '<header class="zahlavi"><div class="radek"><h1>Knihovna</h1></div></header><main>' + obsah + '</main>'; }

const TRASY = [
  [/^#\/$/, vKnihy], [/^#\/filtr$/, vFiltr], [/^#\/presun$/, vPresun], [/^#\/pridat$/, vSken], [/^#\/pridat\/rucne$/, function () { vFormular(null); }],
  [/^#\/pridat\/vydani$/, vVydani], [/^#\/pridat\/kniha$/, function () { if (P) vFormular(null, false, P); else jdi('#/pridat'); }], [/^#\/prodej$/, vProdej], [/^#\/mista$/, vMista], [/^#\/nastaveni$/, vNastaveni], [/^#\/nastaveni\/zanry$/, vZanry],
  [/^#\/pridat\/police$/, vCteni], [/^#\/pridat\/fotky$/, vFotky], [/^#\/police\/([^/]+)$/, vPolice], [/^#\/kniha\/([^/]+)\/vydani$/, function (id) { if (P && P.knihaId === id) vVydani(); else jdi('#/kniha/' + id); }],
  [/^#\/kniha\/([^/]+)$/, vDetail], [/^#\/kniha\/([^/]+)\/uprava$/, function (id) { vFormular(id, false, P && P.knihaId === id ? P : null); }], [/^#\/kniha\/([^/]+)\/presun$/, function (id) { vFormular(id, true); }]
];
function render() {
  if (F && F.radek && stavAppky === 'bezi' && $('#pc') && /^(#\/)?$/.test(location.hash) && spinavy()) return ukazPc(true); // rozepsaná úprava v tabulce zůstane
  F = null;
  if (location.hash !== '#/filtr') G = null;
  if (location.hash !== '#/presun') M = null;
  if (!/^(#\/(presun)?)?$/.test(location.hash)) V = null; // výběr končí odchodem ze seznamu
  if (!/^#\/(pridat\/(vydani|kniha)|kniha\/[^/]+\/(vydani|uprava))$/.test(location.hash)) P = null; // hledání, od kterého uživatel odešel, už nic neotevře
  if (stavAppky === 'bezi' && location.hash.startsWith('#/pridat')) Skener.pauza(); else Skener.vypni();
  if (stavAppky === 'nacitam') return jednoducha('<p class="prazdno vedlejsi">Načítám…</p>');
  if (stavAppky === 'prihlaseni') return vPrihlaseni();
  if (stavAppky === 'bezPristupu') return vBezPristupu();
  if (stavAppky === 'vypadek') return vVypadek();
  for (const t of TRASY) { const m = (location.hash || '#/').match(t[0]); if (m) return t[1](m[1]); }
  jdi('#/');
}
function jdi(adresa) { // bez ptaní na rozepsaný formulář
  F = null;
  if (location.hash === adresa) return render();
  location.hash = adresa;
}
let navrat = false;
addEventListener('hashchange', async function (e) {
  if (navrat) { navrat = false; return; }
  zavriDialogy();
  if (F && spinavy()) {
    const cil = location.hash;
    navrat = true; location.hash = new URL(e.oldURL).hash || '#/'; // formulář zůstane, dokud uživatel nerozhodne
    if (!await potvrd('Zahodit rozepsané údaje?', 'Kniha ještě není uložená.', 'Zahodit', 'Pokračovat v psaní')) return;
    return jdi(cil);
  }
  zalohaSoubor = null; upravaMist = false;
  render(); scrollTo(0, 0);
  if ($('#pc')) return ukazVybranou();
  const z = new URL(e.oldURL).hash.match(/^#\/kniha\/([^/]+)$/), radek = z && location.hash === '#/' && $('#seznam a[href="#/kniha/' + z[1] + '"]');
  const naPolici = z && location.hash === '#/' && $('.hrbet[aria-pressed=true]');
  if (radek || naPolici) (radek || naPolici).scrollIntoView({ block: 'center' }); // zpátky na knihu, ze které se uživatel vrací
});
addEventListener('beforeunload', function (e) { if (F && spinavy()) e.preventDefault(); });

/* ---------- Přihlášení ---------- */
function vPrihlaseni() {
  jednoducha('<form id="frm" novalidate><div class="pole"><label for="f_email">E-mail</label><input id="f_email" name="email" type="email" autocomplete="username" autocapitalize="none"></div>' +
    '<div class="pole"><label for="f_heslo">Heslo</label><input id="f_heslo" name="heslo" type="password" autocomplete="current-password"></div>' +
    '<p class="err" id="chyba" role="alert"></p><button class="tl hlavni">Přihlásit</button></form><p class="vedlejsi mensi" id="verze">verze ' + VERZE + '</p>');
  $('#frm').onsubmit = async function (e) {
    e.preventDefault();
    const f = new FormData(e.target), email = f.get('email').trim(), heslo = f.get('heslo'), tl = e.target.querySelector('button');
    if (!email || !heslo) { $('#chyba').textContent = 'Vyplň e-mail a heslo.'; return; }
    tl.disabled = true;
    $('#chyba').textContent = odhlasovani ? 'Dokončuji předchozí odhlášení… Kdyby to trvalo déle než půl minuty, obnov stránku.' : '';
    try { await prihlas(email, heslo); } catch (err) { tl.disabled = false; $('#chyba').textContent = err.message; return; }
    await nactiAUkaz();
  };
}
function vBezPristupu() {
  jednoducha('<p class="err" role="alert">Účet ' + h(uzivatel && uzivatel.email) + ' nemá přístup ke Knihovně. Požádej správce o přidání.</p><button class="tl" data-akce="odhlasit">Odhlásit</button>');
}
function vVypadek() {
  jednoducha('<p class="err" role="alert">' + h(vypadekText) + '</p><button class="tl hlavni" data-akce="znovu">Zkusit znovu</button>' +
    (sb && !DEMO ? '<button class="tl" data-akce="odhlasit">Odhlásit</button>' : ''));
}
async function nactiAUkaz() {
  try { await nactiData(); } catch (e) { stavAppky = 'vypadek'; vypadekText = popisChyby(e); }
  if (!DEMO && !uzivatel) stavAppky = 'prihlaseni'; // mezitím odhlášen
  render();
}
async function start() {
  stavAppky = 'nacitam'; render();
  try {
    if (!DEMO && !await pripoj()) { Knihovny.zapomen(); stavAppky = 'prihlaseni'; return render(); }
  } catch (e) { log(e.message, true); stavAppky = 'vypadek'; vypadekText = e.message; return render(); }
  await nactiAUkaz();
  if (stavAppky === 'bezi' && S.skeny) Fotka.uklid(S.skeny);
}

/* ---------- Prodej (seznam knih je v seznam.js) ---------- */
function vProdej() { hlavni('Prodej', '<div class="karta prazdno"><h2>Prodej přijde později</h2><p class="vedlejsi">Tady půjde vybrat knihy na prodej a vyexportovat je.</p></div>'); }

/* ---------- Detail ---------- */
function udajeKnihy(k) {
  const zanr = k.zanr_id && podleId('zanry', k.zanr_id);
  return [['Umístění', umisteni(k)], ['ISBN', k.isbn], ['Nakladatel', k.nakladatel], ['Rok', k.rok], ['Vydání', k.vydani], ['Jazyk', k.jazyk], ['Vazba', k.vazba],
    ['Žánr', zanr && zanr.nazev], ['Sada', k.sada], ['Kusů', k.kusu > 1 ? k.kusu : null], ['Číslo', K.cislo(k.cislo)],
    ['Přidáno', [datum(k.vytvoreno), jmenoClena(k.pridal)].filter(Boolean).join(', ')],
    ['Upraveno', k.upraveno === k.vytvoreno ? null : [datum(k.upraveno), jmenoClena(k.upravil)].filter(Boolean).join(', ')]];
}
function htmlUdaju(udaje) { return '<div class="karta"><dl>' + udaje.filter(function (u) { return u[1]; }).map(function (u) { return '<div><dt>' + u[0] + '</dt><dd>' + h(u[1]) + '</dd></div>'; }).join('') + '</dl></div>'; }
function vDetail(id) {
  const k = podleId('knihy', id);
  if (!k) return podstranka('Kniha', '#/', '<p class="err">Tahle kniha v soupisu není. Možná ji mezitím někdo smazal.</p>');
  if (SIROKY.matches) { // na počítači je detail součást obrazovky Knihy
    vytazena = id; detailOtevreny = true;
    history.replaceState(null, '', '#/');
    return vKnihy();
  }
  podstranka('Kniha', '#/', '<div class="hlava-knihy">' + obalka(k, true) + '<div><h2 class="nazev" id="nazev">' + h(k.nazev) + '</h2>' + (k.podtitul ? '<p>' + h(k.podtitul) + '</p>' : '') + (k.autor ? '<p class="vedlejsi">' + h(k.autor) + '</p>' : '') + '</div></div>' +
    htmlUdaju(udajeKnihy(k)) +
    (k.knihovny_cz_id ? '' : '<button class="tl" data-akce="najdiUdaje" data-id="' + h(id) + '">Najít údaje na Knihovny.cz</button>') +
    '<div class="tlacitka siroka"><a class="tl hlavni" href="#/kniha/' + h(id) + '/uprava">Upravit</a><a class="tl" href="#/kniha/' + h(id) + '/presun">Přesunout</a>' +
    '<button class="tl pozor" data-akce="smazKnihu" data-id="' + h(id) + '">Smazat</button></div><p class="err" id="chyba" role="alert"></p>');
}
async function smazKnihu(el) {
  const k = podleId('knihy', el.dataset.id);
  if (!await potvrd('Smazat knihu?', k.nazev + ' zmizí ze soupisu všem. Nejde to vrátit.', 'Smazat')) return;
  el.disabled = true;
  try {
    if (await Api.smaz('knihy', k.id, k.upraveno)) { odeber('knihy', k.id); oznam('Kniha je smazaná'); return jdi('#/'); }
    const nova = await Api.radek('knihy', k.id);
    if (!nova) { odeber('knihy', k.id); oznam('Knihu už mezitím smazal někdo jiný'); return jdi('#/'); }
    nahrad('knihy', nova); render();
    $('#chyba').textContent = 'Knihu mezitím změnil někdo jiný, proto se nesmazala. Podívej se na ni a zkus to znovu.';
  } catch (e) { el.disabled = false; $('#chyba').textContent = popisChyby(e); }
}

/* ---------- Přidání, úprava a přesun knihy ---------- */
const NAPOVEDA_ISBN = 'Kniha nemá čárový kód? Opiš ISBN z obalu nebo z tiráže.';
const HLAVNI_POLE = [['nazev', 'Název'], ['autor', 'Autor'], ['isbn', 'ISBN', 'inputmode="text" autocomplete="off"']];
const DALSI_POLE = [['podtitul', 'Podtitul'], ['nakladatel', 'Nakladatel'], ['rok', 'Rok vydání', 'inputmode="numeric"'], ['vydani', 'Vydání'], ['jazyk', 'Jazyk'], ['vazba', 'Vazba'], ['sada', 'Sada'], ['kusu', 'Počet kusů', 'inputmode="numeric"']];
const POPISKY = Object.fromEntries(HLAVNI_POLE.concat(DALSI_POLE).map(function (p) { return [p[0], p[1]]; }).concat([['zanr_id', 'Žánr'], ['misto_id', 'Místo'], ['mistnost_id', 'Místnost'], ['regal', 'Regál'], ['police', 'Police'], ['stav', 'Stav'], ['prodejni_stav', 'Prodej']]));
function pole(p, hodnota) {
  return '<div class="pole"><label for="f_' + p[0] + '">' + p[1] + '</label><input id="f_' + p[0] + '" name="' + p[0] + '" value="' + h(hodnota) + '" ' + (p[2] || 'autocomplete="off"') + ' aria-describedby="e_' + p[0] + '">' + (p[3] ? '<p class="vedlejsi mensi">' + p[3] + '</p>' : '') + '<p class="err" id="e_' + p[0] + '"></p></div>';
}
function moznosti(radky, vybrane, prazdna) {
  return (prazdna ? '<option value="">' + prazdna + '</option>' : '') + radky.map(function (r) { return '<option value="' + h(r.id) + '"' + (r.id === vybrane ? ' selected' : '') + '>' + h(r.nazev) + '</option>'; }).join('');
}
function vychoziUmisteni() { // vybrané místo ze záhlaví, jinak naposledy použité v tomhle zařízení
  const v = vyber(), p = pamet('umisteni') || {};
  const pLze = podleId('mista', p.misto_id), rLze = podleId('mistnosti', p.mistnost_id);
  const drzet = pLze && p.vyber && p.vyber.misto === v.misto && p.vyber.mistnost === v.mistnost; // od posledního přidání se výběr v záhlaví nezměnil
  const posledni = { misto_id: pLze ? p.misto_id : serad(S.mista)[0].id, mistnost_id: pLze && rLze && rLze.misto_id === p.misto_id ? p.mistnost_id : null };
  if (posledni.mistnost_id === (p.mistnost_id || null) && pLze) { posledni.regal = p.regal; posledni.police = p.police; }
  if (drzet || !v.misto || v.misto === posledni.misto_id && (!v.mistnost || v.mistnost === posledni.mistnost_id)) return posledni;
  return { misto_id: v.misto, mistnost_id: v.mistnost };
}
function zapamatujUmisteni(u) { pamet('umisteni', { misto_id: u.misto_id, mistnost_id: u.mistnost_id, regal: u.regal, police: u.police, vyber: vyber() }); }
function poleUmisteni(k) {
  return '<div class="pole"><label for="f_misto_id">Místo</label><select id="f_misto_id" name="misto_id">' + moznosti(serad(S.mista), k.misto_id) + '</select></div>' +
    '<div class="pole"><label for="f_mistnost_id">Místnost</label><select id="f_mistnost_id" name="mistnost_id">' + moznosti(mistnostiMista(k.misto_id), k.mistnost_id, 'Bez místnosti') + '</select></div>' +
    pole(['regal', 'Regál'], k.regal) + '<div class="stitky" id="n_regal" hidden></div>' + pole(['police', 'Police'], k.police) + '<div class="stitky" id="n_police" hidden></div>';
}
function zmenaUmisteni(e) { // společné pro formulář i skener
  const frm = $('#frm'), u = {};
  if (e.type === 'change' && e.target.name === 'misto_id') frm.mistnost_id.innerHTML = moznosti(mistnostiMista(frm.misto_id.value), null, 'Bez místnosti');
  if (e.type === 'change' || e.target.name === 'regal' || e.target.name === 'police') nabidky();
  ['misto_id', 'mistnost_id', 'regal', 'police'].forEach(function (p) { u[p] = K.text(frm[p].value); });
  const kde = $('#kde'), text = umisteni(u), pozor = $('#bez-mistnosti');
  if (pozor && pozor.textContent !== textBezMistnosti(u)) pozor.textContent = textBezMistnosti(u);
  if (kde && kde.textContent !== text) kde.textContent = text; // přepsání mezi stiskem a puštěním by klepnutí na řádek zahodilo
  return u;
}
// jenUmisteni = přesun: stejný formulář jen s umístěním. p = kniha podle ISBN, s vybraným vydáním nebo bez něj.
function vFormular(id, jenUmisteni, p) {
  if (!S.mista.length) return vKnihy();
  const z = p && p.vydani && p.vydani[p.vyber] || null;
  const novaP = p && !id, uz = id && podleId('knihy', id);
  const k = id ? uz && z ? Object.assign({}, uz, doplnek(z), { isbn: uz.isbn || z.isbn }) : uz : Object.assign({ kusu: 1 }, vychoziUmisteni(), z, p ? { isbn: p.isbn } : null);
  if (!k) return vDetail(id);
  const ovladani = '<div id="konflikt"></div><p class="err" id="chyba" role="alert"></p><div class="tlacitka">' +
    (novaP ? '<button class="tl hlavni" value="dalsi">' + (p.kamera ? 'Uložit a skenovat další' : 'Uložit a přidat další') + '</button><button class="tl" value="ulozit">Uložit</button>'
      : '<button class="tl hlavni" value="ulozit">' + (jenUmisteni ? 'Přesunout' : 'Uložit') + '</button>' + (id ? '' : '<button class="tl" value="dalsi">Uložit a přidat další</button>')) + '</div>';
  const obsah = '<form id="frm" novalidate>' + (p ? zpravaVydani(p, z) : '') +
    (jenUmisteni ? '<h2 class="nazev">' + h(k.nazev) + '</h2>' : '<div class="karta vnitrek">' + HLAVNI_POLE.map(function (x) { return pole(x[0] === 'isbn' && !id && !p ? x.concat(NAPOVEDA_ISBN) : x, k[x[0]]); }).join('') + '</div>') +
    (novaP ? ovladani + umisteniSbalene(k) : '<div class="karta vnitrek"><h2>Umístění</h2>' + poleUmisteni(k) + '</div>') +
    (jenUmisteni ? '' : '<details class="karta vnitrek"' + (id ? ' open' : '') + '><summary>Další údaje</summary><div class="pole"><label for="f_zanr_id">Žánr</label><select id="f_zanr_id" name="zanr_id">' + moznosti(serad(S.zanry), k.zanr_id, 'Bez žánru') + '</select></div>' +
      DALSI_POLE.map(function (p) { return pole(p, k[p[0]]); }).join('') + '</details>') +
    (novaP ? '' : ovladani) + '</form>';
  if (id) podstranka(jenUmisteni ? 'Přesunout knihu' : 'Upravit knihu', '#/kniha/' + h(id), obsah); else hlavni('Přidat', obsah);

  const frm = $('#frm');
  // zaklad = hodnoty při otevření, upraveno = verze řádku, kterou smí uložení přepsat.
  // id nové knihy vzniká tady: když se ztratí odpověď serveru, opakované uložení knihu nezaloží podruhé.
  F = { id: id || crypto.randomUUID(), nova: !id, zaklad: id ? Object.assign({}, uz) : null, upraveno: id ? uz.upraveno : null, otisk: '', p: p || null, z: z };
  F.otisk = id && z ? '' : otisk(frm); // nalezené údaje jsou neuložená změna
  napojFormular(frm);
}
function napojFormular(frm) { // stejně pro celý formulář i pro úpravu v řádku tabulky
  nabidky();
  frm.addEventListener('change', zmenaUmisteni);
  frm.addEventListener('input', function (e) {
    zmenaUmisteni(e);
    const err = $('#e_' + e.target.name); if (err) { err.textContent = ''; e.target.removeAttribute('aria-invalid'); }
  });
  frm.addEventListener('submit', function (e) { e.preventDefault(); uloz(e.submitter && e.submitter.value === 'dalsi'); });
}
function otisk(frm) { return JSON.stringify(Array.from(new FormData(frm))); }
function spinavy() { const frm = $('#frm'); return !!frm && !!F && otisk(frm) !== F.otisk; }
function pouziteNazvy(frm, p) {
  return K.pouzite(S.knihy, p, frm.misto_id.value, frm.mistnost_id.value || null, p === 'police' ? frm.regal.value : null);
}
function nabidky() {
  const frm = $('#frm');
  ['regal', 'police'].forEach(function (p) {
    const html = pouziteNazvy(frm, p).map(function (n) {
      return '<button type="button" data-akce="nabidka" data-pole="' + p + '" data-hodnota="' + h(n) + '" aria-pressed="' + (K.klic(n) === K.klic(frm[p].value)) + '">' + h(n) + '</button>';
    }).join(''), el = $('#n_' + p);
    if (el.dataset.html === html) return; // překreslení mezi stiskem a puštěním by klepnutí na nabídku zahodilo
    el.dataset.html = el.innerHTML = html;
    el.hidden = !html;
  });
}
function nabidka(el) {
  const vstup = $('#frm')[el.dataset.pole];
  vstup.value = el.getAttribute('aria-pressed') === 'true' ? '' : el.dataset.hodnota; // druhé klepnutí výběr zruší
  vstup.dispatchEvent(new Event('change', { bubbles: true }));
}
function precti(frm) { // { data, chyby }
  const data = {}, chyby = {};
  Array.from(new FormData(frm)).forEach(function (x) { data[x[0]] = K.text(x[1]); });
  ['regal', 'police'].forEach(function (p) {
    // přednost má název ze stejného regálu, potom kterýkoli v místnosti
    data[p] = K.sjednot(data[p], pouziteNazvy(frm, p).concat(K.pouzite(S.knihy, p, data.misto_id, data.mistnost_id)));
  });
  if ('nazev' in data) {
    if (!data.nazev) chyby.nazev = 'Napiš název knihy.';
    if (data.isbn) { const r = Isbn.naIsbn13(data.isbn); if (r.chyba) chyby.isbn = r.chyba; else data.isbn = r.isbn; }
    if (data.rok) { if (/^\d{4}$/.test(data.rok) && data.rok >= 1000 && data.rok <= 2200) data.rok = Number(data.rok); else chyby.rok = 'Rok napiš čtyřmi číslicemi.'; }
    if ('kusu' in data) if (data.kusu && !/^[1-9]\d{0,3}$/.test(data.kusu)) chyby.kusu = 'Napiš počet, nejméně 1.'; else data.kusu = Number(data.kusu || 1);
  }
  return { data: data, chyby: chyby };
}
async function uloz(dalsi) {
  const frm = $('#frm'), f = F, r = precti(frm), vadna = Object.keys(r.chyby);
  $('#chyba').textContent = '';
  vadna.forEach(function (p) { $('#e_' + p).textContent = r.chyby[p]; frm[p].setAttribute('aria-invalid', 'true'); });
  if (vadna.length) { const d = frm[vadna[0]].closest('details'); if (d) d.open = true; frm[vadna[0]].focus(); return; }
  const tlacitka = frm.querySelectorAll('.tlacitka button, #konflikt button');
  tlacitka.forEach(function (t) { t.disabled = true; });
  const tady = function () { return F === f; }; // uživatel mezitím neodešel ani se neodhlásil
  try {
    if (f.nova) {
      // Vybrané vydání platí, i když uživatel ISBN smaže. Jiné ISBN znamená jinou knihu.
      const zKnihoven = f.z && (!r.data.isbn || r.data.isbn === f.p.isbn);
      const data = Object.assign({ id: f.id }, r.data, { zdroj: zKnihoven ? 'knihovny_cz' : 'rucne', knihovny_cz_id: zKnihoven ? f.z.id : null });
      const stejne = K.stejne(S.knihy, data).filter(function (k) { return !f.p || !f.p.schvaleno.includes(k.id); });
      if (stejne.length && !await potvrdStejnou(stejne, 'Zpět')) return;
      if (!tady()) return;
      nahrad('knihy', await vlozKnihu(data));
      zapamatujUmisteni(r.data);
    } else {
      const z = K.zmeny(f.zaklad, f.z ? Object.assign({}, r.data, { zdroj: 'knihovny_cz', knihovny_cz_id: f.z.id }) : r.data);
      if (Object.keys(z).length) {
        const radek = await Api.zmen('knihy', f.id, z, f.upraveno);
        if (!radek) { if (tady()) await konflikt(f); return; }
        nahrad('knihy', radek);
      }
    }
    if (f.radek) { // úprava v tabulce
      if (tady()) { oznam('Uloženo'); zavriUpravu(); } else if ($('#pc')) ukazPc();
      return;
    }
    if (!tady()) return;
    oznam(f.nova ? 'Uloženo jako ' + K.cislo(podleId('knihy', f.id).cislo) : 'Uloženo');
    if (dalsi && f.p) { navazatSken = f.p.kamera; jdi('#/pridat'); } else if (dalsi) { render(); scrollTo(0, 0); $('#f_nazev').focus(); } else jdi('#/kniha/' + f.id);
  } catch (e) {
    const t = popisChyby(e);
    if (tady()) $('#chyba').textContent = t + ' Údaje ve formuláři zůstaly.';
  } finally { tlacitka.forEach(function (t) { t.disabled = false; }); }
}
function potvrdStejnou(stejne, zpet) {
  return potvrd('Tuhle knihu už máte', stejne.map(function (k) { return k.nazev + ': ' + umisteni(k); }).join('; '), 'Přesto přidat', zpet);
}
async function vlozKnihu(data) {
  try { return (await Api.vloz('knihy', [data]))[0]; } catch (e) {
    if (e.code !== '23505') throw e;
    const uz = await Api.radek('knihy', data.id); // minulý pokus se uložil, jen nepřišla odpověď
    if (!uz) throw e;
    const z = K.zmeny(uz, data); // mezi pokusy mohl uživatel něco opravit
    return Object.keys(z).length ? await Api.zmen('knihy', data.id, z, uz.upraveno) || uz : uz;
  }
}
// Řádek se od otevření změnil: nic se nepřepsalo, uživatel uvidí co a rozhodne. Rozepsané údaje zůstanou.
async function konflikt(f) {
  const ted = await Api.radek('knihy', f.id);
  if (F !== f) return;
  if (!ted) { odeber('knihy', f.id); $('#chyba').textContent = 'Knihu mezitím někdo smazal. Nic se neuložilo, údaje ve formuláři zůstaly.'; return; }
  if (!podleId('mista', ted.misto_id) || ted.mistnost_id && !podleId('mistnosti', ted.mistnost_id)) Object.assign(S, await Api.nacti(['mista', 'mistnosti']));
  nahrad('knihy', ted);
  const hodnota = function (p, k) {
    const t = { zanr_id: 'zanry', misto_id: 'mista', mistnost_id: 'mistnosti' }[p], x = t ? podleId(t, k[p]) : null;
    return (t ? x && x.nazev : p === 'stav' ? STAVY[k[p]] : p === 'prodejni_stav' ? PRODEJ[k[p]] : k[p]) || 'prázdné';
  };
  const zmenena = Object.keys(POPISKY).filter(function (p) { return (ted[p] == null ? null : ted[p]) !== (f.zaklad[p] == null ? null : f.zaklad[p]); });
  const kdo = jmenoClena(ted.upravil);
  $('#konflikt').innerHTML = '<div class="karta vnitrek konflikt" role="alert"><h2>Knihu mezitím změnil někdo jiný' + (kdo ? ' (' + h(kdo) + ')' : '') + '</h2>' +
    (zmenena.length ? '<ul>' + zmenena.map(function (p) { return '<li>' + POPISKY[p] + ': ' + h(hodnota(p, f.zaklad)) + ' → ' + h(hodnota(p, ted)) + '</li>'; }).join('') + '</ul>' : '') +
    '<p>Nic se zatím neuložilo. Tvoje rozepsané údaje jsou pořád ve formuláři.</p><button type="button" class="tl hlavni" data-akce="presto">Uložit jen moje změny</button><button type="button" class="tl" data-akce="aktualni">Zahodit moje a ukázat knihu</button></div>';
  f.novaVerze = ted.upraveno;
  $('#konflikt').scrollIntoView({ block: 'center' });
}
function presto() { F.upraveno = F.novaVerze; $('#konflikt').innerHTML = ''; return uloz(); }

/* ---------- Přidání podle ISBN ---------- */
function umisteniSbalene(k, vKarte) { return '<details' + (vKarte ? '' : ' class="karta vnitrek"') + '><summary><span>Umístění: <span id="kde">' + h(umisteni(k)) + '</span></span></summary>' + poleUmisteni(k) + '</details>'; }
function vSken() {
  if (!S.mista.length) return vKnihy();
  hlavni('Přidat', '<form id="frm" novalidate>' + (S.skeny ? kartaPolice() : umisteniSbalene(vychoziUmisteni())) +
    '<div class="karta vnitrek" id="karta-skener"><h2>Čárový kód</h2><video id="video" playsinline muted hidden></video><p id="sken-stav" role="status">Kód je na zadní straně knihy.</p>' +
    '<button type="button" class="tl hlavni" id="skenovat" data-akce="skenuj">Spustit skener</button></div>' +
    '<div class="karta vnitrek">' + pole(['isbn', 'ISBN', 'inputmode="text" autocomplete="off"', NAPOVEDA_ISBN]) + '<p class="vedlejsi mensi jen-pocitac">Nebo kód načti USB čtečkou.</p><button class="tl">Hledat</button></div>' +
    '<a class="tl" href="#/pridat/rucne">Vyplnit ručně bez ISBN</a>' +
    '<p class="vedlejsi mensi" id="dotazy">Údaje o knihách jsou z Knihovny.cz. Zbývá ' + Knihovny.zbyva() + ' z ' + Knihovny.MAX_DOTAZU + ' zkušebních dotazů.</p></form>');
  const frm = $('#frm');
  nabidky();
  ['change', 'input'].forEach(function (u) { frm.addEventListener(u, function (e) {
    if (e.target.name === 'isbn') $('#e_isbn').textContent = ''; else zapamatujUmisteni(zmenaUmisteni(e));
  }); });
  frm.addEventListener('submit', function (e) {
    e.preventDefault();
    const r = Isbn.naIsbn13(frm.isbn.value);
    if (r.chyba) { $('#e_isbn').textContent = r.chyba; frm.isbn.focus(); return; }
    Skener.vypni();
    pridejIsbn(r.isbn, false);
  });
  if (navazatSken) { navazatSken = false; spustSkener(true); }
  if (POCITAC.matches) { frm.isbn.focus({ preventScroll: true }); if (cekaIsbn) pridejIsbn(cekaIsbn, false); } // kurzor je připravený pro USB čtečku
  cekaIsbn = null;
}
function stavSkeneru(text, chyba) { const el = $('#sken-stav'); if (el) { el.textContent = text; el.className = chyba ? 'err' : ''; } }
function skenuj(el) { if (el.dataset.bezi) Skener.vypni(); else return spustSkener(false); }
async function spustSkener(navazat) {
  const video = $('#video'), tl = $('#skenovat');
  tl.dataset.bezi = '1'; tl.textContent = 'Zastavit';
  stavSkeneru('Spouštím fotoaparát…');
  const naKonec = function () {
    if (!tl.isConnected) return;
    delete tl.dataset.bezi; tl.textContent = 'Spustit skener'; video.hidden = true;
    stavSkeneru('Skener je vypnutý.');
  };
  try {
    if (await Skener.spust(video, function (kod) {
      const r = Isbn.naIsbn13(kod);
      if (r.chyba) { stavSkeneru(r.chyba, true); return false; }
      pridejIsbn(r.isbn, true);
      return true;
    }, naKonec, navazat)) {
      stavSkeneru(navazat ? 'Namiř na čárový kód další knihy.' : 'Namiř na čárový kód na zadní straně knihy.');
      video.parentNode.scrollIntoView({ block: 'nearest' }); // nad skenerem je karta Fotka police
    }
  } catch (e) { if (tl.isConnected) stavSkeneru(e.message, true); }
}
async function pridejIsbn(isbn, kamera) {
  if (P) return; // jedna kniha po druhé
  const p = P = { isbn: isbn, kamera: kamera, schvaleno: [], vydani: null, celkem: 0, vyber: null, zprava: '', znovu: false };
  const stejne = K.stejne(S.knihy, { isbn: isbn });
  if (stejne.length) { // ještě před dotazem na Knihovny.cz
    const ano = await potvrdStejnou(stejne, 'Přeskočit');
    if (P !== p) return;
    if (!ano) { P = null; $('#frm').isbn.value = ''; if (kamera) spustSkener(true); return; }
    p.schvaleno = stejne.map(function (k) { return k.id; });
  }
  $('#frm').querySelectorAll('button').forEach(function (t) { t.disabled = true; });
  $('#frm').isbn.value = isbn;
  stavSkeneru('ISBN ' + isbn + '. Hledám na Knihovny.cz…');
  await dohledej(p);
}
// Údaje k už uložené knize, hlavně z fotky police: podle ISBN, jinak podle názvu a autora
function najdiUdaje(el) {
  if (P) return;
  const k = podleId('knihy', el.dataset.id);
  P = { isbn: k.isbn, dotaz: k.isbn || [k.nazev, k.autor].filter(Boolean).join(' '), knihaId: k.id, vydani: null, vyber: null, zprava: '' };
  el.disabled = true; el.textContent = 'Hledám…';
  return dohledej(P);
}
function doplnek(z) { // vyplněné údaje vydání; prázdné nesmí smazat, co už v soupisu je
  return Object.fromEntries(Object.entries(z).filter(function (x) { return x[1] != null && x[0] !== 'id' && x[0] !== 'druh'; }));
}
async function dohledej(p) {
  p.vydani = null; p.vyber = null; p.zprava = ''; p.znovu = false;
  try {
    const r = await Knihovny.najdi(p.dotaz || p.isbn);
    p.vydani = r.vydani; p.celkem = r.celkem;
    if (!r.vydani.length) p.zprava = 'Knihovny.cz tuhle knihu neznají. Doplň údaje ručně.';
    if (r.vydani.length === 1 && p.isbn) p.vyber = 0; // podle názvu vybírá vždy uživatel
  } catch (e) { log('hledání: ' + e.message); p.zprava = e.message; p.znovu = e.druh === 'vypadek'; }
  if (P !== p) return;
  if (p.knihaId) {
    if (p.vydani && p.vydani.length) return jdi('#/kniha/' + p.knihaId + '/vydani');
    render(); $('#chyba').textContent = p.zprava;
    return;
  }
  jdi(p.vydani && p.vydani.length > 1 ? '#/pridat/vydani' : '#/pridat/kniha');
}
async function hledejZnovu(el) {
  const p = P;
  if (spinavy() && !await potvrd('Hledat znovu?', 'Rozepsané údaje se zahodí.', 'Hledat', 'Zpět')) return;
  if (P !== p) return;
  el.disabled = true; el.textContent = 'Hledám…';
  await dohledej(p);
}
function popisVydani(v) { return [v.nakladatel, v.rok, v.vydani, v.jazyk].filter(Boolean).join(', '); }
function vVydani() {
  if (!P || !P.vydani) return jdi('#/pridat');
  podstranka('Které vydání to je?', P.knihaId ? '#/kniha/' + h(P.knihaId) : '#/pridat', '<p class="vedlejsi">' + (P.isbn ? 'ISBN ' : '') + h(P.isbn || P.dotaz) + (P.celkem > P.vydani.length ? '. Ukazuji ' + P.vydani.length + ' z ' + P.celkem + ' nalezených.' : '') + '</p><div class="karta" id="vydani">' + P.vydani.map(function (v, i) {
    return '<button class="kniha" data-akce="vyberVydani" data-i="' + i + '"><span class="nazev">' + h(v.nazev) + '</span>' + (v.podtitul ? '<span>' + h(v.podtitul) + '</span>' : '') + (v.autor ? '<span class="vedlejsi">' + h(v.autor) + '</span>' : '') +
      '<span class="vedlejsi mensi">' + h(popisVydani(v)) + '</span>' + (v.druh === 'kniha' ? '' : '<span class="druh">' + h(v.druh) + '</span>') + '</button>';
  }).join('') + '</div><button class="tl" data-akce="vyberVydani" data-i="-1">' + (P.knihaId ? 'Žádné z nich' : 'Žádné z nich, vyplnit ručně') + '</button>');
}
function vyberVydani(el) {
  P.vyber = Number(el.dataset.i);
  if (P.knihaId) return jdi('#/kniha/' + P.knihaId + (P.vyber < 0 ? '' : '/uprava'));
  P.zprava = P.vyber < 0 ? 'Doplň údaje ručně.' : '';
  jdi('#/pridat/kniha');
}
function zpravaVydani(p, z) {
  const radky = z ? ['Údaje z Knihovny.cz, před uložením je zkontroluj.', popisVydani(z)] : [p.zprava];
  if (z && z.druh !== 'kniha') radky.push('Pozor, záznam je ' + z.druh + '. Nakladatel, rok a vydání se můžou lišit.');
  if (z && p.isbn && z.isbn && z.isbn !== p.isbn) radky.push('Pozor, záznam má jiné ISBN (' + z.isbn + '). Uloží se to z tvojí knihy.');
  return '<div class="karta vnitrek" id="zprava">' + radky.filter(Boolean).map(function (r) { return '<p' + (/^Pozor/.test(r) ? ' class="err"' : '') + '>' + h(r) + '</p>'; }).join('') +
    (p.znovu ? '<button type="button" class="tl" data-akce="hledejZnovu">Hledat znovu</button>' : '') + '</div>';
}

/* ---------- Místa a místnosti ---------- */
function vMista() {
  const v = vyber();
  const pocet = function (misto, mistnost) { return S.knihy.filter(function (k) { return (!misto || k.misto_id === misto) && (!mistnost || k.mistnost_id === mistnost); }).length; };
  const radek = function (misto, mistnost, nazev, n) {
    const t = mistnost ? 'mistnosti' : 'mista', id = mistnost || misto, vybrano = (v.misto || '') === misto && (v.mistnost || '') === mistnost;
    const jmeno = '<span class="jmeno' + (mistnost ? '' : ' nazev') + '">' + h(nazev) + '</span>';
    if (upravaMist) return '<div class="volba' + (mistnost ? ' mistnost' : '') + '">' + jmeno + '<button class="male" data-akce="prejmenuj" data-t="' + t + '" data-id="' + h(id) + '" aria-label="Přejmenovat ' + h(nazev) + '">Přejmenovat</button>' +
      '<button class="male" data-akce="smazMisto" data-t="' + t + '" data-id="' + h(id) + '" aria-label="Smazat ' + h(nazev) + '">Smazat</button></div>';
    return '<div class="volba' + (mistnost ? ' mistnost' : '') + '"><label><input type="radio" name="misto" data-misto="' + h(misto) + '" data-mistnost="' + h(mistnost) + '"' + (vybrano ? ' checked' : '') + '>' + jmeno +
      '<span class="vedlejsi">' + (mistnost ? n : K.knih(n)) + '</span></label></div>';
  };
  podstranka('Kde jsou knihy', '#/', (upravaMist || !S.mista.length ? '' : '<div class="karta">' + radek('', '', 'Všechna místa', pocet()) + '</div>') + serad(S.mista).map(function (m) {
    return '<div class="karta" data-misto-karta="' + h(m.nazev) + '">' + radek(m.id, '', m.nazev, pocet(m.id)) + mistnostiMista(m.id).map(function (r) { return radek(m.id, r.id, r.nazev, pocet(m.id, r.id)); }).join('') +
      '<div class="volba mistnost"><button class="male" style="padding-left:0" data-akce="pridejMistnost" data-id="' + h(m.id) + '">Přidat místnost</button></div></div>';
  }).join('') + (S.mista.length ? '' : '<p class="prazdno vedlejsi">Zatím tu není žádné místo. Místo je domácnost, kde máte knihy.</p>') +
    '<p class="err" id="chyba" role="alert"></p><button class="tl' + (S.mista.length ? '' : ' hlavni') + '" data-akce="pridejMisto">Přidat místo</button>',
  S.mista.length ? '<button class="text" data-akce="upravMista">' + (upravaMist ? 'Hotovo' : 'Upravit') + '</button>' : '');
  app.querySelectorAll('input[name=misto]').forEach(function (i) {
    i.onchange = function () { nastavMisto(i.dataset.misto, i.dataset.mistnost); };
    i.closest('label').onclick = function (e) { if (e.target === i) setTimeout(function () { jdi('#/'); }, 0); }; // klepnutí vybere a vrátí se, šipky jen vybírají
  });
}
function dalsiPoradi(radky) { return radky.reduce(function (n, r) { return Math.max(n, r.poradi); }, 0) + 1; }
function pridejMisto() {
  let misto = null; // když selžou jen místnosti, místo se podruhé nezakládá
  return zeptejNaNazev('Nové místo', '', OBVYKLE_MISTNOSTI, async function (nazev, mistnosti) {
    if (!misto) { misto = (await Api.vloz('mista', [{ nazev: nazev, poradi: dalsiPoradi(S.mista) }]))[0]; nahrad('mista', misto); render(); }
    if (mistnosti.length) (await Api.vloz('mistnosti', mistnosti.map(function (n, i) { return { misto_id: misto.id, nazev: n, poradi: i + 1 }; }))).forEach(function (r) { nahrad('mistnosti', r); });
    render(); oznam('Místo je přidané');
  });
}
function pridejMistnost(el) {
  return zeptejNaNazev('Nová místnost: ' + podleId('mista', el.dataset.id).nazev, '', [], async function (nazev) {
    nahrad('mistnosti', (await Api.vloz('mistnosti', [{ misto_id: el.dataset.id, nazev: nazev, poradi: dalsiPoradi(mistnostiMista(el.dataset.id)) }]))[0]);
    render(); oznam('Místnost je přidaná');
  });
}
function prejmenuj(el) {
  const t = el.dataset.t, x = podleId(t, el.dataset.id);
  return zeptejNaNazev('Přejmenovat', x.nazev, [], async function (nazev) {
    const r = await Api.zmen(t, x.id, { nazev: nazev });
    if (r) nahrad(t, r); else { await nactiData(); oznam('Mezitím to někdo smazal'); }
    render();
  });
}
async function smazMisto(el) {
  const t = el.dataset.t, x = podleId(t, el.dataset.id), misto = t === 'mista';
  const n = S.knihy.filter(function (k) { return k[misto ? 'misto_id' : 'mistnost_id'] === x.id; }).length;
  if (n) { $('#chyba').textContent = x.nazev + ' nejde smazat: ' + (n === 1 ? 'je tu' : n < 5 ? 'jsou tu' : 'je tu') + ' ' + K.knih(n) + '. Nejdřív je přesuň jinam.'; return; }
  if (!await potvrd('Smazat ' + x.nazev + '?', misto && mistnostiMista(x.id).length ? 'Smažou se i jeho místnosti.' : '', 'Smazat')) return;
  try {
    await Api.smaz(t, x.id);
    odeber(t, x.id);
    if (misto) S.mistnosti = S.mistnosti.filter(function (r) { return r.misto_id !== x.id; });
    if (!S.mista.length) upravaMist = false;
    render(); oznam('Smazáno');
  } catch (e) {
    const text = e.code === '23503' ? x.nazev + ' nejde smazat, někdo sem mezitím přidal knihu.' : popisChyby(e);
    if (e.code === '23503') { try { await nactiData(); render(); } catch (e2) { log(e2.message); } }
    if ($('#chyba')) $('#chyba').textContent = text;
  }
}

/* ---------- Nastavení a záloha ---------- */
function vNastaveni() {
  podstranka('Nastavení', '#/', '<div class="karta vnitrek"><h2>Záloha</h2><p>Celý soupis včetně míst a místností v jednom souboru. Ulož ho mimo telefon, třeba do Souborů na iCloudu.</p><p id="posledni-zaloha">' + h(textPosledniZalohy()) + '</p>' +
    '<p class="err" id="zaloha-chyba" role="alert"></p><p id="zaloha-stav" role="status"></p><button class="tl hlavni" id="zaloha" data-akce="zalohuj">Stáhnout zálohu</button></div>' +
    '<div class="karta vnitrek"><h2>Žánry</h2><p>Přidat, přejmenovat, seřadit nebo smazat.</p><a class="tl" href="#/nastaveni/zanry">Upravit žánry</a></div>' +
    '<div class="karta vnitrek"><h2>Účet</h2><p>Přihlášen jako <span id="ucet">' + h(DEMO ? 'ukázka' : uzivatel && uzivatel.email) + '</span></p>' + (DEMO ? '' : '<button class="tl" data-akce="odhlasit">Odhlásit</button>') + '</div>' +
    '<p class="vedlejsi mensi" id="verze">verze ' + VERZE + (DEMO ? ', ukázka s vymyšlenými knihami' : '') + '</p>');
  if (hnedZalohovat) { hnedZalohovat = false; zalohuj($('#zaloha')); }
}
// Poslední záloha z tohoto zařízení: { cas, knih, otisk, odlozeno }. Ukázka má s appkou společné úložiště, proto do něj nezapisuje.
function posledniZaloha(z) {
  if (DEMO) return z ? zalohaUkazky = z : zalohaUkazky;
  return pamet('posledni-zaloha', z);
}
function textPosledniZalohy() {
  const z = posledniZaloha();
  return z ? 'Poslední záloha z tohoto zařízení: ' + datum(z.cas) + ', ' + K.knih(z.knih) + '.' : 'Z tohoto zařízení se ještě nezálohovalo.';
}
function pripominkaZalohy() { // na obrazovce Knihy
  const z = posledniZaloha();
  return !K.pripomenoutZalohu(z, Date.now(), S) ? '' : '<div class="karta vnitrek" id="pripominka"><p><strong>Je čas na zálohu.</strong> Poslední z tohoto zařízení je z ' + datum(z.cas) + ' a soupis se od té doby změnil.</p>' +
    '<div class="tlacitka"><button class="tl hlavni" data-akce="zalohovatHned">Zálohovat</button><button class="tl" data-akce="odlozZalohu">Připomenout za týden</button></div></div>';
}
async function zalohovatHned() { if (await smimZavrit()) { hnedZalohovat = true; jdi('#/nastaveni'); } }
function odlozZalohu() {
  posledniZaloha(Object.assign({}, posledniZaloha(), { odlozeno: Date.now() + 7 * K.DEN }));
  $('#pripominka').remove();
}
function zalohaPredana(z) {
  posledniZaloha({ cas: z.cas, knih: z.knih, otisk: z.otisk });
  if ($('#posledni-zaloha')) $('#posledni-zaloha').textContent = textPosledniZalohy();
}
// Záloha vždy čte čerstvá data ze serveru. Uložení je druhé klepnutí: iPhone dovolí nabídku sdílení jen hned po klepnutí.
async function zalohuj(el) {
  if (zalohaSoubor) return ulozZalohu();
  el.disabled = true; $('#zaloha-chyba').textContent = ''; $('#zaloha-stav').textContent = 'Načítám celý soupis…';
  let text = '', chyba = '', soubor = null;
  try {
    const cas = new Date(), z = K.zaloha(await Api.nacti(['mista', 'mistnosti', 'zanry', 'knihy']), VERZE, cas);
    const f = new File([JSON.stringify(z, null, 1)], 'knihovna-zaloha-' + K.den(cas) + '.json', { type: 'application/json' });
    soubor = { soubor: f, cas: cas.getTime(), knih: z.pocty.knihy, otisk: K.otiskSoupisu(z) };
    text = 'Záloha je připravená: ' + K.knih(z.pocty.knihy) + ', ' + K.pocet(z.pocty.mista, 'místo', 'místa', 'míst') + ', ' + K.pocet(z.pocty.mistnosti, 'místnost', 'místnosti', 'místností') + '.';
    log('záloha ' + f.size + ' B, ' + z.pocty.knihy + ' knih');
  } catch (e) { chyba = (e.code || jeVypadek(e) ? popisChyby(e) : e.message) + ' Záloha nevznikla.'; }
  if (!el.isConnected) return; // uživatel mezitím odešel
  zalohaSoubor = soubor; el.disabled = false;
  $('#zaloha-stav').textContent = text; $('#zaloha-chyba').textContent = chyba;
  if (soubor) el.textContent = 'Uložit soubor';
}
async function ulozZalohu() {
  const z = zalohaSoubor, s = z.soubor;
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare && navigator.canShare({ files: [s] })) {
    try { await navigator.share({ files: [s] }); zalohaPredana(z); oznam('Záloha je předaná'); return; } catch (e) {
      log('sdílení: ' + e.name);
      if (e.name === 'AbortError') return; // uživatel nabídku zavřel
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(s); a.download = s.name; document.body.append(a); a.click(); a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 60000);
  zalohaPredana(z); // dál už prohlížeč appce nic neřekne
  oznam('Záloha se stahuje');
}

/* ---------- Ovládání ---------- */
const AKCE = {
  odhlasit: function (el) { el.disabled = true; odhlasit(); }, znovu: function () { location.reload(); },
  vytahni: vytahni, pohled: prepniPohled, vyberHodnotu: vyberHodnotu,
  zrusFiltr: zrusFiltr, zrusVse: zrusVse, prepniFiltr: prepniFiltr, vymazFiltr: vymazFiltr,
  rezimVyberu: function () { V = V ? null : new Set(); ukazSeznam(); }, vyberVse: vyberVse, zrusVyber: function () { V = new Set(); ukazSeznam(); }, presunVybrane: async function () { if (await smimZavrit()) jdi('#/presun'); },
  vyberMisto: vyberMisto, zrusFiltryPc: zrusFiltryPc, seradTabulku: seradTabulku, otevriKnihu: function (el) { vyberKnihu(el.dataset.id, true); }, zavriDetail: zavriDetail, upravRadekTabulky: upravRadekTabulky, zrusUpravu: zrusUpravu, pridejHledane: pridejHledane,
  skenuj: skenuj, vyberVydani: vyberVydani, hledejZnovu: hledejZnovu, najdiUdaje: najdiUdaje,
  ctiZnovu: ctiZnovu, otevriZahozeny: otevriZahozeny, obnovPolici: obnovPolici, prectiZnovu: prectiZnovu, zahodPolici: zahodPolici, zvetsi: zvetsi,
  prectiFotky: prectiFotky, zastavFotky: zastavFotky, vyradFotku: vyradFotku, zjistiZbyva: function () { zjistiZbyva(R); },
  upravRadek: upravRadek, radekOk: radekOk, volbaRadku: volbaRadku, pridejRadek: pridejRadek,
  smazKnihu: smazKnihu, nabidka: nabidka, vymazPole: vymazPole, presto: presto, aktualni: function () { if (F.radek) zavriUpravu(); else jdi('#/kniha/' + F.id); },
  pridejMisto: pridejMisto, pridejMistnost: pridejMistnost, prejmenuj: prejmenuj, smazMisto: smazMisto,
  upravMista: function () { upravaMist = !upravaMist; render(); }, zalohuj: zalohuj, zalohovatHned: zalohovatHned, odlozZalohu: odlozZalohu,
  pridejZanr: pridejZanr, upravZanr: upravZanr, posunZanr: posunZanr
};
document.addEventListener('click', function (e) {
  const el = e.target.closest('[data-akce]');
  if (el) AKCE[el.dataset.akce](el);
});
if ('serviceWorker' in navigator && !DEMO) navigator.serviceWorker.register('sw.js').catch(function (e) { log('service worker: ' + e.message); });
start();
