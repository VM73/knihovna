/* Fotka police: čtení, kontrola seznamu a hromadné uložení. Společné funkce jsou v app.js, fotka v fotka.js.
   Seznam je od přečtení v databázi (skeny), takže kontrola jde dokončit později i na jiném zařízení. */
let C = null; // probíhající čtení: { bezi, text, chyba, akce, umisteni, foto, otisk, puvodni, nahled }
let Z = null; // otevřená kontrola: { id, knihy, umisteni, upraveno, spinavy, fronta, bezOdpovedi, nahled }
const CENA_CTENI = 'Nové čtení se platí zvlášť, asi 0,50 Kč.';
const VYPRSI_MS = 5 * 60000; // stejně jako v sql/002_fotka_police.sql
const UPOZORNENI = {
  zakryte: 'Některé knihy jsou zakryté. Odkryj je a dofoť.', hrbetem_dozadu: 'Některé knihy jsou hřbetem dozadu. Otoč je a dofoť.',
  rozmazane: 'Fotka je rozmazaná. Zkontroluj názvy, nebo vyfoť polici znovu.',
  jine_medium: 'Na polici jsou i gramodesky, CD nebo DVD. Do seznamu nepatří.'
};
// znovu = opakování je nové placené čtení
const DUVODY = {
  spojeni: ['Čtení trvalo moc dlouho, nebo se přerušilo.', true], pretizeno: ['Služba AI je teď přetížená. Zkus to za chvíli.', true],
  odmitnuto: ['AI tuhle fotku odmítla přečíst. Vyfoť polici jinak.', true], neuplne: ['AI polici nedočetla. Vyfoť ji po menších částech.', true],
  odmitl_api: ['Služba AI čtení odmítla. Nejspíš je vyčerpaný měsíční limit, nebo neplatí klíč.', true],
  klic: ['Čtení fotek ještě není zapnuté, chybí klíč.'], nenasazeno: ['Čtení fotek ještě není zapnuté.'], zapis: ['Výsledek se nepodařilo uložit. Zkus to za 5 minut.'],
  prihlaseni: ['Server nepřijal přihlášení. Zkus to znovu, a když to nepomůže, odhlas se a znovu přihlas.'], pristup: ['Účet nemá přístup ke Knihovně.'], velikost: ['Fotka je moc velká.'], typ: ['Tenhle typ souboru nejde přečíst.']
};

function stavSkenu(s) { return s.stav === 'cte' && Date.now() - new Date(s.rezervovano) > VYPRSI_MS ? 'preruseno' : s.stav; }
function vstupFotky(text, trida) { return '<label class="tl foto ' + (trida || '') + '">' + text + '<input type="file" accept="image/jpeg,image/png" data-foto aria-label="' + text + '"></label>'; }
function kartaPolice() { // první na obrazovce Přidat; výběr umístění v ní platí i pro skener a ISBN
  const otevrene = S.skeny.filter(function (s) { return !['ulozeno', 'zruseno'].includes(s.stav); }).sort(function (a, b) { return a.vytvoreno < b.vytvoreno ? 1 : -1; });
  return (SIROKY.matches ? kartaFotek() : '<div class="karta vnitrek"><h2>Fotka police</h2><p>Vyfoť jednu polici zblízka a zepředu, ať jdou přečíst hřbety.</p>' + umisteniSbalene(vychoziUmisteni(), true) + bezMistnosti(vychoziUmisteni()) + vstupFotky('Vyfotit polici', 'hlavni') + '</div>') +
    (otevrene.length ? '<div class="karta" id="rozpracovane"><h2 class="nadpis-karty">Rozpracované police</h2>' + otevrene.map(function (s) {
      const stav = stavSkenu(s);
      return '<a class="kniha" href="#/police/' + h(s.id) + '"><p>' + h(umisteni(s) || 'Bez umístění') + '</p><p class="vedlejsi mensi">' + (stav === 'kontrola' ? K.knih(s.knihy.length) + ' ke kontrole' : stav === 'cte' ? 'Čte se' : 'Čtení se nepovedlo') + ', ' + datum(s.vytvoreno) + '</p></a>';
    }).join('') + '</div>' : '');
}
// Upozornění před focením i uložením. Text podle toho, jestli je z čeho vybírat.
function textBezMistnosti(u) {
  if (u.mistnost_id) return '';
  return mistnostiMista(u.misto_id).length ? 'Není vybraná místnost. Vyber ji v umístění.' : podleId('mista', u.misto_id).nazev + ' zatím nemá žádnou místnost. Přidej ji v záhlaví u výběru místa.';
}
function bezMistnosti(u) { return '<p class="err" id="bez-mistnosti" role="status">' + h(textBezMistnosti(u)) + '</p>'; }
function umisteniZFormulare() { const d = precti($('#frm')).data; return { misto_id: d.misto_id, mistnost_id: d.mistnost_id, regal: d.regal, police: d.police }; }
document.addEventListener('change', function (e) {
  if (!e.target.matches('input[data-foto]') || !e.target.files[0]) return;
  const soubor = e.target.files[0], u = umisteniZFormulare();
  e.target.value = ''; // stejný soubor jde vybrat znovu
  if (SIROKY.matches) return pridejFotky([soubor], u); // na počítači se před odesláním vždy potvrzuje cena
  zapamatujUmisteni(u);
  vyfoceno(soubor, u);
});

