import test from 'node:test';
import assert from 'node:assert/strict';
import { changeOf, compare, takeLeft } from '../src/core/compare.ts';
import { readText } from '../src/core/text.ts';
import { RightEdit } from '../src/app/right-edit.ts';

const bytes = (s: string) => new TextEncoder().encode(s), str = (b: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(b);

test('違いを1つ、左の内容に戻した右の全文を作る。末尾の足し引きも戻せる', () => {
  const back = (l: string, r: string, id = 0) => takeLeft(compare(l, r).merge, id);
  assert.equal(back('a\nx = 1\nz\n', 'a\nx = 2\nz\n'), 'a\nx = 1\nz\n');
  assert.equal(back('a\n', 'a\nb\n'), 'a\n'); assert.equal(back('a\nb\n', 'a\n'), 'a\nb\n');
  assert.equal(back('1\na\n2\n', '9\na\n8\n', 1), '9\na\n2\n');
});
test('全文の入れ替えは、変わった所だけの置き換えにする', () => {
  for (const [a, b] of [['abc', 'aXc'], ['aaa', 'aa'], ['', 'x'], ['x', ''], ['same', 'same']] as const) {
    const c = changeOf(a, b); assert.equal(a.slice(0, c.from) + c.insert + a.slice(c.to), b);
  }
  assert.deepEqual(changeOf('abc', 'aXc'), { from: 1, to: 2, insert: 'X' });
});

function open(text: string) {
  const written: [string, boolean][] = []; let answer: 'saved' | 'changed' = 'saved';
  const e = new RightEdit(readText(bytes(text)), async (b, overwrite) => { written.push([str(b), overwrite]); return answer; });
  return { e, written, changedOutside: (x: boolean) => { answer = x ? 'changed' : 'saved'; } };
}
test('保存では、BOM と改行コードと末尾の改行の有無を保つ。保存すると未保存でなくなる', async () => {
  const { e, written } = open('\ufeffa\r\nb');
  assert.equal(e.dirty('a\nb\n'), false); assert.equal(e.dirty('a\nc\n'), true);
  assert.equal(await e.save('a\nc\n'), 'saved');
  assert.deepEqual(written, [['\ufeffa\r\nc', false]]); assert.equal(e.dirty('a\nc\n'), false);
});
test('外で変わっていたら書かず、もう一度の保存で上書きする', async () => {
  const { e, written, changedOutside } = open('a\n'); changedOutside(true);
  assert.equal(await e.save('b\n'), 'changed'); assert.equal(e.dirty('b\n'), true);
  changedOutside(false); assert.equal(await e.save('b\n'), 'saved');
  assert.deepEqual(written.map(w => w[1]), [false, true]);
});
test('未保存のまま離れる操作は、同じ操作を続けて2回したときだけ通す', () => {
  const { e } = open('a\n');
  assert.equal(e.mayLeave('a\n', 'close'), true);
  assert.equal(e.mayLeave('b\n', 'close'), false); assert.equal(e.mayLeave('b\n', 'other'), false); assert.equal(e.mayLeave('b\n', 'other'), true);
  assert.equal(e.mayLeave('b\n', 'close'), false); e.edited(); assert.equal(e.mayLeave('c\n', 'close'), false); assert.equal(e.mayLeave('c\n', 'close'), true);
});
