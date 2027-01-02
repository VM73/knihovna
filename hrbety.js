/* Pohled Police: hřbety na lištách. Náhradní obálka do seznamu a detailu. Obojí se kreslí v CSS, žádné obrázky se neukládají.
   Skutečné pořadí knih na polici appka nezná, hřbety proto stojí podle názvu a je to u nich napsané. */
let vytazena = null; // id knihy, kterou uživatel v pohledu Police povytáhl
const PISMO_HRBETU = 17, NEJMENSI_PISMO = 13, OKRAJE_HRBETU = 36; // px; okraje = zlaté linky a mezera nahoře i dole
const sirkyNazvu = new Map();
let platno = null;

// Nejdřív zmenšit, co se ani pak nevejde, zkrátí CSS třemi tečkami
function pismoHrbetu(nazev, vyska) {
  if (!sirkyNazvu.has(nazev)) {
    if (!platno) platno = document.createElement('canvas').getContext('2d');
    platno.font = '600 ' + PISMO_HRBETU + 'px "EB Garamond", Georgia, serif';
    sirkyNazvu.set(nazev, platno.measureText(nazev).width);
  }
  const vejde = PISMO_HRBETU * (vyska - OKRAJE_HRBETU) / (sirkyNazvu.get(nazev) + 2);
  return Math.max(NEJMENSI_PISMO, Math.min(PISMO_HRBETU, Math.floor(vejde * 2) / 2));
}
function obalka(k, velka) {
  const pismeno = String(k.nazev).match(/[\p{L}\p{N}]/u);
  return '<span class="obalka vazba v' + K.vazba(k.nazev).barva + (velka ? ' velka' : '') + '" aria-hidden="true"><span>' + h(pismeno ? pismeno[0].toLocaleUpperCase('cs') : '?') + '</span></span>';
}
function hrbet(k) {
  const v = K.vazba(k.nazev);
  return '<button class="hrbet" data-akce="vytahni" data-id="' + h(k.id) + '" aria-pressed="' + (k.id === vytazena) + '" aria-label="' + h([k.nazev, k.autor].filter(Boolean).join(', ')) + '" style="width:' + v.sirka + 'px">' +
    '<span class="vazba v' + v.barva + '" style="height:' + v.vyska + 'px"><span style="font-size:' + pismoHrbetu(k.nazev, v.vyska) + 'px">' + h(k.nazev) + '</span></span></button>';
}
function htmlPolic(knihy) {
  let mistnost = null;
  return K.naPolice(knihy, serad(S.mista), serad(S.mistnosti)).map(function (p) {
    const kde = p.zbytek ? 'Bez regálu nebo police' : umisteni({ misto_id: p.misto_id, mistnost_id: p.mistnost_id }) + (p.mistnost_id ? '' : ', bez místnosti');
    const nadpis = p.zbytek || kde === mistnost ? '' : '<h2>' + h(kde) + '</h2>';
    mistnost = kde;
    return nadpis + '<section class="police"><div class="popis-police">' + (p.zbytek ? '<h2>' + kde + '</h2>' : '<h3>' + h(p.regal + ', ' + p.police) + '</h3>') + '<span class="vedlejsi mensi">' + K.knih(p.knihy.length) + '</span></div>' +
      '<div class="hrbety">' + p.knihy.map(hrbet).join('') + '</div></section>';
  }).join('');
}
// Počítač: police stojí vedle sebe v jednom vodorovném pásu. Šířka je spočítaná, aby pás při posouvání neposkakoval.
function htmlPolicVRade(knihy) {
  return K.naPolice(knihy, serad(S.mista), serad(S.mistnosti)).map(function (p) {
    const sirka = p.knihy.reduce(function (n, k) { return n + K.vazba(k.nazev).sirka + 2; }, 10), kde = p.zbytek ? 'Bez regálu nebo police' : umisteni({ misto_id: p.misto_id, mistnost_id: p.mistnost_id, regal: p.regal, police: p.police });
    return '<section class="police" style="width:' + Math.max(sirka, 150) + 'px"><div class="popis-police" title="' + h(kde) + '"><h3>' + h(kde) + '</h3><span class="vedlejsi mensi">' + K.knih(p.knihy.length) + '</span></div><div class="hrbety">' + p.knihy.map(hrbet).join('') + '</div></section>';
  }).join('');
}
function ukazPolice(knihy) {
  if (!knihy.some(function (k) { return k.id === vytazena; })) vytazena = null;
  $('#vysledky').innerHTML = '<div id="police">' + htmlPolic(knihy) + '</div>';
  ukazVytazenou(); nactiPismoHrbetu();
}
function nactiPismoHrbetu() {
  const pismo = '600 ' + PISMO_HRBETU + 'px "EB Garamond"';
  if (document.fonts && !document.fonts.check(pismo, 'aě')) document.fonts.load(pismo, 'aě').then(function (f) { // šířky změřené náhradním písmem neplatí
    sirkyNazvu.clear();
    if (f.length && $('#police')) ukazSeznam();
  }).catch(function (e) { log('písmo: ' + e.message); });
}
function ukazVytazenou() {
  const k = vytazena && $('#police') && podleId('knihy', vytazena), el = $('#vytazena');
  el.hidden = !k;
  el.innerHTML = k ? '<div class="karta"><div aria-live="polite"><p class="nazev">' + h(k.nazev) + '</p>' + (k.autor ? '<p class="vedlejsi">' + h(k.autor) + '</p>' : '') + '<p class="vedlejsi mensi">' + h(umisteni(k)) + '</p></div>' +
    '<a class="tl hlavni" href="#/kniha/' + h(k.id) + '">Otevřít</a></div>' : '';
}
function vytahni(el) {
  if ($('#pc')) { vyberKnihu(el.dataset.id, true).then(function (ok) { if (ok) ukazVybranou(); }); return; }
  const puvodni = $('.hrbet[aria-pressed=true]');
  if (puvodni) puvodni.setAttribute('aria-pressed', 'false');
  vytazena = puvodni === el ? null : el.dataset.id;
  if (vytazena) el.setAttribute('aria-pressed', 'true');
  ukazVytazenou();
  if (vytazena) el.scrollIntoView({ block: 'nearest' }); // kartička dole by knihu mohla zakrýt
}