/* ---------- Čtení ---------- */
function naCteni() { return location.hash === '#/pridat/police'; }
function ukazCteni(c) { if (C === c && naCteni()) vCteni(); }
function vCteni() {
  const c = C;
  if (!c) return jdi('#/pridat');
  podstranka('Fotka police', '#/pridat', (c.nahled ? '<div class="nahled"><img src="' + c.nahled + '" alt="Vyfocená police"></div>' : '') + '<p class="vedlejsi">' + h(umisteni(c.umisteni)) + '</p>' +
    '<p role="status" id="cteni">' + h(c.bezi ? c.text : '') + '</p><p class="err" id="chyba" role="alert">' + h(c.chyba) + '</p>' +
    (c.akce ? (c.akce.znovu ? '<p class="vedlejsi">' + CENA_CTENI + '</p>' : '') + '<button class="tl hlavni" data-akce="' + (c.akce.akce || 'ctiZnovu') + '">' + h(c.akce.popis) + '</button>' : '') +
    (c.bezi ? '' : '<a class="tl" href="#/pridat">Zpět na přidání</a>'));
}
async function vyfoceno(soubor, u) {
  if (C && C.bezi || R.bezi) return oznam('Ještě čtu předchozí fotku');
  if (C && C.nahled) URL.revokeObjectURL(C.nahled);
  const c = C = { bezi: true, text: 'Připravuji fotku…', chyba: '', akce: null, umisteni: u, foto: null, otisk: null, puvodni: null, nahled: null };
  jdi('#/pridat/police');
  try {
    c.puvodni = await Fotka.otisk(soubor);
    const uz = S.skeny.find(function (s) { return s.otisk_puvodni === c.puvodni && s.knihy; });
    if (uz) return precteno(c, uz);
    c.foto = await Fotka.zmensi(soubor);
    c.otisk = await Fotka.otisk(c.foto);
    if (C !== c) return;
    c.nahled = URL.createObjectURL(c.foto);
    await Fotka.uloz(c.otisk, c.foto);
  } catch (e) { c.bezi = false; c.chyba = e.message; return ukazCteni(c); }
  await posliFotku(c, false);
}
// Jedno odeslání. Vrátí { hotovo: sken }, nebo { chyba, akce, limit }: akce.znovu = další pokus je nové placené čtení
async function odesliFotku(foto, udaje) {
  let o;
  try { o = await Api.cti(foto, udaje); } catch (e) {
    log('čtení: ' + e.name + ' ' + e.message);
    o = { stav: 'preruseno' };
  }
  if (!S.skeny) return {}; // mezitím odhlášen
  log('čtení: ' + o.stav + ' ' + (o.duvod || ''));
  if (o.sken) nahrad('skeny', o.sken);
  if (o.stav === 'hotovo') return { hotovo: o.sken };
  if (o.stav === 'limit') return { limit: true, chyba: 'Dnešní limit ' + o.strop + ' čtení je vyčerpaný. Zkus to zítra.', akce: null };
  if (o.stav === 'bezi') return { chyba: 'Tahle fotka se ještě čte.', akce: { popis: 'Podívat se znovu' } };
  if (o.stav === 'selhalo') return { chyba: 'Čtení téhle fotky se předtím nepovedlo.', akce: { popis: 'Přečíst znovu', znovu: true } };
  if (o.stav === 'preruseno') return { chyba: 'Spojení se přerušilo. Čtení ale mohlo doběhnout, hotové se podruhé neplatí.', akce: { popis: 'Zkusit znovu' } };
  const d = DUVODY[o.duvod] || ['Čtení se nepovedlo.'];
  return { chyba: d[0], akce: { popis: 'Zkusit znovu', znovu: !!d[1] } };
}
async function posliFotku(c, znovu) {
  c.bezi = true; c.chyba = ''; c.akce = null; c.text = 'Čtu knihy z fotky. Obvykle to trvá do 15 sekund.';
  ukazCteni(c);
  const v = await odesliFotku(c.foto, Object.assign({ otisk_puvodni: c.puvodni, znovu: znovu }, c.umisteni));
  if (C !== c) return; // odhlášení
  if (v.hotovo) return precteno(c, v.hotovo);
  Object.assign(c, { bezi: false, chyba: v.chyba, akce: v.akce });
  if (naCteni()) vCteni(); else oznam('Čtení police se nepovedlo');
}
function precteno(c, s) { // nový i dřív přečtený seznam
  c.bezi = false;
  if (s.stav === 'kontrola') {
    C = null; if (c.nahled) URL.revokeObjectURL(c.nahled);
    return naCteni() ? jdi('#/police/' + s.id) : oznam('Police je přečtená, čeká na kontrolu');
  }
  c.chyba = s.stav === 'ulozeno' ? 'Knihy z téhle fotky už jsou uložené.' : 'Seznam z téhle fotky je zahozený. Otevření nic nestojí.';
  c.akce = s.stav === 'ulozeno' ? null : { popis: 'Otevřít seznam', akce: 'otevriZahozeny', id: s.id };
  ukazCteni(c);
}
function ctiZnovu() { if (R.bezi) return oznam('Ještě čtu předchozí fotku'); return posliFotku(C, !!C.akce.znovu); }
async function otevriZahozeny(el) {
  const id = el.dataset.id || C.akce.id, s = podleId('skeny', id);
  el.disabled = true;
  try {
    const r = await Api.zmen('skeny', id, { stav: 'kontrola' }, s.upraveno) || await Api.radek('skeny', id);
    nahrad('skeny', r); C = null; jdi('#/police/' + id);
  } catch (e) { el.disabled = false; $('#chyba').textContent = popisChyby(e); }
}

