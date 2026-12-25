import test from 'node:test';
import assert from 'node:assert/strict';
import { describe } from '../src/core/context.ts';

const A = 'a'.repeat(40), B = 'b'.repeat(40), C = 'c'.repeat(40), head = { HEAD: 'ref: refs/heads/main\n' };
const at = (files: Record<string, string>, names: Record<string, string[]> = {}) => { const c = describe({ files, names }); return c && [c.op, c.local.name, c.remote.name]; };

test('merge: 今のブランチと、取り込むブランチの名前を示す', () => {
  const m = { ...head, MERGE_HEAD: A + '\n' };
  assert.deepEqual(at({ ...m, MERGE_MSG: "Merge branch 'topic'\n" }, { [A]: ['refs/heads/topic'] }), ['merge', 'main', 'topic']);
  assert.deepEqual(at({ ...m, MERGE_MSG: "Merge remote-tracking branch 'origin/x' into main\n" }, { [A]: ['refs/heads/y', 'refs/remotes/origin/x'] }), ['merge', 'main', 'origin/x']);
  assert.deepEqual(at({ ...m, MERGE_MSG: "Merge branch 'x' of example.com:a/b\n" }, { [A]: [] }), ['merge', 'main', 'x(example.com:a/b)']);
});
test('merge: 書かれた名前が確かめられなければ、番号か、1つに決まる名前にする', () => {
  const m = { ...head, MERGE_HEAD: A + '\n' };
  assert.deepEqual(at({ ...m, MERGE_MSG: "Merge branch 'うそ'\n" }, { [A]: ['refs/heads/topic'] }), ['merge', 'main', 'topic']);
  assert.deepEqual(at({ ...m, MERGE_MSG: '自由な文\n' }, { [A]: ['refs/heads/x', 'refs/heads/y'] }), ['merge', 'main', 'aaaaaaaa']);
  assert.deepEqual(at({ HEAD: B, MERGE_HEAD: A }, { [B]: ['refs/tags/v1'] }), ['merge', 'v1', 'aaaaaaaa']);
});
test('rebase: 左が移動先、右が自分のコミットになり、注意を出す', () => {
  const files = { HEAD: C, 'rebase-merge/head-name': 'refs/heads/topic\n', 'rebase-merge/onto': B + '\n', 'rebase-merge/message': '機能を足す\n\n詳細\n', REBASE_HEAD: A, CHERRY_PICK_HEAD: A }, c = describe({ files, names: { [B]: ['refs/heads/main', 'refs/heads/topic'] } })!;
  assert.deepEqual([c.op, c.local.name, c.remote.name, c.remote.role], ['rebase', 'main', 'topic', '積み直すコミット「機能を足す」']); assert.match(c.note, /右が自分/);
  assert.deepEqual(at({ HEAD: C, 'rebase-apply/rebasing': '', 'rebase-apply/head-name': 'refs/heads/topic', 'rebase-apply/onto': B }), ['rebase', 'bbbbbbbb', 'topic']);
  assert.deepEqual(at({ HEAD: C, 'rebase-merge/head-name': 'detached HEAD', 'rebase-merge/onto': B }), ['rebase', 'bbbbbbbb', '自分のコミット']);
});
test('cherry-pick、revert、am', () => {
  assert.deepEqual(at({ ...head, CHERRY_PICK_HEAD: A, MERGE_MSG: '直す\n' }), ['cherry-pick', 'main', 'aaaaaaaa']);
  assert.equal(describe({ files: { ...head, REVERT_HEAD: A, MERGE_MSG: 'Revert "直す"\n' }, names: {} })!.remote.role, '取り消した後の内容「直す」');
  assert.deepEqual(at({ ...head, 'rebase-apply/applying': '', 'rebase-apply/final-commit': '直す' }), ['am', 'main', 'パッチ']);
});
test('はっきりしないときは推測しない', () => {
  for (const x of [{}, head, { ...head, MERGE_HEAD: `${A}\n${B}\n` }, { ...head, MERGE_HEAD: A, CHERRY_PICK_HEAD: B }, { HEAD: C, 'rebase-merge/head-name': 'refs/heads/t', 'rebase-merge/onto': B, MERGE_HEAD: A }, { HEAD: C, 'rebase-merge/head-name': 'refs/heads/t', 'rebase-merge/onto': B, CHERRY_PICK_HEAD: A, REBASE_HEAD: B }] as Record<string, string>[]) assert.equal(at(x), null);
});
test('stash の適用: 作業の状態のファイルがなくても、競合の印の名前から分かる', () => {
  const markers = '<<<<<<< Updated upstream\n>>>>>>> Stashed changes\n', c = describe({ files: { ...head, markers }, names: {} })!;
  assert.deepEqual([c.op, c.local.name, c.remote.name, c.remote.role], ['stash', 'main', 'stash', '退避していた変更']);
  // ほかの作業の途中なら、どちらとも決められない
  assert.equal(at({ ...head, MERGE_HEAD: A, markers }), null);
  assert.equal(at({ HEAD: C, 'rebase-merge/head-name': 'refs/heads/t', 'rebase-merge/onto': B, markers }), null);
  assert.equal(at({ ...head, markers: '<<<<<<< HEAD\n>>>>>>> topic\n' }), null);
});
