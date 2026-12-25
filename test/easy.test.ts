// 理由を言葉で示せる、簡単な競合を見分ける
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ease } from '../src/core/easy.ts';
import { merge3 } from '../src/core/merge.ts';

const kind = (b: string, l: string, r: string) => ease(merge3(b, l, r), 0);

test('空白だけの違いがある競合は、簡単とする', () => {
  assert.equal(kind('a\nx = 1\nz\n', 'a\n  x = 1\nz\n', 'a\nx = 2\nz\n'), 'space');
  assert.equal(kind('a\nx = 1\nz\n', 'a\n  x = 2\nz\n', 'a\n    x = 2\nz\n'), 'space');
});
test('左右が同じ場所に行を足しただけの競合は、簡単とする', () => {
  assert.equal(kind('a\nz\n', 'a\nleft\nz\n', 'a\nright\nz\n'), 'added');
});
test('書き換えや削除がぶつかる競合、競合でない所、元のないファイルは、簡単としない', () => {
  assert.equal(kind('a\nx = 1\nz\n', 'a\nx = 2\nz\n', 'a\nx = 3\nz\n'), null);
  assert.equal(kind('a\nx = 1\nz\n', 'a\nz\n', 'a\nx = 3\nz\n'), null);
  assert.equal(kind('a\nz\n', 'a\nleft\nz\n', 'a\nz\n'), null);
  assert.equal(kind('', 'left\n', 'right\n'), null);
});
