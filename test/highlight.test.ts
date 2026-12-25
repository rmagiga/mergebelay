import { test } from 'node:test';
import assert from 'node:assert/strict';
import { headOf, languageOf, next, type Rules } from '../src/core/highlight.ts';

/** 色を付けた切れ端だけを、行ごとの状態を引き継いで集める */
function paint(file: string, text: string) {
  const rules = languageOf(file, headOf(text.split('\n'))) as Rules, out: string[] = [];
  let state = rules.start ?? '';
  for (const line of text.split('\n')) for (let at = 0; at < line.length;) {
    const r = next(line, at, state, rules);
    assert.ok(r.to > at, `進まない: ${line} の ${at}`);
    if (r.kind) out.push(`${r.kind}:${line.slice(at, r.to)}`);
    at = r.to; state = r.state;
  }
  return out;
}

test('言語は拡張子で決め、知らない拡張子には色を付けない', () => {
  for (const f of ['a.ts', 'a.mts', 'package.json']) assert.equal(languageOf(f), 'script', f);
  for (const f of ['src\\b.TSX', 'a.jsx', 'c.mjs', 'a.js']) assert.equal(languageOf(f), 'jsx', f);
  for (const f of ['a.txt', 'dockerfile.txt', 'notmakefile', '']) assert.equal(languageOf(f), null, f);
  assert.equal(typeof languageOf('x/y.py'), 'object');
});

test('コメント・文字列・数値・予約語を分ける', () => {
  assert.deepEqual(paint('a.py', 'def f(x):  # 足す\n    return "a # b" + str(0x1F + x1 + 2.5e-3)'), ['keyword:def', 'comment:# 足す', 'keyword:return', 'string:"a # b"', 'number:0x1F', 'number:2.5e-3']);
  assert.deepEqual(paint('a.c', 'int x = 10UL; // 数\nputs("a\\"//b");'), ['keyword:int', 'number:10UL', 'comment:// 数', 'string:"a\\"//b"']);
});
test('行をまたぐコメントと文字列は、閉じるまで続く', () => {
  assert.deepEqual(paint('a.java', 'a /* b\nif */ if'), ['comment:/* b', 'comment:if */', 'keyword:if']);
  assert.deepEqual(paint('a.py', 'x = """\n# y\n""" # z'), ['string:"""', 'string:# y', 'string:"""', 'comment:# z']);
  assert.deepEqual(paint('a.go', '`a\nb` nil'), ['string:`a', 'string:b`', 'keyword:nil']);
});
test('閉じていない引用符や、文字の中の # では、色を付けない', () => {
  assert.deepEqual(paint('a.yml', "note: don't # c\nurl: a#b"), ['comment:# c']);
  assert.deepEqual(paint('a.sh', 'echo $# ${#x} # n'), ['comment:# n']);
  assert.deepEqual(paint('a.rs', "fn f<'a>(x: &'a str) -> char { '\\n' }"), ['keyword:fn', 'keyword:str', 'keyword:char', "string:'\\n'"]);
});
test('予約語の大文字小文字を区別しない言語がある', () => {
  assert.deepEqual(paint('a.ps1', '<# 説明 #>\nForEach ($x in $y) { }'), ['comment:<# 説明 #>', 'keyword:ForEach', 'keyword:in']);
  assert.deepEqual(paint('a.css', 'a { width: 10px; /* 幅 */ }'), ['number:10px', 'comment:/* 幅 */']);
});
test('名前の決まったファイルと、1行目の #! でも言語を見分ける', () => {
  const name = (file: string, first?: string) => (languageOf(file, first) as Rules | null)?.name;
  for (const [f, want] of [['Dockerfile', 'docker'], ['x\\Dockerfile.dev', 'docker'], ['api.dockerfile', 'docker'], ['src/Makefile', 'make'], ['a.mk', 'make'], ['Gemfile', 'rb'], ['Jenkinsfile', 'groovy'], ['.bashrc', 'sh'], ['.editorconfig', 'ini']] as const) assert.equal(name(f), want, f);
  assert.equal(name('run', '#!/usr/bin/env python3'), 'py'); assert.equal(name('hooks/pre-commit', '#!/bin/sh -e'), 'sh');
  assert.equal(languageOf('cli', '#!/usr/bin/env node'), 'jsx');
  assert.equal(name('a.rb', '#!/bin/sh'), 'rb'); assert.equal(languageOf('a', '#!/opt/unknown'), null); assert.equal(languageOf('a', 'python'), null);
});