/* ---------- Kontrola seznamu ---------- */
function vPolice(id) {
  const s = S.skeny && podleId('skeny', id), stav = s && stavSkenu(s);
  if (stav !== 'kontrola') return vPoliceJina(s, stav);
  if (!Z || Z.id !== id || !Z.spinavy && Z.upraveno !== s.upraveno) {
    if (Z && Z.nahled) URL.revokeObjectURL(Z.nahled);
    const mistoJe = podleId('mista', s.misto_id);
    Z = { id: id, knihy: JSON.parse(JSON.stringify(s.knihy)), umisteni: mistoJe ? { misto_id: s.misto_id, mistnost_id: s.mistnost_id, regal: s.regal, police: s.police } : vychoziUmisteni(),
      upraveno: s.upraveno, spinavy: !mistoJe, fronta: Promise.resolve(true), bezOdpovedi: [], nahled: null };
  }
  const z = Z, dofotit = s.upozorneni.map(function (u) { return UPOZORNENI[u]; }).filter(Boolean);
  if (s.necitelnych) dofotit.unshift(K.pocet(s.necitelnych, 'kniha z této řady nejde', 'knihy z této řady nejdou', 'knih z této řady nejde') + ' přečíst. Doplň ' + (s.necitelnych === 1 ? 'ji' : 'je') + ' ručně.');
  podstranka('Kontrola police', '#/pridat', '<form id="frm" novalidate><div class="nahled" id="nahled" hidden><img alt="Vyfocená police" data-akce="zvetsi"></div><div class="vedle-fotky">' + umisteniSbalene(z.umisteni) + bezMistnosti(z.umisteni) +
    (dofotit.length ? '<div class="karta vnitrek nejiste" id="upozorneni">' + dofotit.map(function (t) { return '<p>' + h(t) + '</p>'; }).join('') + '</div>' : '') +
    '<div id="radky"></div><button type="button" class="tl" data-akce="pridejRadek">Doplnit knihu</button>' + vstupFotky('Dofotit další část police') +
    '<button type="button" class="tl pozor" data-akce="zahodPolici" data-id="' + h(id) + '">Zahodit seznam</button>' +
    '<div class="lista"><p class="err" id="chyba" role="alert"></p><button class="tl hlavni" id="ulozit"></button></div></div></form>');
  nabidky(); ukazRadky(); ukazNahled(z, s.otisk);
  const frm = $('#frm');
  frm.addEventListener('input', zmenaUmisteni);
  frm.addEventListener('change', function (e) {
    if (!e.target.name) return;
    zmenaUmisteni(e); z.umisteni = umisteniZFormulare(); zapamatujUmisteni(z.umisteni); zapisSeznam(z, true);
  });
  frm.addEventListener('submit', function (e) { e.preventDefault(); ulozPolici(z); });
}
async function ukazNahled(z, otisk) {
  if (!z.nahled) { const b = await Fotka.nacti(otisk); if (b && !z.nahled) z.nahled = URL.createObjectURL(b); }
  const el = $('#nahled');
  if (Z === z && z.nahled && el) { el.firstChild.src = z.nahled; el.hidden = false; }
}
function vPoliceJina(s, stav) { // čtení běží, nepovedlo se, nebo je seznam uzavřený
  const text = !s ? 'Tenhle seznam tu není.' : { cte: 'Fotka se ještě čte.', ulozeno: 'Knihy z téhle fotky jsou uložené.', zruseno: 'Seznam je zahozený. Otevření nic nestojí.' }[stav] || 'Čtení se nepovedlo nebo přerušilo.';
  const nepovedlo = stav === 'chyba' || stav === 'preruseno', tl = function (akce, popis, trida) { return '<button class="tl ' + trida + '" data-akce="' + akce + '" data-id="' + h(s.id) + '">' + popis + '</button>'; };
  podstranka('Fotka police', '#/pridat', (s ? '<p class="vedlejsi">' + h(umisteni(s)) + '</p>' : '') + '<p role="status">' + text + '</p><p class="err" id="chyba" role="alert"></p>' +
    (stav === 'cte' ? tl('obnovPolici', 'Podívat se znovu', 'hlavni') : '') + (stav === 'zruseno' ? tl('otevriZahozeny', 'Otevřít seznam', 'hlavni') : '') +
    (nepovedlo ? '<div id="znovu"><p>Vyfoť polici znovu.</p></div>' + tl('zahodPolici', 'Zahodit', 'pozor') : ''));
  if (nepovedlo) Fotka.nacti(s.otisk).then(function (b) {
    if (b && $('#znovu') && location.hash === '#/police/' + s.id) $('#znovu').innerHTML = '<p class="vedlejsi">' + CENA_CTENI + '</p>' + tl('prectiZnovu', 'Přečíst znovu', 'hlavni');
  });
}
async function obnovPolici(el) {
  el.disabled = true;
  try { const r = await Api.radek('skeny', el.dataset.id); if (r) nahrad('skeny', r); render(); } catch (e) { el.disabled = false; $('#chyba').textContent = popisChyby(e); }
}
async function prectiZnovu(el) {
  const s = podleId('skeny', el.dataset.id), b = await Fotka.nacti(s.otisk);
  if (C && C.bezi || R.bezi) return oznam('Ještě čtu předchozí fotku');
  const c = C = { umisteni: s, foto: b, otisk: s.otisk, puvodni: s.otisk_puvodni, nahled: URL.createObjectURL(b) };
  jdi('#/pridat/police');
  return posliFotku(c, true);
}
function zvetsi(el) { el.parentNode.classList.toggle('velky'); }

