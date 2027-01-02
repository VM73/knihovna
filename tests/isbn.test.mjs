import { test } from 'node:test';
import assert from 'node:assert/strict';
import '../isbn.js';
const { naIsbn13 } = globalThis.Isbn;

test('ISBN-10 na ISBN-13 podle zadání', () => {
  assert.equal(naIsbn13('8075551036').isbn, '9788075551030');
  assert.equal(naIsbn13('8073590050').isbn, '9788073590055');
});
test('ISBN-10 s X, pomlčky a mezery', () => {
  assert.equal(naIsbn13('0-8044-2957-X').isbn, '9780804429573');
  assert.equal(naIsbn13(' 978-80-7555-103-0 ').isbn, '9788075551030');
});
test('chybná kontrolní číslice se odmítne', () => {
  assert.match(naIsbn13('8075551037').chyba, /nesedí/);
  assert.match(naIsbn13('9788075551031').chyba, /nesedí/);
});
test('kód, který není kniha, a nesmysly', () => {
  assert.match(naIsbn13('8594001020003').chyba, /978 nebo 979/);
  for (const v of ['', null, undefined, '123', 'abc']) assert.match(naIsbn13(v).chyba, /10 nebo 13/);
});

test('předpona ISBN a různé pomlčky se odstraní, 10 a 13 z předpony se nepočítá', () => {
  const A = '9788075551030', B = '9788075551030';
  for (const [v, chci] of [['ISBN-80-75551-03-6', A], ['ISBN 80-75551-03-6', A], ['isbn: 80 75551 03 6', A], ['ISBN80755510 36', A], ['ISBN-10: 80-75551-03-6', A], ['ISBN10 8075551036', A], ['ISBN 10 80-75551-03-6', A],
    ['ISBN-13: 978-80-75551-03-0', A], ['ISBN-13 9788075551030', A], ['ISBN 978-80-75551-03-0', A], ['80‐75551‑03‒6', A], ['80–75551—03−6', A], ['\u200e80\u00ad75551036\u200b', A], ['ISBN 80-7555-103-6', B]]) assert.equal(Isbn.naIsbn13(v).isbn, chci, v);
  // skutečná čísla začínající 10 nebo 13 zůstanou celá
  assert.equal(Isbn.naIsbn13('ISBN 1-00-000000-' + [...'0123456789X'].find((x) => Isbn.naIsbn13('100000000' + x).isbn)).isbn, Isbn.naIsbn13('100000000' + [...'0123456789X'].find((x) => Isbn.naIsbn13('100000000' + x).isbn)).isbn);
  for (const v of ['ISBN', 'ISBN-13', 'ISBN-13: 80-75551-03', 'ISBN 80-75551-03-4', 'ISSN 80-75551-03-6', 'ISBN 80-75551-03-6 ISBN']) assert.ok(Isbn.naIsbn13(v).chyba, v);
});
test('USB čtečka na české klávesnici: znaky z horní řady jsou číslice, jiný text ne', () => {
  assert.equal(naIsbn13('íýááééééééé+ř').isbn, '9788000000015');
  assert.equal(naIsbn13('ÍÝÁÁÉÉÉÉÉÉÉ+Ř').isbn, '9788000000015');
  assert.match(naIsbn13('říše').chyba, /10 nebo 13/);
});
