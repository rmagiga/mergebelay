/** a の [a0,a1) が b の [b0,b1) に置き換わったことを表す */
export interface Change { a0: number; a1: number; b0: number; b1: number }

/** 最短の差分をあきらめるまでの編集数。計算の量はこの2乗に比例する */
const CAP = 1000;

/**
 * 行単位の差分。違いが CAP 以内なら Myers の O(ND) 法による最短の差分になる。
 * それより多いときは、両方に1回だけ現れる行を目印に区切って計算する。
 */
export function diffLines(a: readonly string[], b: readonly string[]): Change[] {
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let ea = a.length, eb = b.length;
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb--; }
  const n = ea - s, m = eb - s;
  if (n === 0 && m === 0) return [];
  if (n === 0 || m === 0) return settle(a, b, [{ a0: s, a1: ea, b0: s, b1: eb }]);

  // 比較を速くするため、行を番号に置き換える
  const ids = new Map<string, number>();
  const id = (x: string) => { let v = ids.get(x); if (v === undefined) ids.set(x, v = ids.size); return v; };
  const A = new Int32Array(n), B = new Int32Array(m);
  for (let i = 0; i < n; i++) A[i] = id(a[s + i]!);
  for (let i = 0; i < m; i++) B[i] = id(b[s + i]!);

  const out: Change[] = [];
  const add = (a0: number, a1: number, b0: number, b1: number) => {
    if (a0 === a1 && b0 === b1) return;
    const last = out[out.length - 1];
    // 一致行をはさまない編集は1つにまとめる
    if (last && last.a1 === s + a0 && last.b1 === s + b0) { last.a1 = s + a1; last.b1 = s + b1; }
    else out.push({ a0: s + a0, a1: s + a1, b0: s + b0, b1: s + b1 });
  };
  const cntA = new Int32Array(ids.size), cntB = new Int32Array(ids.size), posB = new Int32Array(ids.size);
  // 前から順に処理するため、後ろの区間から積む
  const stack: [number, number, number, number][] = [[0, n, 0, m]];
  while (stack.length) {
    let [a0, a1, b0, b1] = stack.pop()!;
    while (a0 < a1 && b0 < b1 && A[a0] === B[b0]) { a0++; b0++; }
    while (a0 < a1 && b0 < b1 && A[a1 - 1] === B[b1 - 1]) { a1--; b1--; }
    if (a0 === a1 || b0 === b1) { add(a0, a1, b0, b1); continue; }
    const r = myers(A, B, a0, a1, b0, b1);
    if (!r.done) {
      const marks = anchors(A, B, a0, a1, b0, b1, cntA, cntB, posB);
      if (marks.length) {
        let ea2 = a1, eb2 = b1;
        for (let i = marks.length - 1; i >= 0; i--) { const [x, y] = marks[i]!; stack.push([x + 1, ea2, y + 1, eb2]); ea2 = x; eb2 = y; }
        stack.push([a0, ea2, b0, eb2]);
        continue;
      }
      // 目印もなければ、進めた所までを採用して続ける
      stack.push([r.x, a1, r.y, b1]);
    }
    for (let i = r.edits.length - 4; i >= 0; i -= 4) add(r.edits[i]!, r.edits[i + 1]!, r.edits[i + 2]!, r.edits[i + 3]!);
  }
  return settle(a, b, out);
}

/**
 * 追加や削除の位置が1通りに決まらないとき(同じ行が続くときなど)は、いちばん後ろに寄せる。
 * 左右の差分で位置がずれると、同じ追加を二重に取り込んだり、競合を見落としたりするため。
 */
function settle(a: readonly string[], b: readonly string[], cs: Change[]): Change[] {
  const out: Change[] = [];
  for (let i = cs.length - 1; i >= 0; i--) {
    let c = cs[i]!;
    for (;;) {
      const next = out[out.length - 1];
      if (next && c.a1 === next.a0 && c.b1 === next.b0) { out.pop(); c = { a0: c.a0, a1: next.a1, b0: c.b0, b1: next.b1 }; continue; }
      const insert = c.a0 === c.a1, first = insert ? b[c.b0] : a[c.a0];
      if ((!insert && c.b0 !== c.b1) || c.a1 >= a.length || a[c.a1] !== first) break;
      c = { a0: c.a0 + 1, a1: c.a1 + 1, b0: c.b0 + 1, b1: c.b1 + 1 };
    }
    out.push(c);
  }
  return out.reverse();
}

/** edits は後ろから順に [a0, a1, b0, b1] を並べたもの。打ち切ったときは x, y まで進んでいる */
function myers(A: Int32Array, B: Int32Array, a0: number, a1: number, b0: number, b1: number) {
  const n = a1 - a0, m = b1 - b0, cap = Math.min(n + m, CAP), off = cap + 1;
  const v = new Int32Array(2 * cap + 3), trace: Int32Array[] = [];
  let d = 0, done = false;
  search: for (; d <= cap; d++) {
    trace.push(v.slice(off - d - 1, off + d + 2));
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1]! < v[off + k + 1]!) ? v[off + k + 1]! : v[off + k - 1]! + 1;
      let y = x - k;
      while (x < n && y < m && A[a0 + x] === B[b0 + y]) { x++; y++; }
      v[off + k] = x;
      if (x >= n && y >= m) { done = true; break search; }
    }
  }
  let x = n, y = m;
  if (!done) {
    d = cap; let best = -1;
    for (let k = -cap; k <= cap; k += 2) { const p = v[off + k]!, q = p - k; if (p <= n && q <= m && q >= 0 && p + q > best) { best = p + q; x = p; y = q; } }
  }
  const end = { x: a0 + x, y: b0 + y }, edits: number[] = [];
  for (; d > 0; d--) {
    const t = trace[d]!, k = x - y;
    const down = k === -d || (k !== d && t[k + d]! < t[k + d + 2]!);
    const pk = down ? k + 1 : k - 1, px = t[pk + d + 1]!, py = px - pk;
    edits.push(a0 + px, a0 + (down ? px : px + 1), b0 + py, b0 + (down ? py + 1 : py));
    x = px; y = py;
  }
  return { done, edits, ...end };
}

/** 両方の区間に1回だけ現れる行のうち、順番が入れ替わらない最も長い並び */
function anchors(A: Int32Array, B: Int32Array, a0: number, a1: number, b0: number, b1: number, cntA: Int32Array, cntB: Int32Array, posB: Int32Array): [number, number][] {
  for (let i = a0; i < a1; i++) cntA[A[i]!] = 0;
  for (let i = b0; i < b1; i++) { cntA[B[i]!] = 0; cntB[B[i]!] = 0; }
  for (let i = a0; i < a1; i++) { cntA[A[i]!]!++; }
  for (let i = b0; i < b1; i++) { cntB[B[i]!]!++; posB[B[i]!] = i; }
  const xs: number[] = [], ys: number[] = [], prev: number[] = [], tails: number[] = [];
  for (let i = a0; i < a1; i++) {
    const c = A[i]!, y = posB[c]!;
    if (cntA[c] !== 1 || cntB[c] !== 1 || y < b0 || y >= b1 || B[y] !== c) continue;
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (ys[tails[mid]!]! < y) lo = mid + 1; else hi = mid; }
    prev.push(lo ? tails[lo - 1]! : -1); tails[lo] = xs.length; xs.push(i); ys.push(y);
  }
  const out: [number, number][] = [];
  for (let i = tails[tails.length - 1] ?? -1; i >= 0; i = prev[i]!) out.push([xs[i]!, ys[i]!]);
  return out.reverse();
}
