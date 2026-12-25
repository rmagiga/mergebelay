// VS Code の拡張側。実際の git リポジトリで、競合の読み込みから git add までを確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openConflict, sweep } from '../src/hosts/vscode-ext/service.ts';

const str = (b: Uint8Array) => new TextDecoder().decode(b), KEY = 'a'.repeat(64), OTHER = 'b'.repeat(64);

test('競合を読み、途中保存と保存をして、解決済みにする', async () => {
  const top = mkdtempSync(join(tmpdir(), 'merge-vs-')), dir = join(top, 'sub'), file = join(dir, '二つ目 [a].txt'), drafts = join(top, '.git/drafts-test');
  const git = (...a: string[]) => execFileSync('git', a, { cwd: top, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const commit = (text: string, message: string) => { writeFileSync(file, text); git('add', '.'); git('commit', '-qm', message); };
  try {
    git('init', '-q', '-b', 'main'); for (const [k, v] of [['user.name', 'test'], ['user.email', 'test@example.invalid'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']]) git('config', k!, v!);
    mkdirSync(dir); commit('元\n', '最初'); git('switch', '-qc', 'topic'); commit('右\n', '機能を足す'); git('switch', '-q', 'main'); commit('左\n', '本体を直す');
    await assert.rejects(openConflict(file, { drafts }), /競合/);
    assert.throws(() => git('merge', 'topic'));

    const s = await openConflict(file, { drafts });
    const got = await s.open(); assert.deepEqual([str(got.base), str(got.local), str(got.remote), got.name], ['元\n', '左\n', '右\n', '二つ目 [a].txt']);
    assert.deepEqual(readdirSync(top).filter(f => f.startsWith('.merge_file')), []);
    const state = await s.gitState(); assert.equal(state.files.HEAD!.trim(), 'ref: refs/heads/main'); assert.deepEqual(state.names[state.files.MERGE_HEAD!.trim()], ['refs/heads/topic']);
    assert.deepEqual((await s.commits({ tip: 'MERGE_HEAD', not: 'HEAD', from: 1, to: 1 }))!.commits.map(c => [c.subject, c.author]), [['機能を足す', 'test']]);
    assert.equal(await s.commits({ tip: '--all' as never, not: null, from: 1, to: 1 }), null);

    assert.deepEqual(await s.findDraft(KEY), { text: null, older: null });
    await s.writeDraft(KEY, '一'); await s.writeDraft(KEY, '二'); assert.equal((await s.findDraft(KEY)).text, '二');
    assert.ok((await s.findDraft(OTHER)).older! > 0);
    await assert.rejects(s.writeDraft('../x', ''));
    await s.clearDrafts(KEY); assert.equal((await s.findDraft(KEY)).text, '二'); await s.clearDrafts(null); assert.equal((await s.findDraft(KEY)).text, null);
    await s.writeDraft(KEY, '古い'); sweep(drafts, Date.now() + 13 * 86400000); assert.equal(readdirSync(drafts).length, 1); sweep(drafts, Date.now() + 15 * 86400000); assert.equal(readdirSync(drafts).length, 0);

    writeFileSync(file, 'ほかで変えた\n'); const bytes = new TextEncoder().encode('解いた\n');
    assert.equal(await s.save(bytes, false), 'changed'); assert.equal(await s.save(bytes, true), 'saved'); assert.equal(await s.save(bytes, false), 'saved');
    assert.equal(readFileSync(file, 'utf8'), '解いた\n'); assert.notEqual(git('ls-files', '-u'), '');
    await s.finish('cancelled'); assert.notEqual(git('ls-files', '-u'), '');
    await s.finish('resolved'); assert.equal(git('ls-files', '-u'), '');
  } finally { rmSync(top, { recursive: true, force: true }); }
});
