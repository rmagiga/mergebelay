// macOS のアプリの形を作る部品。実際に開けることは、macOS で組み立てたときに確かめる
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-expect-error 配布の道具には型がない
import * as bundle from '../tools/bundle.mjs';

test('アイコンの画像を、大きさに合う名前で icns に入れる', () => {
  const png = readFileSync('src-tauri/icons/icon.png'), b = bundle.icns(png);
  assert.equal(b.toString('latin1', 0, 4), 'icns'); assert.equal(b.readUInt32BE(4), b.length);
  assert.equal(b.toString('latin1', 8, 12), 'ic08'); assert.equal(b.readUInt32BE(12), png.length + 8);
  assert.ok(b.subarray(16).equals(png));
  const small: any = Buffer.from(png); small.writeUInt32BE(48, 16); assert.throws(() => bundle.icns(small));
});
test('アプリの情報は、版と識別子を設定から取る', () => {
  const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8')), text: string = bundle.infoPlist(conf);
  for (const [k, v] of [['CFBundleIdentifier', conf.identifier], ['CFBundleShortVersionString', conf.version], ['CFBundleExecutable', 'mergebelay'], ['LSMinimumSystemVersion', '14.0']]) assert.ok(text.includes(`<key>${k}</key><string>${v}</string>`), k);
});
