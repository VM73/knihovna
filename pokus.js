/* Pokusná stránka etapy 1: skener EAN-13, Knihovny.cz a obálky z Open Library. Bez přihlášení a bez databáze. */
var VERZE = 1;
var MAX_DOTAZU = 10; // do odpovědi provozovatele Knihovny.cz jen ruční zkoušky
var API = 'https://www.knihovny.cz/api/v1/search';
var POLE = ['id', 'title', 'primaryAuthors', 'cleanIsbn', 'publishers', 'publicationDates', 'edition', 'formats', 'subjects', 'languages'];

function $(id) { return document.getElementById(id); }
var DEBUG = new URLSearchParams(location.search).get('debug') === '1';
function log(msg, chyba) {
  (chyba ? console.error : console.log)('[knihovna]', msg);
  if (!DEBUG) return;
  $('debug').hidden = false;
  $('debug').textContent += new Date().toLocaleTimeString('cs-CZ') + (chyba ? ' CHYBA ' : ' ') + msg + '\n';
  if (chyba) $('debug').classList.add('chyba-js');
}
window.addEventListener('error', function (e) { log(e.message + ' @' + e.lineno, true); });
window.addEventListener('unhandledrejection', function (e) { log(String(e.reason && e.reason.message || e.reason), true); });

var zPlochy = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
$('verze').textContent = 'verze ' + VERZE + (zPlochy ? ', z plochy' : ', v prohlížeči');
log('start, ' + navigator.userAgent);

function stav(id, text, chyba) { $(id).textContent = text; $(id).className = chyba ? 'chyba' : ''; }

/* ---------- Skener ---------- */
var WASM_LIMIT_MS = 10000;
var proud = null, prectene = [], detektor = null, priprava = null;

// Stažení .wasm má časový limit a jedno opakování: zaseknuté stahování by jinak skener nechalo čekat bez hlášky.
function stahniWasm(pokusu) {
  return fetch('vendor/zxing_reader.wasm', { signal: AbortSignal.timeout(WASM_LIMIT_MS) }).then(function (r) {
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.arrayBuffer();
  }).catch(function (e) {
    log('wasm: ' + e.name + ' ' + e.message, true);
    if (pokusu > 1) return stahniWasm(pokusu - 1);
    throw new Error('Skener se nepodařilo načíst. Zkontroluj připojení a zkus to znovu.');
  });
}
function pripravSkener() {
  if (!priprava) priprava = stahniWasm(2).then(function (data) {
    return BarcodeDetectionAPI.prepareZXingModule({ overrides: { wasmBinary: data }, fireImmediately: true });
  }).then(function () {
    detektor = new BarcodeDetectionAPI.BarcodeDetector({ formats: ['ean_13'] });
    log('skener připraven');
  }).catch(function (e) { priprava = null; throw e; });
  return priprava;
}
// Vrací text prvního EAN-13 v obrázku nebo videu, jinak null
function prectiKod(zdroj) {
  return pripravSkener().then(function () { return detektor.detect(zdroj); }).then(function (k) { return k.length ? k[0].rawValue : null; });
}

function zastav() {
  if (proud) proud.getTracks().forEach(function (t) { t.stop(); });
  proud = null;
  $('video').hidden = true;
  $('skenovat').textContent = 'Spustit skener';
}
function zpracujKod(kod) {
  var r = Isbn.naIsbn13(kod);
  log('kód ' + kod + ' -> ' + (r.isbn || r.chyba));
  if (r.chyba) { stav('sken-stav', r.chyba, true); return false; }
  if (prectene.indexOf(r.isbn) < 0) {
    prectene.push(r.isbn);
    var li = document.createElement('li'); li.textContent = r.isbn; $('kody').appendChild(li);
  }
  $('isbn').value = r.isbn;
  stav('sken-stav', 'Přečteno: ' + r.isbn);
  return true;
}
function smycka(zacatek) {
  if (!proud) return;
  prectiKod($('video')).catch(function (e) { log('detekce: ' + e.message, true); return null; }).then(function (kod) {
    if (!proud) return;
    if (kod && zpracujKod(kod)) { log('sken trval ' + Math.round(performance.now() - zacatek) + ' ms'); return zastav(); }
    setTimeout(function () { smycka(zacatek); }, 120);
  });
}
$('skenovat').onclick = function () {
  if (proud) { zastav(); return stav('sken-stav', ''); }
  if (!navigator.mediaDevices) return stav('sken-stav', 'Fotoaparát tady nejde použít. Otevři stránku přes HTTPS.', true);
  $('skenovat').disabled = true;
  stav('sken-stav', 'Spouštím fotoaparát…');
  var nacteni = pripravSkener(); nacteni.catch(function () {}); // chyba se ukáže níž
  navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }).then(function (s) {
    proud = s;
    $('video').srcObject = s; $('video').hidden = false;
    return $('video').play();
  }).then(function () { return nacteni; }).then(function () {
    var n = proud.getVideoTracks()[0].getSettings();
    log('kamera ' + n.width + 'x' + n.height);
    $('skenovat').textContent = 'Zastavit';
    stav('sken-stav', 'Namiř na čárový kód na zadní straně knihy.');
    smycka(performance.now());
  }).catch(function (e) {
    log('kamera: ' + e.name + ' ' + e.message, true);
    zastav();
    stav('sken-stav', /^Skener/.test(e.message) ? e.message : e.name === 'NotAllowedError' ? 'Přístup k fotoaparátu je zakázaný. Povol ho, nebo napiš ISBN ručně.' : 'Fotoaparát se nepodařilo spustit. Napiš ISBN ručně.', true);
  }).then(function () { $('skenovat').disabled = false; });
};

