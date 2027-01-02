/* Fotky polic na počítači (od 1024 px): přetažení nebo výběr víc souborů, náhled, potvrzení ceny a čtení po jedné.
   Odesílá jen klepnutí na „Přečíst“. Fronta se při první chybě zastaví a nic sama neopakuje.
   Přečtené seznamy jsou hned v databázi (skeny), neodeslané fotky jen v paměti: zavřením okna zmizí a nic nestojí. */
const STROP_CTENI = 40, CENA_FOTKY = 0.5; // strop je v databázi (sql/002_fotka_police.sql), tady jen k zobrazení
const TYPY_FOTEK = 'image/*,.heic,.heif';
function prazdneFotky() { return { fotky: [], u: null, bezi: false, stop: false, priprava: 0, zbyva: null, zbyvaChyba: false, zprava: '', odmitnute: [] }; }
let R = prazdneFotky(); // fotky: { id, jmeno, puvodni, otisk, foto, nahled, police, stav: ceka | cte | hotovo | chyba, chyba, znovu, sken, drive }

function jeVeFotkach() { return location.hash === '#/pridat/fotky'; }
function kPrecteni() { return R.fotky.filter(function (f) { return f.stav === 'ceka' || f.stav === 'chyba'; }); }
function zapomenFotky() { R.stop = true; R.fotky.forEach(function (f) { URL.revokeObjectURL(f.nahled); }); R = prazdneFotky(); }
addEventListener('pagehide', function () { R.stop = true; }); // ani stránka odložená v paměti prohlížeče nic dalšího nepošle
addEventListener('beforeunload', function (e) { if (R.bezi || kPrecteni().length) e.preventDefault(); });

