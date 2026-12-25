import test from 'node:test';
import assert from 'node:assert/strict';
import { queries } from '../src/core/reason.ts';
import { merge3 } from '../src/core/merge.ts';

const m = merge3('a\nb\nc\n', 'a\nL\nc\n', 'a\nR1\nR2\nc\n');

test('merge: 左右それぞれ、相手にないコミットのうち、競合の行を変えたものを調べる', () => {
  assert.deepEqual(queries('merge', m, 0), {
    local: { tip: 'HEAD', not: 'MERGE_HEAD', from: 2, to: 2 },
    remote: { tip: 'MERGE_HEAD', not: 'HEAD', from: 2, to: 3 },
  });
});
test('rebase、cherry-pick、revert: 右は適用する1つのコミットだけを調べる', () => {
  for (const [op, rev] of [['rebase', 'REBASE_HEAD'], ['cherry-pick', 'CHERRY_PICK_HEAD'], ['revert', 'REVERT_HEAD']] as const) {
    const q = queries(op, m, 0)!;
    assert.deepEqual([q.local.tip, q.local.not, q.remote.tip, q.remote.not], ['HEAD', rev, rev, null]);
  }
});
test('右がコミットでない作業では、調べない', () => {
  for (const op of ['stash', 'am']) assert.equal(queries(op, m, 0), null);
});
test('消した側は、前後の行で調べる', () => {
  const d = merge3('a\nb\nc\n', 'a\nc\n', 'a\nR\nc\n');
  assert.deepEqual([queries('merge', d, 0)!.local.from, queries('merge', d, 0)!.local.to], [1, 2]);
  // 末尾を消したときも、ファイルの行数を超えない
  const e = merge3('a\nb\n', 'a\n', 'a\nR\n');
  assert.deepEqual([queries('merge', e, 0)!.local.from, queries('merge', e, 0)!.local.to], [1, 1]);
});