/** 今の言語で、紛らわしい書き方 */
const FIXED: [string, string, string[]][] = [
  ['a.scss', '// 幅 1px\na { b: url(http://x/y); }', ['comment:// 幅 1px']],
  ['a.less', 'a { b: 2px } // c', ['number:2px', 'comment:// c']],
  ['a.cs', 'p = @"C:\\"; // c', ['string:@"C:\\"', 'comment:// c']],
  ['a.cs', 'p = $@"a ""b""\nif"; if', ['string:$@"a ""b""', 'string:if"', 'keyword:if']],
  ['a.ps1', '$p = "C:\\"; if # c', ['string:"C:\\"', 'keyword:if', 'comment:# c']],
  ['a.ps1', '"a `"b" if', ['string:"a `"b"', 'keyword:if']],
  ['a.ps1', "$s = @'\nif \"\n'@; if", ["string:@'", 'string:if "', "string:'@", 'keyword:if']],
  ['a.sh', "x='a\\'; if", ["string:'a\\'", 'keyword:if']],
  ['a.toml', "p = 'C:\\' # c", ["string:'C:\\'", 'comment:# c']],
  ['a.yml', "p: 'C:\\' # c", ["string:'C:\\'", 'comment:# c']],
  ['a.go', '`C:\\` nil', ['string:`C:\\`', 'keyword:nil']],
  ['a.rs', '/* a /* b */ if\n*/ fn', ['comment:/* a /* b */ if', 'comment:*/', 'keyword:fn']],
  ['a.kt', '/* a /* b */ if */ fun', ['comment:/* a /* b */ if */', 'keyword:fun']],
  ['a.java', '/* a /* b */ if', ['comment:/* a /* b */', 'keyword:if']],
  ['a.rs', 'r#"a"b\n"if"# fn', ['string:r#"a"b', 'string:"if"#', 'keyword:fn']],
  ['a.cpp', 'R"x(a)"\nif)x" if', ['string:R"x(a)"', 'string:if)x"', 'keyword:if']],
  ['a.rb', '=begin\nif\n=end\nif', ['comment:=begin', 'comment:if', 'comment:=end', 'keyword:if']],
  ['a.sh', "cat <<'EOF' | if # c\ndon't if\n\nEOF x\nEOF\nfi", ["string:<<'EOF'", 'keyword:if', 'comment:# c', "string:don't if", 'string:EOF x', 'string:EOF', 'keyword:fi']],
  ['a.sh', 'x=$((1 << N))\nif <<<W\nfi', ['number:1', 'keyword:if', 'keyword:fi']],
];
/** 足した言語。引用符・コメントと、間違えやすい記号を含める */
const ADDED: [string, string, string[]][] = [
  ['a.sql', "SELECT 'C:\\', 'it''s' -- c\nfrom t /* d\ne */ where n = 1", ['keyword:SELECT', "string:'C:\\'", "string:'it''s'", 'comment:-- c', 'keyword:from', 'comment:/* d', 'comment:e */', 'keyword:where', 'number:1']],
  ['a.lua', 'local s = [[a\nif]] --[[ c\nd ]] return --[==[ ]] ]==] nil -- e', ['keyword:local', 'string:[[a', 'string:if]]', 'comment:--[[ c', 'comment:d ]]', 'keyword:return', 'comment:--[==[ ]] ]==]', 'keyword:nil', 'comment:-- e']],
  ['Dockerfile', '# c\nFROM node AS b\nRUN npm run build && echo "a#b"', ['comment:# c', 'keyword:FROM', 'keyword:AS', 'keyword:RUN', 'string:"a#b"']],
  ['Makefile', 'include a.mk # c\ninclude/x.h: src/include/y.h\nifeq (a,b)', ['keyword:include', 'comment:# c', 'keyword:ifeq']],
  ['a.vb', 'Dim p = "C:\\" \' don"t\nREM if\nIf x Then', ['keyword:Dim', 'string:"C:\\"', "comment:' don\"t", 'comment:REM if', 'keyword:If', 'keyword:Then']],
  ['a.bat', "@rem don't\n:: if\nset \"A=C:\\\" & REM x\nif remove", ["comment:rem don't", 'comment::: if', 'keyword:set', 'string:"A=C:\\"', 'comment:REM x', 'keyword:if']],
  ['a.dart', "final s = '''a\nif'''; return r'C:\\'; // c", ['keyword:final', "string:'''a", "string:if'''", 'keyword:return', "string:r'C:\\'", 'comment:// c']],
  ['a.scala', "val s = \"\"\"a\\\"\"\" /* a /* b */ c */ def 'x'", ['keyword:val', 'string:"""a\\"""', 'comment:/* a /* b */ c */', 'keyword:def', "string:'x'"]],
  ['build.gradle', "def s = '''a\nif''' // c", ['keyword:def', "string:'''a", "string:if'''", 'comment:// c']],
  ['a.tf', 'resource "a" "b" { # c\n  x = <<-EOT\n  if "\n  EOT\n  y = 3 // d', ['keyword:resource', 'string:"a"', 'string:"b"', 'comment:# c', 'string:<<-EOT', 'string:  if "', 'string:  EOT', 'number:3', 'comment:// d']],
  ['a.proto', 'message A { string b = 1; } // c', ['keyword:message', 'keyword:string', 'number:1', 'comment:// c']],
  ['a.graphql', '"""it\'s\ntype"""\ntype A { b: Int } # c', ['string:"""it\'s', 'string:type"""', 'keyword:type', 'comment:# c']],
  ['a.R', 'f <- function(x) is.function(x) # c', ['keyword:function', 'comment:# c']],
  ['a.ini', "; c\n  # d\ncolor = #fff ; e\nn = don't, it's \"v\"", ['comment:; c', 'comment:# d', 'string:"v"']],
  ['a.cbl', "000100* 注 IF\n       MOVE 'A' TO END-OF-FILE *> c\n       END-IF.", ['comment:000100* 注 IF', 'keyword:MOVE', "string:'A'", 'keyword:TO', 'comment:*> c', 'keyword:END-IF']],
];
for (const [title, cases] of [['今の言語の紛らわしい書き方で、色を間違えない', FIXED], ['足した言語で、色を間違えない', ADDED]] as const) test(title, () => {
  for (const [file, text, want] of cases) assert.deepEqual(paint(file, text), want, file + ': ' + text);
});

