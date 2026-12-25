// 開始画面で、選んだファイルと落とされたファイルをどう受け取るか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameOf, nextSlot, picked, take } from '../src/core/opening.ts';

test('落とした順に、空いている枠へ入れる。選んだファイルとも組み合わせる', () => {
  assert.deepEqual(take({}, 'compare', ['a', 'b'], null), { tab: 'compare', paths: { 'compare-local': 'a', 'compare-remote': 'b' } });
  assert.deepEqual(take({ 'compare-remote': 'b' }, 'compare', ['a'], null)?.paths, { 'compare-local': 'a', 'compare-remote': 'b' });
  assert.deepEqual(take({ 'merge-local': 'l' }, 'merge', ['r', 'o'], null)?.paths, { 'merge-local': 'l', 'merge-remote': 'r', 'merge-base': 'o' });
});
test('枠の上に落とした1つは、その枠に入れ替えて入る。保存先の上には入れない', () => {
  assert.deepEqual(take({}, 'compare', ['b'], 'compare-remote')?.paths, { 'compare-remote': 'b' });
  assert.deepEqual(take({ 'merge-local': 'x' }, 'merge', ['l'], 'merge-local')?.paths, { 'merge-local': 'l' });
  assert.deepEqual(take({}, 'merge', ['l'], 'merge-merged')?.paths, { 'merge-local': 'l' });
});
test('同じファイルをもう一度落としても、両方の枠には入れない', () => {
  assert.deepEqual(take({ 'compare-local': 'a' }, 'compare', ['a'], null)?.paths, { 'compare-local': 'a' });
});
test('枠より多ければ受け取らない。貼り付けの画面では、ファイルの比較に移る', () => {
  assert.equal(take({}, 'compare', ['a', 'b', 'c'], null), null); assert.equal(take({}, 'merge', ['a', 'b', 'c', 'd'], null), null);
  assert.deepEqual(take({}, 'paste', ['a'], null), { tab: 'compare', paths: { 'compare-local': 'a' } });
});
test('枠が埋まっていれば、始めの枠から入れ替える', () => {
  assert.deepEqual(take({ 'compare-local': 'a', 'compare-remote': 'b' }, 'compare', ['c'], null)?.paths, { 'compare-local': 'c', 'compare-remote': 'b' });
});
test('そろったときだけ開ける。マージでは共通の元を省ける', () => {
  assert.equal(picked({ 'compare-local': 'a' }, 'compare'), null);
  assert.deepEqual(picked({ 'compare-local': 'a', 'compare-remote': 'b', 'merge-base': 'x' }, 'compare'), { local: 'a', remote: 'b' });
  const two = { 'merge-local': 'l', 'merge-remote': 'r' }; assert.equal(picked(two, 'merge'), null);
  assert.deepEqual(picked({ ...two, 'merge-merged': 'm' }, 'merge'), { local: 'l', remote: 'r', merged: 'm' });
  assert.deepEqual(picked({ ...two, 'merge-merged': 'm', 'merge-base': 'o' }, 'merge'), { local: 'l', remote: 'r', merged: 'm', base: 'o' });
  assert.equal(picked(two, 'paste'), null);
});
test('次に選ぶ枠は、空いている最初の枠。すべて埋まっていれば始めの枠', () => {
  assert.equal(nextSlot({}, 'compare'), 'compare-local'); assert.equal(nextSlot({ 'compare-local': 'a' }, 'compare'), 'compare-remote');
  assert.equal(nextSlot({ 'compare-local': 'a', 'compare-remote': 'b' }, 'compare'), 'compare-local');
  assert.equal(nextSlot({ 'merge-local': 'l', 'merge-remote': 'r', 'merge-base': 'o' }, 'merge'), 'merge-merged'); assert.equal(nextSlot({}, 'paste'), 'compare-local');
});
test('枠には、名前とフォルダを分けて出す', () => {
  assert.deepEqual(nameOf('C:\\work\\古い\\a.ts'), { name: 'a.ts', folder: 'C:\\work\\古い' });
  assert.deepEqual(nameOf('/home/x/a.ts'), { name: 'a.ts', folder: '/home/x' }); assert.deepEqual(nameOf('a.ts'), { name: 'a.ts', folder: '' });
});
