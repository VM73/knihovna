/* ISBN: kontrola a převod na ISBN-13. Čisté výpočty, testy v tests/isbn.test.mjs. */
(function (g) {
  function kontrolni13(s12) {
    var n = 0;
    for (var i = 0; i < 12; i++) n += Number(s12[i]) * (i % 2 ? 3 : 1);
    return String((10 - n % 10) % 10);
  }
  function platne10(s) {
    var n = 0;
    for (var i = 0; i < 10; i++) n += (s[i] === 'X' ? 10 : Number(s[i])) * (10 - i);
    return n % 11 === 0;
  }
  // USB čtečka na české klávesnici píše místo číslic znaky z horní řady
  function zCtecky(s) {
    var t = s.trim().toLowerCase();
    return /^[+ěščřžýáíé]{9}([+ěščřžýáíé]{4}|[+ěščřžýáíéx])$/.test(t) ? t.replace(/[^x]/g, function (c) { return '+ěščřžýáíé'.indexOf(c) < 9 ? '+ěščřžýáí'.indexOf(c) + 1 : 0; }) : s;
  }
  // Vrací { isbn: '978…' } nebo { chyba: 'hláška pro uživatele' }
  function naIsbn13(vstup) {
    // Pryč mezery, všechny druhy pomlček, dvojtečky, tečky a neviditelné znaky z kopírování
    var s = zCtecky(String(vstup == null ? '' : vstup)).replace(/[\s\p{Pd}\p{Cf}\u2212\u2043:.]/gu, '').toUpperCase();
    if (/^ISBN/.test(s)) {
      s = s.slice(4);
      // „ISBN-10“ a „ISBN-13“: pozná se podle délky, aby se neuřízl začátek skutečného čísla
      if (/^1[03]/.test(s) && (s.length === 12 || s.length === 15)) s = s.slice(2);
    }
    if (/^\d{13}$/.test(s)) {
      if (!/^97[89]/.test(s)) return { chyba: 'Tohle není kód knihy. Kód knihy začíná 978 nebo 979.' };
      if (kontrolni13(s) !== s[12]) return { chyba: 'ISBN nesedí, zkontroluj opsané číslice.' };
      return { isbn: s };
    }
    if (/^\d{9}[\dX]$/.test(s)) {
      if (!platne10(s)) return { chyba: 'ISBN nesedí, zkontroluj opsané číslice.' };
      var z = '978' + s.slice(0, 9);
      return { isbn: z + kontrolni13(z) };
    }
    return { chyba: 'ISBN má 10 nebo 13 číslic.' };
  }
  g.Isbn = { naIsbn13: naIsbn13 };
})(globalThis);