test('HTML と XML を、拡張子か1行目で見分ける', () => {
  const name = (file: string, first?: string) => (languageOf(file, first) as Rules | null)?.name;
  for (const f of ['a.html', 'A.HTM']) assert.equal(name(f), 'html', f);
  for (const f of ['a.xml', 'a.svg', 'a.csproj', 'a.xaml', 'a.xhtml', 'a.resx']) assert.equal(name(f), 'xml', f);
  assert.equal(name('a.unknown', '<?xml version="1.0"?>'), 'xml'); assert.equal(name('data', '\ufeff<?xml version="1.0"?>'), 'xml');
  // ほかの形式にも使われる拡張子は、中身がタグで始まるときだけ
  assert.equal(name('web.config', '<configuration>'), 'xml'); assert.equal(languageOf('app.config', 'key = 1'), null); assert.equal(languageOf('a.txt', '<b>'), null);
});
/** タグの名前は type、属性の名前は name */
const TAGS: [string, string, string[]][] = [
  ['a.html', '<p class="a" hidden>don\'t stop, it\'s 3 if</p>', ['type:p', 'name:class', 'string:"a"', 'name:hidden', 'type:p']],
  ['a.html', '<!-- <b>\n"x --><br/>', ['comment:<!-- <b>', 'comment:"x -->', 'type:br']],
  ['a.html', '<a\n  href=/x/y data-n=\'1\n2\'\n>&amp; a & b', ['type:a', 'name:href', 'string:/x/y', 'name:data-n', "string:'1", "string:2'", 'number:&amp;']],
  ['a.html', '1 < 2 && a <3 <b>', ['type:b']],
  ['a.html', '<script type="module">\nif (a<b) x = "</p>";\n</script><i>', ['type:script', 'name:type', 'string:"module"', 'keyword:if', 'string:"</p>"', 'type:script', 'type:i']],
  ['a.html', '<STYLE\n>a > b { c: "d" }</STYLE><i>', ['type:STYLE', 'string:"d"', 'type:STYLE', 'type:i']],
  ['a.html', '<!DOCTYPE html>\n<input [value]="a" @x="b > c" (y)="d">z', ['type:!DOCTYPE', 'name:html', 'type:input', 'name:[value]', 'string:"a"', 'name:@x', 'string:"b > c"', 'name:(y)', 'string:"d"']],
  ['a.html', '<p <b id="a">', ['type:p', 'type:b', 'name:id', 'string:"a"']],
  ['a.xml', '<?xml version="1.0"?>\n<x:a.b y:c = "1"/>', ['type:xml', 'name:version', 'string:"1.0"', 'type:x:a.b', 'name:y:c', 'string:"1"']],
  ['a.xml', '<a><![CDATA[ <b c="d">\n&lt; ]]></a>', ['type:a', 'type:a']],
  ['a.xml', '<?run <a b="c">\n?><script><b/></script>', ['type:script', 'type:b', 'type:script']],
  ['a.xml', '<!DOCTYPE a [\n<!ENTITY b "c">\n]>\n<a>&b;</a>', ['type:!DOCTYPE', 'name:a', 'type:!ENTITY', 'name:b', 'string:"c"', 'type:a', 'number:&b;', 'type:a']],
];
test('タグの中と外を分け、本文の引用符や予約語には色を付けない', () => {
  for (const [file, text, want] of TAGS) assert.deepEqual(paint(file, text), want, file + ': ' + text);
});

