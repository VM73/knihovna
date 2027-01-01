/* Fotka police: zmenšení bez polohy a uložení jen v tomhle zařízení (IndexedDB), dokud se knihy neuloží.
   Když úložiště nejde, fotka zůstane jen v paměti a po zavření appky chybí náhled. */
(function (g) {
  const KVALITA = 0.9, DEN_MS = 24 * 3600000;
  const pamet = new Map(); // otisk -> Blob
  async function otisk(blob) {
    const b = new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()));
    return Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
  }
  // Nový JPEG z plátna nemá EXIF, tedy ani polohu a čas pořízení
  async function zmensi(soubor) {
    const url = URL.createObjectURL(soubor), img = new Image(), platno = document.createElement('canvas');
    try {
      img.src = url; await img.decode();
      const r = K.rozmerFotky(img.naturalWidth, img.naturalHeight), c = platno.getContext('2d');
      platno.width = r.w; platno.height = r.h;
      c.imageSmoothingQuality = 'high'; c.drawImage(img, 0, 0, r.w, r.h);
      const blob = await new Promise(function (h) { platno.toBlob(h, 'image/jpeg', KVALITA); });
      if (!blob) throw new Error('plátno');
      log('fotka ' + r.w + 'x' + r.h + ', ' + Math.round(blob.size / 1024) + ' kB');
      return blob;
    } catch (e) {
      log('fotka: ' + e.name + ' ' + e.message);
      throw new Error('Tuhle fotku nejde otevřít. Vyfoť polici znovu.');
    } finally { URL.revokeObjectURL(url); platno.width = platno.height = 0; }
  }

  /* ---------- Úložiště ---------- */
  let otevreni = null;
  function otevri() {
    return otevreni = otevreni || new Promise(function (ano, ne) {
      const r = indexedDB.open('knihovna-fotky', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('fotky', { keyPath: 'otisk' }); };
      r.onsuccess = function () { ano(r.result); }; r.onerror = r.onblocked = function () { ne(r.error || new Error('blokováno')); };
    }).catch(function (e) { otevreni = null; throw e; });
  }
  async function sklad(rezim, prace) { // vrátí výsledek požadavku, při jakékoli chybě null
    if (DEMO) return null;
    try {
      const d = await otevri();
      return await new Promise(function (ano, ne) {
        const t = d.transaction('fotky', rezim), r = prace(t.objectStore('fotky'));
        t.oncomplete = function () { ano(r.result); }; t.onerror = t.onabort = function () { ne(t.error); };
      });
    } catch (e) { log('fotky: úložiště nejde, ' + (e && e.name)); return null; }
  }
  async function uloz(o, blob) {
    pamet.set(o, blob);
    const data = await blob.arrayBuffer(); // starší Safari neumí uložit Blob
    await sklad('readwrite', function (s) { return s.put({ otisk: o, cas: Date.now(), data: data }); });
  }
  async function nacti(o) {
    if (pamet.has(o)) return pamet.get(o);
    const z = await sklad('readonly', function (s) { return s.get(o); });
    return z ? new Blob([z.data], { type: 'image/jpeg' }) : null;
  }
  async function smaz(o) { pamet.delete(o); await sklad('readwrite', function (s) { return s.delete(o); }); }
  // Fotky uložených a zahozených polic (i z jiného zařízení) a den staré fotky, které nikdo nečetl
  async function uklid(skeny) {
    const vse = await sklad('readonly', function (s) { return s.getAll(); });
    for (const f of vse || []) {
      const s = skeny.find(function (x) { return x.otisk === f.otisk; });
      if (s ? s.stav === 'ulozeno' || s.stav === 'zruseno' : f.cas < Date.now() - DEN_MS) await smaz(f.otisk);
    }
  }
  function zapomen() { pamet.clear(); return sklad('readwrite', function (s) { return s.clear(); }); }
  g.Fotka = { otisk, zmensi, uloz, nacti, smaz, uklid, zapomen };
})(globalThis);