/* ---------- Knihovny.cz ---------- */
var pamet = {}; // ISBN -> odpověď, stejný dotaz se podruhé neposílá
function dotazu(pridat) {
  var n = 0;
  try { n = Number(localStorage.getItem('knihovna-pokus-dotazu')) || 0; if (pridat) localStorage.setItem('knihovna-pokus-dotazu', ++n); } catch (e) { log('localStorage nejde'); }
  $('pocet').textContent = 'Dotazy na Knihovny.cz z tohoto zařízení: ' + n + ' z ' + MAX_DOTAZU + '.';
  return n;
}
function najdi(isbn) {
  if (pamet[isbn]) return Promise.resolve(pamet[isbn]);
  if (dotazu() >= MAX_DOTAZU) return Promise.reject(new Error('Zkušební limit ' + MAX_DOTAZU + ' dotazů je vyčerpaný.'));
  dotazu(true);
  var q = new URLSearchParams({ lookfor: isbn, type: 'AllFields', limit: '10' });
  POLE.forEach(function (p) { q.append('field[]', p); });
  var t = performance.now();
  return fetch(API + '?' + q, { signal: AbortSignal.timeout(15000) }).then(function (r) {
    log('Knihovny.cz HTTP ' + r.status + ', ' + Math.round(performance.now() - t) + ' ms');
    if (!r.ok) throw new Error('Knihovny.cz teď neodpovídá (' + r.status + '). Zkus to později.');
    return r.json();
  }).then(function (d) { return pamet[isbn] = d; }, function (e) {
    log(e.name + ' ' + e.message, true);
    throw /^Knihovny/.test(e.message) ? e : new Error('Knihovny.cz se nepodařilo načíst. Zkontroluj připojení.');
  });
}
function radek(rodic, text) { var p = document.createElement('p'); p.textContent = text; rodic.appendChild(p); }
function ukaz(isbn, d) {
  var box = $('vysledek'); box.textContent = '';
  var z = (d.records || []).slice().sort(function (a, b) { return tisk(b) - tisk(a); }); // tištěné knihy první
  if (!z.length) return stav('hledani-stav', 'Kniha nenalezena.', true);
  stav('hledani-stav', 'Nalezeno záznamů: ' + d.resultCount);
  var k = z[0];
  var img = document.createElement('img');
  img.alt = 'Obálka'; img.width = 100;
  img.onload = function () { log('obálka je'); };
  img.onerror = function () { log('obálka není'); img.remove(); radek(box, 'Obálka v Open Library není.'); };
  img.src = 'https://covers.openlibrary.org/b/isbn/' + isbn + '-M.jpg?default=false';
  box.appendChild(img);
  radek(box, k.title);
  radek(box, [(k.primaryAuthors || []).join(', '), (k.publishers || []).join(', ').replace(/[,\s]+$/, ''), (k.publicationDates || []).join(', '), k.edition].filter(Boolean).join(' · '));
  radek(box, 'ISBN v záznamu: ' + (k.cleanIsbn || 'chybí') + ' → ' + (Isbn.naIsbn13(k.cleanIsbn).isbn || 'nejde převést'));
  log(JSON.stringify(k));
}
function tisk(k) { return (k.formats || []).some(function (f) { return /BOOKS/.test(f); }) ? 1 : 0; }
$('hledat').onclick = function () {
  var r = Isbn.naIsbn13($('isbn').value);
  $('vysledek').textContent = '';
  if (r.chyba) return stav('hledani-stav', r.chyba, true);
  $('hledat').disabled = true;
  stav('hledani-stav', 'Hledám…');
  najdi(r.isbn).then(function (d) { ukaz(r.isbn, d); }, function (e) { stav('hledani-stav', e.message, true); })
    .then(function () { $('hledat').disabled = false; });
};
dotazu();
