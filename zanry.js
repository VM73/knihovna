/* Nastavení, Žánry. Tabulka zanry nemá sloupec upraveno, souběh proto hlídá podmínka na název nebo pořadí, které uživatel viděl. */
function naZanrech() { return location.hash === '#/nastaveni/zanry'; } // uživatel mezitím neodešel
function knihZanru(id) { return S.knihy.filter(function (k) { return k.zanr_id === id; }).length; }
function vZanry() {
  const zanry = serad(S.zanry);
  podstranka('Žánry', '#/nastaveni', (zanry.length ? '<div class="karta" id="zanry">' + zanry.map(function (z, i) {
    const posun = function (o, popis, ikonka, nejde) { return '<button class="male" data-akce="posunZanr" data-id="' + h(z.id) + '" data-o="' + o + '" aria-label="Posunout ' + h(z.nazev) + ' ' + popis + '"' + (nejde ? ' disabled' : '') + '>' + ikona(ikonka, 20) + '</button>'; };
    return '<div class="volba zanr"><span class="jmeno">' + h(z.nazev) + '<span class="vedlejsi mensi">' + K.knih(knihZanru(z.id)) + '</span></span>' + posun(-1, 'nahoru', 'nahoru', i === 0) + posun(1, 'dolů', 'dolu', i === zanry.length - 1) +
      '<button class="male" data-akce="upravZanr" data-id="' + h(z.id) + '" aria-label="Upravit ' + h(z.nazev) + '">Upravit</button></div>';
  }).join('') + '</div>' : '<p class="prazdno vedlejsi">Zatím tu není žádný žánr.</p>') +
    '<p class="err" id="chyba" role="alert"></p><button class="tl" data-akce="pridejZanr">Přidat žánr</button>');
}
// Něco se mezitím změnilo jinde: ukáže platný stav a proč se nic neuložilo
async function zanrySeZmenily(text) {
  await nactiData();
  if (!naZanrech()) return;
  render(); if ($('#chyba')) $('#chyba').textContent = text;
}
function chybaZanru(e) { const text = popisChyby(e); if ($('#chyba')) $('#chyba').textContent = text; }

function pridejZanr() {
  return zeptejNaNazev('Nový žánr', '', [], async function (nazev) {
    nahrad('zanry', (await Api.vloz('zanry', [{ nazev: nazev, poradi: dalsiPoradi(S.zanry) }]))[0]);
    render(); oznam('Žánr je přidaný');
  });
}
async function upravZanr(el) {
  const z = podleId('zanry', el.dataset.id);
  const r = await zeptejNaNazev('Upravit žánr', z.nazev, [], async function (nazev) {
    if (nazev === z.nazev) return;
    const novy = await Api.zmen('zanry', z.id, { nazev: nazev }, null, { nazev: z.nazev });
    if (!novy) return zanrySeZmenily('Žánr ' + z.nazev + ' mezitím změnil nebo smazal někdo jiný. Nový název se neuložil.');
    nahrad('zanry', novy); render(); oznam('Žánr je přejmenovaný');
  }, 'Smazat žánr');
  if (r === 'navic') await smazZanr(z);
}
async function posunZanr(el) {
  const id = el.dataset.id, o = Number(el.dataset.o), videne = serad(S.zanry), nove = videne.slice(), i = nove.findIndex(function (z) { return z.id === id; });
  nove.splice(i + o, 0, nove.splice(i, 1)[0]);
  $('#zanry').querySelectorAll('button').forEach(function (t) { t.disabled = true; }); $('#chyba').textContent = '';
  const otisk = function (zanry) { return JSON.stringify(serad(zanry).map(function (z) { return [z.id, z.poradi]; })); };
  const jinde = 'Žánry mezitím změnil někdo jiný. Podívej se na jejich pořadí a zkus to znovu.';
  try {
    if (otisk((await Api.nacti(['zanry'])).zanry) !== otisk(videne)) return await zanrySeZmenily(jinde);
    for (const [n, z] of nove.entries()) {
      if (z.poradi === n + 1) continue;
      const novy = await Api.zmen('zanry', z.id, { poradi: n + 1 }, null, { poradi: z.poradi });
      if (!novy) return await zanrySeZmenily(jinde);
      nahrad('zanry', novy);
    }
    if (otisk((await Api.nacti(['zanry'])).zanry) !== otisk(S.zanry)) return await zanrySeZmenily(jinde); // změna žánru, který se tady nezapisoval
  } catch (e) { // část pořadí už může být uložená
    if (!naZanrech()) return;
    render(); return chybaZanru(e);
  }
  if (!naZanrech()) return;
  render();
  const radek = Array.from(document.querySelectorAll('[data-akce=posunZanr]')).filter(function (t) { return t.dataset.id === id && !t.disabled; });
  (radek.find(function (t) { return Number(t.dataset.o) === o; }) || radek[0]).focus({ preventScroll: true });
}
// Počet knih je vždy čerstvý ze serveru a těsně před smazáním se ověří znovu. Knihám žánr vyprázdní databáze sama (on delete set null).
async function smazZanr(z) {
  try {
    await nactiData();
    if (!naZanrech()) return;
    for (let zmena = ''; ;) {
      const ted = podleId('zanry', z.id), n = knihZanru(z.id);
      if (!ted) { render(); return oznam('Žánr už mezitím smazal někdo jiný'); }
      if (ted.nazev !== z.nazev) { render(); $('#chyba').textContent = 'Žánr ' + z.nazev + ' mezitím někdo přejmenoval na ' + ted.nazev + '. Nesmazal se.'; return; }
      render();
      if (!await potvrd('Smazat žánr ' + z.nazev + '?', zmena + (n ? 'Žánr se vyprázdní u ' + K.pocet(n, 'knihy', 'knih', 'knih') + '. Knihy v soupisu zůstanou.' : 'Nemá ho žádná kniha.') + ' Nejde to vrátit.', 'Smazat')) return;
      await nactiData();
      if (!naZanrech()) return;
      if (knihZanru(z.id) === n) break;
      zmena = 'Počet knih se mezitím změnil. ';
    }
    const smazano = await Api.smaz('zanry', z.id, null, { nazev: z.nazev });
    if (!smazano) return await zanrySeZmenily('Žánr ' + z.nazev + ' mezitím změnil nebo smazal někdo jiný. Podívej se na seznam a zkus to znovu.');
    odeber('zanry', z.id);
    S.knihy.forEach(function (k) { if (k.zanr_id === z.id) k.zanr_id = null; });
    try { await nactiData(); } catch (e) { log('obnovení dat: ' + e.message); } // databáze u těch knih změnila i čas úpravy, bez něj by další uložení hlásilo souběh
    if (naZanrech()) render();
    oznam('Žánr je smazaný');
  } catch (e) { chybaZanru(e); }
}