/* ---------- Výběr a přetažení ---------- */
function vstupFotek(text, trida) { return '<label class="tl foto ' + (trida || '') + '">' + text + '<input type="file" multiple accept="' + TYPY_FOTEK + '" data-fotky aria-label="' + text + '"></label>'; }
function kartaFotek() { // na obrazovce Přidat místo karty Vyfotit polici
  const n = R.fotky.length;
  return '<div class="karta vnitrek pretazeni"><h2>Fotky polic</h2><p>Přetáhni sem fotky, nebo je vyber ze souborů. Na každé má být jedna police zblízka a zepředu. Před čtením uvidíš cenu.</p>' + umisteniSbalene(vychoziUmisteni(), true) + bezMistnosti(vychoziUmisteni()) +
    vstupFotek('Vybrat fotky', 'hlavni') + (n ? '<a class="tl" href="#/pridat/fotky">' + (R.bezi ? 'Čtu fotky, zobrazit' : 'Zpět k fotkám (' + n + ')') + '</a>' : '') + '</div>';
}
document.addEventListener('change', function (e) {
  if (!e.target.matches('input[data-fotky]') || !e.target.files.length) return;
  const soubory = Array.from(e.target.files);
  e.target.value = '';
  pridejFotky(soubory, umisteniFotek());
});
function umisteniFotek() { return jeVeFotkach() ? R.u : umisteniZFormulare(); }
function neseSoubory(e) { return e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files'); }
function lzePustit() { return SIROKY.matches && stavAppky === 'bezi' && S.skeny && S.mista.length && !$('dialog') && /^#\/pridat(\/fotky)?$/.test(location.hash); }
// Soubor puštěný mimo by prohlížeč otevřel místo appky
['dragover', 'drop'].forEach(function (u) { document.addEventListener(u, function (e) {
  if (!neseSoubory(e)) return;
  const lze = lzePustit() && !R.bezi;
  e.preventDefault();
  e.dataTransfer.dropEffect = lze ? 'copy' : 'none';
  document.body.classList.toggle('pousti', u === 'dragover' && lze);
  if (u !== 'drop') return;
  if (lze) pridejFotky(Array.from(e.dataTransfer.files), umisteniFotek());
  else if (R.bezi) oznam('Počkej, až se přečtou předchozí fotky');
}); });
document.addEventListener('dragleave', function (e) { if (!e.relatedTarget) document.body.classList.remove('pousti'); });

async function jeHeic(soubor) { // podle obsahu, přípona ani typ nemusí sedět
  const z = new TextDecoder('latin1').decode(await soubor.slice(4, 12).arrayBuffer());
  return /^ftyp(heic|heix|heim|heis|hevc|hevx|mif1|msf1)/.test(z);
}
async function pridejFotky(soubory, u) {
  const r = R;
  if (r.bezi) return oznam('Počkej, až se přečtou předchozí fotky');
  if (!soubory.length) return;
  r.fotky = r.fotky.filter(function (f) { if (f.stav === 'hotovo') URL.revokeObjectURL(f.nahled); return f.stav !== 'hotovo'; });
  const jedina = !r.fotky.length && !r.priprava && soubory.length === 1;
  r.u = { misto_id: u.misto_id, mistnost_id: u.mistnost_id || null, regal: u.regal || null, police: null };
  zapamatujUmisteni(u);
  r.zprava = ''; r.odmitnute = []; r.priprava += soubory.length;
  if (jeVeFotkach()) vFotky(); else jdi('#/pridat/fotky');
  zjistiZbyva(r);
  for (const s of soubory) { // po jedné, velké fotky by naráz zaplnily paměť
    try {
      const puvodni = await Fotka.otisk(s);
      if (R !== r) return;
      if (r.fotky.some(function (f) { return f.puvodni === puvodni; })) r.odmitnute.push(s.name + ': tahle fotka už v seznamu je.');
      else {
        let foto;
        try { foto = await Fotka.zmensi(s); } catch (e) {
          throw new Error(await jeHeic(s) || /\.hei[cf]$/i.test(s.name) ? 'formát HEIC tenhle prohlížeč neumí otevřít. Ulož fotku jako JPG a přidej ji znovu.' : 'tenhle soubor nejde otevřít jako fotka.');
        }
        const otisk = await Fotka.otisk(foto);
        if (R !== r) return;
        if (r.fotky.some(function (f) { return f.otisk === otisk; })) r.odmitnute.push(s.name + ': tahle fotka už v seznamu je.');
        else {
          const f = { id: crypto.randomUUID(), jmeno: s.name, puvodni: puvodni, otisk: otisk, foto: foto, nahled: URL.createObjectURL(foto), police: jedina ? u.police || '' : '', stav: 'ceka', chyba: '', znovu: false, sken: null, drive: false };
          uzPrectena(f); r.fotky.push(f);
        }
      }
    } catch (e) { if (R !== r) return; r.odmitnute.push(s.name + ': ' + e.message); }
    r.priprava--;
    ukazFotky();
  }
}
// Přečtená fotka se znovu neposílá. Nepovedené čtení jde zopakovat, ale je to nové placené čtení.
function uzPrectena(f) {
  const s = S.skeny.find(function (x) { return (x.otisk_puvodni === f.puvodni || x.otisk === f.otisk) && x.knihy; });
  if (s) { Object.assign(f, { stav: 'hotovo', sken: s.id, drive: true, chyba: '' }); return true; }
  const n = S.skeny.find(function (x) { return x.otisk === f.otisk; });
  if (n && ['chyba', 'preruseno'].includes(stavSkenu(n))) Object.assign(f, { stav: 'chyba', chyba: 'Čtení téhle fotky se předtím nepovedlo.', znovu: true });
  return false;
}
async function zjistiZbyva(r) {
  try { r.zbyva = Math.max(0, STROP_CTENI - await Api.ctenoDnes(K.pulnoc(new Date()))); r.zbyvaChyba = false; } catch (e) { log('strop čtení: ' + e.message); r.zbyva = null; r.zbyvaChyba = true; }
  if (R === r) ukazFotky();
}

/* ---------- Obrazovka ---------- */
function vFotky() {
  if (!S.skeny || !R.u || !podleId('mista', R.u.misto_id)) return jdi('#/pridat');
  podstranka('Fotky polic', '#/pridat', '<form id="frm" novalidate><div class="karta vnitrek pretazeni"><h2>Společné umístění</h2><div class="mrizka">' + poleUmisteni(R.u) + '</div>' + bezMistnosti(R.u) + vstupFotek('Přidat další fotky') + '</div>' +
    '<p class="err" id="odmitnute" role="alert"></p><datalist id="nazvy-polic"></datalist><div id="fotky"></div><div class="karta vnitrek" id="souhrn"></div></form>');
  const frm = $('#frm'), obal = document.createElement('div'); // polici má každá fotka vlastní, společné pole zůstane skryté a prázdné
  obal.hidden = true; frm.police.closest('.pole').before(obal); obal.append(frm.police.closest('.pole'), $('#n_police'));
  const r = $('#n_regal'), p = r.previousElementSibling, sloupec = document.createElement('div');
  sloupec.className = 's-nabidkou'; p.before(sloupec); sloupec.append(p, r);
  nabidky();
  frm.addEventListener('submit', function (e) { e.preventDefault(); }); // Enter v poli nesmí nic odeslat
  frm.addEventListener('input', function (e) {
    const id = e.target.dataset.policeFotky;
    if (id) { const f = R.fotky.find(function (x) { return x.id === id; }); if (f) f.police = e.target.value; } else if (e.target.name) zmenaUmisteni(e);
  });
  frm.addEventListener('change', function (e) {
    if (!e.target.name) return;
    zmenaUmisteni(e); R.u = umisteniZFormulare(); zapamatujUmisteni(R.u); ukazFotky();
  });
  ukazFotky();
}
function ukazFotky() {
  if (!jeVeFotkach() || !$('#fotky')) return;
  const r = R, a = document.activeElement, fokus = a && a.id && $('#frm').contains(a) ? a.id : null, n = kPrecteni().length;
  $('#frm').querySelectorAll('.pretazeni input, .pretazeni select').forEach(function (x) { x.disabled = r.bezi; });
  $('#frm').querySelector('.pretazeni').classList.toggle('zamceno', r.bezi);
  $('#nazvy-polic').innerHTML = K.pouzite(S.knihy, 'police', r.u.misto_id, r.u.mistnost_id, r.u.regal).map(function (x) { return '<option value="' + h(x) + '">'; }).join('');
  $('#odmitnute').innerHTML = r.odmitnute.map(h).join('<br>');
  $('#fotky').innerHTML = r.fotky.map(function (f) {
    const s = f.sken && podleId('skeny', f.sken), stav = s && stavSkenu(s);
    const text = f.stav === 'cte' ? 'Čtu knihy…' : f.stav === 'chyba' ? f.chyba : f.stav === 'ceka' ? 'Neodesláno' :
      (f.drive ? 'Už přečtená, znovu se neplatí. ' : 'Přečteno. ') + (stav === 'ulozeno' ? 'Knihy jsou uložené.' : stav === 'zruseno' ? 'Seznam je zahozený.' : s ? K.knih(s.knihy.length) + ' ke kontrole.' : '');
    return '<div class="karta fotka ' + f.stav + '" data-id="' + f.id + '"><img src="' + f.nahled + '" alt="Náhled ' + h(f.jmeno) + '"><div><p class="jmeno" title="' + h(f.jmeno) + '">' + h(f.jmeno) + '</p>' +
      (f.stav === 'hotovo' ? '' : '<div class="pole"><label for="p_' + f.id + '">Police</label><input id="p_' + f.id + '" data-police-fotky="' + f.id + '" list="nazvy-polic" autocomplete="off" value="' + h(f.police) + '"' + (r.bezi ? ' disabled' : '') + '></div>') +
      '<p class="' + (f.stav === 'chyba' ? 'err' : 'vedlejsi') + '">' + h(text) + '</p>' +
      (f.stav === 'hotovo' && s && stav !== 'ulozeno' ? '<a class="tl hlavni" href="#/police/' + h(s.id) + '">' + (stav === 'kontrola' ? 'Zkontrolovat' : 'Zobrazit') + '</a>' : '') +
      (r.bezi ? '' : '<button type="button" class="tl" id="v_' + f.id + '" data-akce="vyradFotku" data-id="' + f.id + '" aria-label="Vyřadit ' + h(f.jmeno) + '">Vyřadit</button>') + '</div></div>';
  }).join('');
  const zbyva = r.zbyva === null ? r.zbyvaChyba ? '<p class="err">Nepodařilo se zjistit, kolik čtení dnes zbývá.</p><button type="button" class="tl" data-akce="zjistiZbyva">Zjistit znovu</button>' : '<p class="vedlejsi">Zjišťuji, kolik čtení dnes zbývá…</p>' :
    '<p id="zbyva">Dnes zbývá ' + r.zbyva + ' z ' + STROP_CTENI + ' čtení.</p>' + (n && !r.zbyva ? '<p class="err">Dnešní limit je vyčerpaný. Zkus to zítra.</p>' : r.zbyva < n ? '<p class="err">Na všechny fotky to nestačí, čtení se zastaví po ' + r.zbyva + '. fotce.</p>' : '');
  $('#souhrn').innerHTML = (r.priprava ? '<p class="vedlejsi">Připravuji fotky, zbývá ' + r.priprava + '…</p>' : '') + (r.zprava ? '<p id="zprava" role="status">' + h(r.zprava) + '</p>' : '') +
    (r.bezi ? '<p>Fotky se čtou po jedné, každá obvykle do 15 sekund. Když okno zavřeš, přečtené zůstanou a další se neodešlou.</p><button type="button" class="tl" data-akce="zastavFotky"' + (r.stop ? ' disabled' : '') + '>' + (r.stop ? 'Zastavím po téhle fotce' : 'Zastavit po téhle fotce') + '</button>' :
      n ? '<p id="odhad"><strong>' + pocetFotek(n) + '</strong> k přečtení, odhad ' + cenaFotek(n) + '.</p>' + zbyva + '<button type="button" class="tl hlavni" id="precist" data-akce="prectiFotky"' + (r.priprava || !r.zbyva ? ' disabled' : '') + '>Přečíst ' + K.pocet(n, 'fotku', 'fotky', 'fotek') + ', asi ' + cenaFotek(n) + '</button>' :
        r.priprava ? '' : '<p class="vedlejsi">Žádná fotka nečeká na přečtení.</p>');
  if (fokus && $('#' + CSS.escape(fokus))) $('#' + CSS.escape(fokus)).focus({ preventScroll: true });
}
function pocetFotek(n) { return K.pocet(n, 'fotka', 'fotky', 'fotek'); }
function cenaFotek(n) { return (n * CENA_FOTKY).toFixed(2).replace('.', ',') + ' Kč'; }
function vyradFotku(el) {
  if (R.bezi) return;
  R.fotky = R.fotky.filter(function (f) { if (f.id === el.dataset.id) URL.revokeObjectURL(f.nahled); return f.id !== el.dataset.id; });
  R.zprava = ''; R.odmitnute = []; ukazFotky();
}

/* ---------- Čtení po jedné ---------- */
function zastavFotky() { R.stop = true; ukazFotky(); }
async function prectiFotky() {
  const r = R, davka = kPrecteni();
  if (r.bezi || r.priprava || !davka.length) return;
  if (C && C.bezi) return oznam('Ještě čtu předchozí fotku');
  Object.assign(r, { bezi: true, stop: false, zprava: '', odmitnute: [] });
  ukazFotky();
  let duvod = '';
  try {
    const skeny = await Api.skeny(); // fotku mohlo mezitím přečíst jiné zařízení
    if (R !== r) return;
    if (skeny) S.skeny = skeny;
    for (const f of davka) {
      const znovu = f.znovu;
      if (r.stop) { duvod = 'Zastaveno.'; break; }
      if (uzPrectena(f)) continue;
      Object.assign(f, { stav: 'cte', chyba: '' }); ukazFotky();
      await Fotka.uloz(f.otisk, f.foto); // ke kontrole i po zavření okna
      if (R !== r) return;
      if (r.stop) { f.stav = 'ceka'; duvod = 'Zastaveno.'; break; }
      const police = K.sjednot(f.police, K.pouzite(S.knihy, 'police', r.u.misto_id, r.u.mistnost_id, r.u.regal).concat(K.pouzite(S.knihy, 'police', r.u.misto_id, r.u.mistnost_id)));
      const v = await odesliFotku(f.foto, Object.assign({ otisk_puvodni: f.puvodni, znovu: znovu || f.znovu }, r.u, { police: police }));
      if (R !== r) return; // odhlášení
      if (v.hotovo) { Object.assign(f, { stav: 'hotovo', sken: v.hotovo.id, znovu: false }); ukazFotky(); continue; }
      if (v.limit) f.stav = 'ceka'; else Object.assign(f, { stav: 'chyba', chyba: v.chyba, znovu: !!(v.akce && v.akce.znovu) });
      duvod = (v.limit ? '' : f.jmeno + ': ') + v.chyba; break;
    }
  } catch (e) { log('fotky: ' + e.message); duvod = popisChyby(e); } finally {
    if (R === r) {
      r.bezi = false; r.stop = false;
      davka.forEach(function (f) { if (f.stav === 'cte') f.stav = 'ceka'; });
      const ok = davka.filter(function (f) { return f.stav === 'hotovo'; }).length, zbytek = davka.filter(function (f) { return f.stav !== 'hotovo'; });
      r.zprava = zbytek.length ? duvod + ' Přečteno ' + ok + ' z ' + davka.length + '. Nepřečtené: ' + zbytek.map(function (f) { return f.jmeno; }).join(', ') + '. Dál se nic neposílá.' : 'Hotovo, přečteno ' + ok + ' z ' + davka.length + '. Teď zkontroluj seznamy knih.';
      ukazFotky(); zjistiZbyva(r);
      if (!jeVeFotkach()) oznam(zbytek.length ? 'Čtení fotek se zastavilo' : 'Fotky jsou přečtené, čekají na kontrolu');
    }
  }
}
