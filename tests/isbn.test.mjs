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