/** 途中で別の言語へ切り替わるもの */
const MIXED: [string, string, string[]][] = [
  ['a.html', '<script>a = "x</script><b>if</b>', ['type:script', 'type:script', 'type:b', 'type:b']],
  ['a.html', '<script>/* a\n</script>if<style>/* c\n*/ 1px</style>', ['type:script', 'comment:/* a', 'type:script', 'type:style', 'comment:/* c', 'comment:*/', 'number:1px', 'type:style']],
  ['a.html', '<script>r = /[/*"]/g; a / b / 2; t = `x\nif`; return</script>', ['type:script', 'string:/[/*"]/g', 'number:2', 'string:`x', 'string:if`', 'keyword:return', 'type:script']],
  ['a.html', '<script type="text/x-template"><b>if</b></script>', ['type:script', 'name:type', 'string:"text/x-template"', 'type:script']],
  ['a.html', '<script>a = `x${b.map(e => { return `\\`${e}`; })\n+ "}`"} y`; if', ['type:script', 'string:`x${', 'keyword:return', 'string:`\\`${', 'string:}`', 'string:"}`"', 'string:} y`', 'keyword:if']],
  ['a.html', '<script>`${a.replace(/\'/g, "")}`; if', ['type:script', 'string:`${', "string:/'/g", 'string:""', 'string:}`', 'keyword:if']],
  ['a.html', '<textarea><b>if</textarea>', ['type:textarea', 'type:textarea']],
  ['a.php', '<p class="<?= $if ?> a">don\'t</p><?php if ($class) { // it\'s ?><b>', ['type:p', 'name:class', 'string:"', 'keyword:<?=', 'keyword:?>', 'string: a"', 'type:p', 'keyword:<?php', 'keyword:if', "comment:// it's ", 'keyword:?>', 'type:b']],
  ['a.php', "<?php\n#[A]\n$s = 'a ?>\nif'; # c\n$x = <<<EOT\nit's\n  EOT;\nECHO $a->list;", ['keyword:<?php', "string:'a ?>", "string:if'", 'comment:# c', 'string:<<<EOT', "string:it's", 'string:  EOT;', 'keyword:ECHO']],
  ['a.vue', '<template>\n<p :a="b > c">{{ typeof x + \'y\' }} if</p>\n</template>\n<script setup lang="ts">\nconst a = 1;\n</script>\n<style lang="scss">\n// c\n</style>', ['type:template', 'type:p', 'name::a', 'string:"', 'string:"', 'keyword:typeof', "string:'y'", 'type:p', 'type:template', 'type:script', 'name:setup', 'name:lang', 'string:"ts"', 'keyword:const', 'number:1', 'type:script', 'type:style', 'name:lang', 'string:"scss"', 'comment:// c', 'type:style']],
  ['a.vue', '<template lang="pug">\np it\'s <b> \'x\'\n</template>', ['type:template', 'name:lang', 'string:"pug"', 'type:template']],
  ['a.svelte', '{#if a}<B on:click={() => { if (a) {} }} {...c} d="e"/>{:else}it\'s {new X} if{/if}', ['keyword:{#if', 'type:B', 'name:on:click', 'keyword:if', 'name:d', 'string:"e"', 'keyword:{:else', 'keyword:new', 'keyword:{/if']],
  ['a.md', "# it's\ndon't `if` it's [a](b_c) [ ] 3 <!-- d\ne --> f", ["keyword:# it's", 'string:`if`', 'type:[a]', 'name:(b_c)', 'comment:<!-- d', 'comment:e -->']],
  ['a.md', '```js title\nif (a) "b"\n```\nif "a"\n~~~\n# x\n```\n~~~\n# y', ['comment:```js title', 'keyword:if', 'string:"b"', 'comment:```', 'comment:~~~', 'comment:~~~', 'keyword:# y']],
  ['a.md', '- ```html\n  <p a="b">/* if\n  ```\n```python\ns = """a\n```\n``a`b``', ['comment:- ```html', 'type:p', 'name:a', 'string:"b"', 'comment:  ```', 'comment:```python', 'string:"""a', 'comment:```', 'string:``a`b``']],
  ['a.pm', "my $n = $#a; # c\n$s =~ s/#'//; my $if = 'y';\n=pod\nif\n=cut\nif (/\"/) {}\nprint <<\"EOT\";\ndon't\nEOT\n1;\n__END__\nif", ['keyword:my', 'comment:# c', "string:s/#'//", 'keyword:my', "string:'y'", 'comment:=pod', 'comment:if', 'comment:=cut', 'keyword:if', 'string:/"/', 'keyword:print', 'string:<<"EOT"', "string:don't", 'string:EOT', 'number:1', 'comment:__END__', 'comment:if']],
];
test('途中で別の言語へ切り替わっても、それぞれの規則で色を付ける', () => {
  for (const [file, text, want] of MIXED) assert.deepEqual(paint(file, text), want, file + ': ' + text);
});
test('Perl と Prolog で同じ拡張子は、1行目で見分ける', () => {
  assert.equal((languageOf('a.pl', 'use strict;') as Rules).name, 'perl'); assert.equal(languageOf('a.pl', ':- module(a, [b/1]).'), null); assert.equal(languageOf('a.pl', '% 注'), null);
  assert.equal((languageOf('a.t', '#!/usr/bin/perl -w') as Rules).name, 'perl'); assert.equal(languageOf('a.t', ''), null);
});

