/* Skener čárových kódů EAN-13. Čtečka (.wasm, 1 MB) se stahuje až při prvním spuštění.
   Fotoaparát zůstává mezi knihami zapnutý, aby se iPhone znovu neptal na povolení. Vypne ho odchod z přidávání,
   appka na pozadí nebo minuta bez přečteného kódu. */
const Skener = (function () {
  const limity = { wasm: 10000, necinnost: 60000, stejny: 2000 }; // ms
  let detektor = null, priprava = null, proud = null, beh = 0, casovac = 0, konec = null;
  let posledni = null; // { kod, cas }: kniha, která po uložení zůstala před fotoaparátem, se nečte znovu

  // Stažení .wasm má časový limit a jedno opakování: zaseknuté stahování by jinak skener nechalo čekat bez hlášky.
  async function stahniWasm(pokusu) {
    try {
      const r = await fetch('vendor/zxing_reader.wasm', { signal: AbortSignal.timeout(limity.wasm) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.arrayBuffer();
    } catch (e) {
      log('wasm: ' + e.name + ' ' + e.message);
      if (pokusu > 1) return stahniWasm(pokusu - 1);
      throw new Error('Skener se nepodařilo načíst. Zkontroluj připojení a zkus to znovu, nebo napiš ISBN ručně.');
    }
  }
  function priprav() {
    if (!priprava) priprava = stahniWasm(2).then(function (data) {
      return BarcodeDetectionAPI.prepareZXingModule({ overrides: { wasmBinary: data }, fireImmediately: true });
    }).then(function () {
      detektor = new BarcodeDetectionAPI.BarcodeDetector({ formats: ['ean_13'] });
      log('skener připraven');
    }).catch(function (e) { priprava = null; throw e; });
    return priprava;
  }
  // Text prvního EAN-13 v obrázku nebo videu, jinak null
  async function precti(zdroj) {
    await priprav();
    const k = await detektor.detect(zdroj);
    return k.length ? k[0].rawValue : null;
  }

  function zastavProud(s) { if (s) s.getTracks().forEach(function (t) { t.stop(); }); }
  function hlidej() { clearTimeout(casovac); casovac = setTimeout(vypni, limity.necinnost); }
  function pauza() { beh++; konec = null; } // čtení skončí, fotoaparát běží dál, nejdéle do minuty nečinnosti
  function vypni() {
    const k = konec;
    pauza(); clearTimeout(casovac);
    zastavProud(proud); proud = null;
    if (k) k();
  }
  // naKod(kod) vrátí true, když se má čtení zastavit. naKonec() = skener se vypnul sám nebo tlačítkem.
  // navazat = další kniha hned po předchozí. Vrací false, když uživatel mezitím odešel.
  async function spust(video, naKod, naKonec, navazat) {
    pauza();
    const muj = beh, od = performance.now();
    konec = naKonec;
    if (!navazat) posledni = null; else if (posledni) posledni.cas = od;
    try {
      if (!navigator.mediaDevices) throw new Error('Skener tady nejde použít. Napiš ISBN ručně.');
      const nacteni = priprav(); nacteni.catch(function () {}); // chyba se ukáže níž
      if (!proud || proud.getVideoTracks()[0].readyState !== 'live') {
        zastavProud(proud); proud = null;
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } });
        if (muj !== beh) { zastavProud(s); return false; }
        proud = s;
        s.getVideoTracks()[0].addEventListener('ended', function () { if (proud === s) vypni(); }); // třeba příchozí hovor
      }
      hlidej();
      video.srcObject = proud; video.hidden = false;
      await video.play();
      await nacteni;
    } catch (e) {
      if (muj !== beh) return false;
      log('skener: ' + e.name + ' ' + e.message);
      vypni();
      throw /^Skener/.test(e.message) ? e : new Error(e.name === 'NotAllowedError' ? 'Přístup k fotoaparátu je zakázaný. Povol ho, nebo napiš ISBN ručně.' : 'Fotoaparát se nepodařilo spustit. Napiš ISBN ručně.');
    }
    if (muj !== beh) return false;
    smycka(muj, video, naKod, od);
    return true;
  }
  async function smycka(muj, video, naKod, od) {
    let chyba = '';
    while (muj === beh) {
      let kod = null;
      try { kod = await precti(video); } catch (e) { if (e.message !== chyba) log('detekce: ' + (chyba = e.message)); }
      if (muj !== beh) return;
      if (kod) {
        const ted = performance.now(), stejny = posledni && posledni.kod === kod && ted - posledni.cas < limity.stejny;
        posledni = { kod: kod, cas: ted };
        if (!stejny) {
          hlidej();
          log('kód přečten za ' + Math.round(ted - od) + ' ms');
          if (naKod(kod)) { if (muj === beh) pauza(); return; }
        }
      }
      await new Promise(function (r) { setTimeout(r, 120); });
    }
  }
  return { spust, pauza, vypni, precti, priprav, limity, zapnuty: function () { return !!proud; } };
})();