// Co s řádkem: shoda = stejná kniha v soupisu nebo výš v seznamu, pozor = čeká na uživatele
function posudRadky(knihy) {
  const nove = [];
  return knihy.map(function (k) {
    const shoda = K.stejneNaPolici(S.knihy, k)[0] || K.stejneNaPolici(nove, k)[0] || null;
    const kus = k.akce === 'kus' && (podleId('knihy', k.kus_id) || nove.find(function (n) { return n.id === k.kus_id; }));
    const akce = k.akce === 'kus' && !kus ? null : k.akce || null; // kniha, ke které kus patřil, mezitím zmizela
    if (akce === 'nova' || !akce) nove.push(k);
    return { k: k, akce: akce, shoda: kus || shoda, rozhodnout: !!shoda && !akce || k.akce === 'kus' && !kus, nejista: k.jistota === 'castecne' && !k.zkontrolovano && !akce };
  });
}
function ukazRadky() {
  const r = posudRadky(Z.knihy), pozor = function (x) { return x.rozhodnout || x.nejista; };
  const radek = function (x) {
    const k = x.k, id = ' data-id="' + h(k.id) + '"', volba = function (akce, popis) { return '<button type="button" data-akce="volbaRadku" data-volba="' + akce + '"' + id + ' aria-pressed="' + (x.akce === akce) + '">' + popis + '</button>'; };
    return '<div class="radek-police' + (pozor(x) ? ' nejiste' : '') + '"' + id + '><button type="button" class="kniha" data-akce="upravRadek"' + id + '><span class="nazev">' + h(k.nazev) + '</span>' + (k.autor ? '<span class="vedlejsi">' + h(k.autor) + '</span>' : '<span class="vedlejsi mensi">Bez autora</span>') + '</button>' +
      (x.shoda ? '<p class="mensi">' + (x.shoda.cislo ? 'Už máte: ' + h([x.shoda.nazev, umisteni(x.shoda)].filter(Boolean).join(', ')) : 'V seznamu je dvakrát.') + '</p><div class="stitky">' + volba('kus', 'Další kus') + volba('preskocit', 'Přeskočit') + volba('nova', 'Jiná kniha') + '</div>'
        : x.nejista ? '<p class="druh mensi">Nejisté, porovnej s hřbetem.</p><div class="stitky"><button type="button" data-akce="radekOk"' + id + '>Je to správně</button></div>' : '') + '</div>';
  };
  const skupina = function (nadpis, radky) { return radky.length ? '<h2>' + nadpis + '</h2><div class="karta">' + radky.map(radek).join('') + '</div>' : ''; };
  const resit = r.filter(pozor), ok = r.filter(function (x) { return !pozor(x); }), n = r.filter(function (x) { return x.akce !== 'preskocit'; }).length, ulozit = $('#ulozit');
  $('#radky').innerHTML = skupina('Zkontroluj ' + K.pocet(resit.length, 'knihu', 'knihy', 'knih'), resit) + skupina('V pořádku ' + K.knih(ok.length), ok) + (r.length ? '' : '<p class="prazdno vedlejsi">Na fotce se nenašla žádná kniha.</p>');
  ulozit.textContent = n || !r.length ? 'Uložit ' + K.pocet(n, 'knihu', 'knihy', 'knih') : 'Hotovo, nic nepřidávat';
  ulozit.disabled = !r.length;
  return r;
}
function radekPodleId(el) { return Z.knihy.find(function (k) { return k.id === el.dataset.id; }); }
function radekOk(el) { radekPodleId(el).zkontrolovano = true; ukazRadky(); return zapisSeznam(Z, true); }
function volbaRadku(el) {
  const k = radekPodleId(el), x = posudRadky(Z.knihy).find(function (r) { return r.k === k; }), akce = el.dataset.volba;
  k.akce = akce; k.kus_id = akce === 'kus' ? x.shoda.id : null;
  ukazRadky(); return zapisSeznam(Z, true);
}
async function dialogKnihy(nadpis, k, smazat) { // vrátí { nazev, autor }, 'smazat' nebo null
  let nazev = k.nazev, autor = k.autor, chyba = '';
  for (;;) {
    const r = await dialog('<h2>' + nadpis + '</h2><div class="pole"><label for="d_nazev">Název</label><input id="d_nazev" name="nazev" autocomplete="off" value="' + h(nazev) + '"></div><div class="pole"><label for="d_autor">Autor</label><input id="d_autor" name="autor" autocomplete="off" value="' + h(autor) + '"></div>' +
      (k.nakladatel ? '<p class="vedlejsi mensi">Nakladatel na hřbetu: ' + h(k.nakladatel) + '</p>' : '') + '<p class="err" role="alert">' + chyba + '</p><div class="vedle"><button class="tl hlavni" value="ano">Použít</button><button class="tl" value="">Zrušit</button></div>' +
      (smazat ? '<button class="tl pozor" value="smazat">Smazat ze seznamu</button>' : ''));
    if (r.volba === 'smazat') return 'smazat';
    if (r.volba !== 'ano') return null;
    nazev = r.data.get('nazev'); autor = r.data.get('autor');
    if (K.text(nazev)) return { nazev: K.text(nazev), autor: K.text(autor) };
    chyba = 'Napiš název.';
  }
}
async function upravRadek(el) {
  const z = Z, k = radekPodleId(el), r = await dialogKnihy('Upravit knihu', k, true);
  if (!r || Z !== z || !z.knihy.includes(k)) return;
  if (r === 'smazat') z.knihy = z.knihy.filter(function (x) { return x !== k; });
  else {
    if (r.nazev !== k.nazev || r.autor !== k.autor) k.akce = k.kus_id = null; // jiný název může znamenat jinou shodu
    Object.assign(k, r, { zkontrolovano: true });
  }
  ukazRadky(); return zapisSeznam(z, true);
}
async function pridejRadek() {
  const z = Z, r = await dialogKnihy('Doplnit knihu', {}, false);
  if (!r || Z !== z) return;
  z.knihy.push({ id: crypto.randomUUID(), poradi: 1 + Math.max.apply(null, z.knihy.map(function (k) { return k.poradi; }).concat(0)), nazev: r.nazev, autor: r.autor, nakladatel: null, jistota: 'precteno', zkontrolovano: true });
  ukazRadky(); return zapisSeznam(z, true);
}