/** 広く足した言語。引用符・コメントと、間違えやすい記号を含める */
const MORE: [string, string, string[]][] = [
  ['a.asm', "mov eax, 1 ; don't\ndb \"a;b\"", ['keyword:mov', 'number:1', "comment:; don't", 'keyword:db', 'string:"a;b"']],
  ['a.S', '#include <a>\n# c\nmov x0, #16 // d\n.global x', ['comment:# c', 'keyword:mov', 'number:16', 'comment:// d', 'keyword:.global']],
  ['a.m', "function y = f(x)\ny = x' * a'; % it's\ns = 'it''s'; %{\nend", ['keyword:function', "comment:% it's", "string:'it''s'", 'comment:%{', 'keyword:end']],
  ['a.m', '#import "a.h"\n@interface A // c\nNSString *s = @"x"; if', ['string:"a.h"', 'keyword:@interface', 'comment:// c', 'string:"x"', 'keyword:if']],
  ['a.gd', 'func f(): # c\n\treturn """a\nif"""', ['keyword:func', 'comment:# c', 'keyword:return', 'string:"""a', 'string:if"""']],
  ['a.nix', "let a = ''\n  it's ''' if\n''; in \"b\nif\" # c", ['keyword:let', "string:''", "string:  it's ''' if", "string:''", 'keyword:in', 'string:"b', 'string:if"', 'comment:# c']],
  ['a.zig', "const a = 'x'; // c\n\\\\ it's if", ['keyword:const', "string:'x'", 'comment:// c', "string:\\\\ it's if"]],
  ['a.ex', 'defmodule A do # c\n@doc """\nif "\n"""\nend', ['keyword:defmodule', 'keyword:do', 'comment:# c', 'string:"""', 'string:if "', 'string:"""', 'keyword:end']],
  ['a.lisp', "(defun f-if (x) '(a #\\\" \"b\nif\")) ; c\n#| a #| b |# if |#", ['keyword:defun', 'string:#\\"', 'string:"b', 'string:if"', 'comment:; c', 'comment:#| a #| b |# if |#']],
  ['a.clj', "(defn f' [x] \\\" \"a\") ; c", ['keyword:defn', 'string:\\"', 'string:"a"', 'comment:; c']],
  ['a.hs', "f' x = 'a' --> {- b {- c -}\nif -} where -- d", ["string:'a'", 'comment:{- b {- c -}', 'comment:if -}', 'keyword:where', 'comment:-- d']],
  ['a.pas', "Begin { it's\nif } s := 'C:\\'; (* c *) // d\nEND", ['keyword:Begin', "comment:{ it's", 'comment:if }', "string:'C:\\'", 'comment:(* c *)', 'comment:// d', 'keyword:END']],
  ['a.f90', "PROGRAM a ! it's\nprint *, 'it''s'", ['keyword:PROGRAM', "comment:! it's", 'keyword:print', "string:'it''s'"]],
  ['a.f', "C it's\n      call x\n      end", ["comment:C it's", 'keyword:call', 'keyword:end']],
  ['a.erl', "f($\", 'a') -> \"b\" % it's\nend.", ['string:$"', "string:'a'", 'string:"b"', "comment:% it's", 'keyword:end']],
  ['a.jl', "function f(A) A' #= a #= b =# if =#\n\"\"\"x\nif\"\"\" # c", ['keyword:function', 'comment:#= a #= b =# if =#', 'string:"""x', 'string:if"""', 'comment:# c']],
  ['a.fs', "let f (x: 'a) = (*) x (* it's (* b *) if *) @\"C:\\\" // c", ['keyword:let', "comment:(* it's (* b *) if *)", 'string:@"C:\\"', 'comment:// c']],
  ['a.fs', '#version 330\nuniform vec2 a; /* c */', ['number:330', 'keyword:uniform', 'keyword:vec2', 'comment:/* c */']],
  ['a.ml', "let x' = 'a' (* it's *) in \"b\nif\" {|c\"|}", ['keyword:let', "string:'a'", "comment:(* it's *)", 'keyword:in', 'string:"b', 'string:if"', 'string:{|c"|}']],
  ['a.adb', "Procedure A is -- it's\nx : C := 'a'; y'Length", ['keyword:Procedure', 'keyword:is', "comment:-- it's", "string:'a'"]],
  ['a.sol', 'contract A { uint256 a = 1; } // c', ['keyword:contract', 'keyword:uint256', 'number:1', 'comment:// c']],
  ['a.hlsl', 'cbuffer A { float4 b; } // c', ['keyword:cbuffer', 'keyword:float4', 'comment:// c']],
  ['.env.local', "# it's\nA=\"b\" # c\nexport U=http://a#b", ["comment:# it's", 'string:"b"', 'comment:# c', 'keyword:export']],
  ['a.properties', "! c\n# d\na = it's # 'x'", ['comment:! c', 'comment:# d']],
  ['CMakeLists.txt', 'IF(A) # c\n#[[ a\nif ]] set(B "x\ny") [=[ ]] ]=]\nendif()', ['keyword:IF', 'comment:# c', 'comment:#[[ a', 'comment:if ]]', 'keyword:set', 'string:"x', 'string:y"', 'string:[=[ ]] ]=]', 'keyword:endif']],
  ['nginx.conf', 'server { # c\n  root /server/a#b;\n  return 301 "a";\n}', ['keyword:server', 'comment:# c', 'keyword:root', 'keyword:return', 'number:301', 'string:"a"']],
  ['x.conf', "# it's\na = \"b\"", ["comment:# it's", 'string:"b"']],
  ['a.tex', "\\section{it's} 5\\% a % c\n$x_1$ don't", ['keyword:\\section', 'keyword:\\%', 'comment:% c', 'string:$x_1$']],
  ['a.sass', '// 1px\na\n  b: 2px', ['comment:// 1px', 'number:2px']],
  ['a.v', "module a; // c\nx = 4'b1010; if", ['keyword:module', 'comment:// c', "number:4'b1010", 'keyword:if']],
  ['a.vhd', "ENTITY a IS -- it's\nx <= '1';", ['keyword:ENTITY', 'keyword:IS', "comment:-- it's", "string:'1'"]],
  ['a.nim', 'proc f = #[ a\nif ]# discard "b" # c', ['keyword:proc', 'comment:#[ a', 'comment:if ]#', 'keyword:discard', 'string:"b"', 'comment:# c']],
  ['a.coffee', "### a\nif ### x = 'b' unless c # d", ['comment:### a', 'comment:if ###', "string:'b'", 'keyword:unless', 'comment:# d']],
  ['a.tcl', "proc f {} { set a #fff ; # it's\nputs \"b\" }", ['keyword:proc', 'keyword:set', "comment:# it's", 'keyword:puts', 'string:"b"']],
  ['a.abap', "* it's IF\nWRITE 'a''b'. \" c\nENDIF.", ["comment:* it's IF", 'keyword:WRITE', "string:'a''b'", 'comment:" c', 'keyword:ENDIF']],
  ['go.mod', 'require x v1 // c', ['comment:// c']],
  ['a.sql', "select 'it\\'s', 'C:\\', 'a\nif' from", ['keyword:select', "string:'it\\'s'", "string:'C:\\'", "string:'a", "string:if'", 'keyword:from']],
  ['a.pm', "my $a = q{it's {if}}; my @b = qw(a\nif) ; $s =~ s{a'}{b\"}g; $x{q}; m!'/!; if", ['keyword:my', "string:q{it's {if}}", 'keyword:my', 'string:qw(a', 'string:if)', "string:s{a'}{b\"}g", "string:m!'/!", 'keyword:if']],
];
/** 雛形と、式の中の色 */
const TEMPLATES: [string, string, string[]][] = [
  ['a.vue', '<p :a="b ? \'c\' : 1" v-if="typeof d" e="if" @f="g">', ['type:p', 'name::a', 'string:"', "string:'c'", 'number:1', 'string:"', 'name:v-if', 'string:"', 'keyword:typeof', 'string:"', 'name:e', 'string:"if"', 'name:@f', 'string:"', 'string:"']],
  ['a.svelte', '<p a="x {b ? "y" : 1} z">', ['type:p', 'name:a', 'string:"x ', 'string:"y"', 'number:1', 'string: z"']],
  ['a.md', '---\ntitle: "a" # b\n---\n# c\n\n---\nx: "y"', ['comment:---', 'string:"a"', 'comment:# b', 'comment:---', 'keyword:# c']],
  ['a.mdx', '# a', ['keyword:# a']],
  ['a.astro', '---\nconst a = "b";\n---\n<p a={c ? "d" : 1}>it\'s {x.map(e => <b>{e}</b>)}</p>', ['comment:---', 'keyword:const', 'string:"b"', 'comment:---', 'type:p', 'name:a', 'string:"d"', 'number:1', 'type:p']],
  ['a.html.erb', "<p a=\"<%= b if c %>\">it's</p><%# d\ne %><% end -%>", ['type:p', 'name:a', 'string:"', 'keyword:<%=', 'keyword:if', 'keyword:%>', 'string:"', 'type:p', 'comment:<%# d', 'comment:e %>', 'keyword:<%', 'keyword:end', 'keyword:%>']],
  ['a.ejs', '<% if (a) { // b %><b>', ['keyword:<%', 'keyword:if', 'comment:// b ', 'keyword:%>', 'type:b']],
  ['a.jsp', '<%-- a\nif --%><%@ page import="a" %><% new B(); %>', ['comment:<%-- a', 'comment:if --%>', 'keyword:<%@', 'keyword:import', 'string:"a"', 'keyword:%>', 'keyword:<%', 'keyword:new', 'keyword:%>']],
  ['a.hbs', "{{!-- a }} --}}{{#if b}}it's <b>{{c \"d\"}}</b>{{/if}}", ['comment:{{!-- a }} --}}', 'keyword:{{', 'keyword:if', 'keyword:}}', 'type:b', 'keyword:{{', 'string:"d"', 'keyword:}}', 'type:b', 'keyword:{{', 'keyword:if', 'keyword:}}']],
  ['a.yml.j2', "{# it's #}{% for a in b %}it's {{ c|d('e') }}{% endfor %}", ["comment:{# it's #}", 'keyword:{%', 'keyword:for', 'keyword:in', 'keyword:%}', 'keyword:{{', "string:'e'", 'keyword:}}', 'keyword:{%', 'keyword:endfor', 'keyword:%}']],
  ['a.cshtml', "@* it's\nif *@\n@model A.B\n@if (x) {\n<p a=\"b\">it's a@b.c @Model.Name @(new C(\")\")) @@d</p>\n}\n@{\n  var a = \"}\"; // it's\n  <p>it's \"x\"</p>\n}<b>", ["comment:@* it's", 'comment:if *@', 'keyword:@model', 'keyword:@if', 'type:p', 'name:a', 'string:"b"', 'name:@Model.Name', 'keyword:new', 'string:")"', 'type:p', 'keyword:var', 'string:"}"', "comment:// it's", 'type:b']],
  ['a.razor', '<A @onclick="B" />\n@code\n{\n  int a = 1;\n}\n<b>', ['type:A', 'name:@onclick', 'string:"B"', 'keyword:int', 'number:1', 'type:b']],
];
for (const [title, cases] of [['広く足した言語で、色を間違えない', MORE], ['雛形と式の中で、色を間違えない', TEMPLATES]] as const) test(title, () => {
  for (const [file, text, want] of cases) assert.deepEqual(paint(file, text), want, file + ': ' + text);
});
test('同じ拡張子を別の言語が使うときは、先頭の内容で見分ける', () => {
  const name = (file: string, head: string) => (languageOf(file, head) as Rules | null)?.name ?? null;
  assert.equal(name('a.m', ''), null); assert.equal(name('a.cls', 'VERSION 1.0 CLASS'), 'vb'); assert.equal(name('a.cls', '% a\n\\ProvidesClass{a}'), 'tex'); assert.equal(name('a.cls', 'public class A {}'), null);
  // V 言語も module で始まる。Verilog は、名前の後に ( や ; などが続く
  for (const head of ['module main\n\nimport os\n\nfn main() {}', 'module main\n\n#include "a.h"', 'module a\n// module b;\nfn f() {}', 'fn main() {}']) assert.equal(name('a.v', head), null, head);
  for (const head of ['module a;', 'module a(input b);', 'module a // c\n/* d */\n(\n', 'module a #(parameter B = 1) (', 'module a import b::*; (', '// c\n`timescale 1ns / 1ps']) assert.equal(name('a.v', head), 'verilog', head);
  assert.equal(name('a.v', 'Theorem a : b.'), null); assert.equal(name('a.d', 'a.o: b.c'), null); assert.equal(name('a.d', 'module a;'), 'd'); assert.equal(name('a.ts', '<?xml version="1.0"?>\n<TS>'), 'xml');
  for (const f of ['a.jsonc', 'a.json5', 'b.ipynb']) assert.equal(languageOf(f), 'script', f);
});