/* ---------- Zápis ---------- */
function obsahSeznamu(x) { // k porovnání; databáze mění pořadí klíčů v JSON
  return JSON.stringify([x.misto_id, x.mistnost_id || null, x.regal || null, x.police || null, x.knihy.map(function (k) { return [k.id, k.poradi, k.nazev, k.autor || null, k.akce || null, k.kus_id || null, !!k.zkontrolovano]; })]);
}
// Zápisy jdou po jednom. Vrátí true, když je v databázi přesně to, co je na obrazovce.
function zapisSeznam(z, zmena) {
  if (zmena) z.spinavy = true;
  return z.fronta = z.fronta.then(async function () {
    if (!z.spinavy) return true;
    if (Z !== z) return false;
    const data = Object.assign({ knihy: JSON.parse(JSON.stringify(z.knihy)) }, { misto_id: z.umisteni.misto_id, mistnost_id: z.umisteni.mistnost_id || null, regal: z.umisteni.regal || null, police: z.umisteni.police || null });
    z.spinavy = false;
    try {
      let r = await Api.zmen('skeny', z.id, data, z.upraveno);
      if (!r) {
        const ted = await Api.radek('skeny', z.id);
        // Můj dřívější zápis se povedl, jen nepřišla odpověď: není to cizí změna
        if (ted && ted.stav === 'kontrola' && z.bezOdpovedi.includes(obsahSeznamu(ted))) r = await Api.zmen('skeny', z.id, data, ted.upraveno);
        if (!r) { await zmenenoJinde(z, ted); return false; }
      }
      nahrad('skeny', r); z.upraveno = r.upraveno; z.bezOdpovedi = [];
      if (Z === z && $('#chyba')) $('#chyba').textContent = '';
      return true;
    } catch (e) {
      z.spinavy = true; z.bezOdpovedi.push(obsahSeznamu(data));
      const t = popisChyby(e);
      if (Z === z && $('#chyba')) $('#chyba').textContent = t + ' Poslední změna zatím není uložená.';
      return false;
    }
  });
}
async function zmenenoJinde(z, ted) {
  if (Z !== z) return;
  if (ted && ted.stav === 'ulozeno') return policeUlozena(z, 'Knihy z téhle police jsou uložené');
  Z = null; zavriDialogy();
  if (ted) nahrad('skeny', ted); else odeber('skeny', z.id);
  Object.assign(S, await Api.nacti(['mista', 'mistnosti', 'knihy']));
  if (location.hash === '#/police/' + z.id) render();
  oznam('Seznam mezitím změnil někdo jiný, tady je jeho verze');
}
async function ulozPolici(z) {
  const tl = $('#ulozit');
  if (tl.dataset.bezi) return;
  const chyba = function (t) { if (Z === z && $('#chyba')) $('#chyba').textContent = t; };
  tl.dataset.bezi = '1'; tl.disabled = true; chyba('');
  try {
    S.knihy = (await Api.nacti(['knihy'])).knihy; // kniha mohla mezitím přibýt z jiného zařízení
    if (Z !== z) return;
    const r = ukazRadky(), rozhodnout = r.filter(function (x) { return x.rozhodnout; }), nejiste = r.filter(function (x) { return x.nejista; });
    tl.disabled = true;
    if (rozhodnout.length) {
      document.querySelector('.radek-police[data-id="' + rozhodnout[0].k.id + '"]').scrollIntoView({ block: 'center' });
      return chyba('Vyber, co s ' + (rozhodnout.length === 1 ? 'knihou, kterou' : 'knihami, které') + ' už máte.');
    }
    if (nejiste.length && !await potvrd('Uložit i nejisté?', K.pocet(nejiste.length, 'kniha je přečtená', 'knihy jsou přečtené', 'knih je přečtených') + ' jen částečně.', 'Uložit', 'Zpět ke kontrole')) return;
    if (Z !== z) return;
    const nove = r.filter(function (x) { return x.akce === 'nova' || !x.akce; }).length; // další kusy a přeskočené umístění nemění
    if (nove && !z.umisteni.mistnost_id && !await potvrd('Uložit bez místnosti?', K.pocet(nove, 'kniha se uloží', 'knihy se uloží', 'knih se uloží') + ' jen sem: ' + umisteni(z.umisteni) + '.', 'Uložit bez místnosti', 'Zpět')) return;
    if (Z !== z) return;
    z.knihy.forEach(function (k) { if (!k.akce) k.akce = 'nova'; });
    if (!await zapisSeznam(z, true)) return;
    const o = await Api.ulozSken(z.id, z.upraveno);
    if (o.stav === 'konflikt') return await zmenenoJinde(z, await Api.radek('skeny', z.id));
    const n = r.filter(function (x) { return x.akce !== 'preskocit'; }).length;
    await policeUlozena(z, n ? 'Uloženo ' + K.pocet(n, 'kniha', 'knihy', 'knih') : 'Hotovo, nic se nepřidalo');
  } catch (e) { chyba(popisChyby(e) + ' Seznam zůstal, zkus to znovu.'); } finally { delete tl.dataset.bezi; if (Z === z) ukazRadky(); }
}
async function policeUlozena(z, text) {
  const s = podleId('skeny', z.id);
  Z = null; if (z.nahled) URL.revokeObjectURL(z.nahled);
  s.stav = 'ulozeno';
  Fotka.smaz(s.otisk);
  try { S.knihy = (await Api.nacti(['knihy'])).knihy; } catch (e) { log('obnovení knih: ' + e.message); text += ', seznam knih se obnoví po načtení'; }
  oznam(text); jdi('#/');
}
async function zahodPolici(el) {
  const s = podleId('skeny', el.dataset.id);
  if (!await potvrd('Zahodit seznam?', 'Knihy z téhle fotky se neuloží.', 'Zahodit', 'Zpět')) return;
  el.disabled = true;
  try {
    if (Z && Z.id === s.id) await Z.fronta;
    const r = await Api.zmen('skeny', s.id, { stav: 'zruseno' }, podleId('skeny', s.id).upraveno), ted = r || await Api.radek('skeny', s.id);
    if (ted) nahrad('skeny', ted);
    Z = null;
    if (!r) { render(); return oznam('Seznam mezitím změnil někdo jiný'); }
    Fotka.smaz(s.otisk); oznam('Seznam je zahozený'); jdi('#/pridat');
  } catch (e) { el.disabled = false; $('#chyba').textContent = popisChyby(e); }
}
