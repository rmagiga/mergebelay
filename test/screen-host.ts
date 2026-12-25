// 画面だけを動かすときの、メモリーの中だけのつなぎ。例は、請求書の計算を左右で変えた競合にする
import type { Host, MergeHost } from '../src/app/host.ts';

const lines = (s: string) => s.replace(/^\n/, '');
const base = lines(`
// 請求書の金額を計算する
import { Order, OrderLine } from './order';
//A
const LIMIT = 1_000_000;
const CURRENCY = "JPY";

export function subtotal(lines: OrderLine[]): number {
  return lines.reduce((sum, x) => sum + x.price * x.count, 0);
}

export function tax(order: Order): number {
  return Math.floor(subtotal(order.lines) * 0.08);
}

//B
export function discount(order: Order): number {
  const sum = subtotal(order.lines);
  if (sum > LIMIT) return Math.floor(sum * 0.05);
  return 0;
}

export function total(order: Order): number {
  return subtotal(order.lines) + tax(order) - discount(order);
}

export function print(order: Order): void {
  console.log(total(order));
}

export function isLarge(order: Order): boolean {
  return total(order) > LIMIT;
}
`) + Array.from({ length: 60 }, (_, i) => `export const item${i} = ${i};\n`).join('');
const body = base.slice(base.indexOf('  const sum = subtotal'), base.indexOf('}\n\nexport function total')), print = base.slice(base.indexOf('export function print'), base.indexOf('export function isLarge'));
const local = base.replace('//A\n', "import { roundDown } from './money';\n").replace('"JPY"', '"JPY" as const').replace('Math.floor(subtotal(order.lines) * 0.08)', 'roundDown(subtotal(order.lines) * 0.08)').replace(body, lines(`
  const sum = subtotal(order.lines);
  const steps = [
    { over: 1_000_000, rate: 0.05 },
    { over: 500_000, rate: 0.03 },
    { over: 100_000, rate: 0.01 },
  ];
  const step = steps.find(x => sum > x.over);
  if (!step) return 0;
  const value = roundDown(sum * step.rate);
  if (value > MAX_DISCOUNT) {
    return MAX_DISCOUNT;
  }
  return value;
`)).replace(print, '');
const remote = base.replace('//A\n', "import { taxRateOn } from './tax';\n").replace('0.08', 'taxRateOn(order.date)').replace('//B\n', 'export function isReduced(line: OrderLine): boolean {\n  return line.kind === "food";\n}\n\n').replace(body, lines(`
  const normal = order.lines.filter(x => !isReduced(x));
  const reduced = order.lines.filter(isReduced);
  const total = subtotal(normal);
  // 軽減税率の品は、値引きの対象にしない
  if (reduced.length === order.lines.length) {
    return 0;
  }
  if (total > LIMIT) {
    return Math.floor(total * 0.05);
  }
  if (order.isMember) {
    return Math.floor(total * 0.02);
  }
  return 0.0;
`)).replace('console.log(total(order))', 'console.log(total(order), tax(order))');
const count = Number(/^\?many=(\d+)$/.exec(location.search)?.[1] ?? 0);
const many = (who: string) => Array.from({ length: 30 * count }, (_, i) => `const v${i} = ${i % 30 === 15 ? who : i};\n` + (i % 30 === 15 && who === 'l' ? `more(${i});\n`.repeat(i % 7) : '')).join('');

const file = 'src/invoice.ts';
const sha = 'a'.repeat(40), big = count > 0, bytes = (s: string) => new TextEncoder().encode(s);
const session = {
  open: async () => big ? { base: bytes(many('b')), local: bytes(many('l')), remote: bytes(many('r')), name: file } : { base: bytes(base), local: bytes(local), remote: bytes(remote), name: file },
  finish: async () => {},
} satisfies Partial<MergeHost>;
export const host: Host = {
  settings: { read: async () => ({ ...localStorage }), write: async (key, value) => { localStorage.setItem(key, value); } },
  merge: {
    ...session,
    gitState: async () => ({ files: { HEAD: 'ref: refs/heads/main\n', MERGE_HEAD: sha + '\n', MERGE_MSG: "Merge branch 'feature/tax'\n" }, names: { [sha]: ['refs/heads/feature/tax'] } }),
    unmerged: async () => ({ current: 'src/invoice.ts', all: ['src/invoice.ts', 'src/order.ts', 'src/tax.ts'] }),
    commits: async q => ({ lines: q.tip === 'HEAD', commits: q.tip === 'HEAD' ? [{ id: '1111111', subject: '値引きを段階にする', author: '佐藤', date: '2026-12-01' }] : [{ id: '2222222', subject: '軽減税率に対応する', author: '鈴木', date: '2026-12-02' }] }),
    findDraft: async () => ({ text: null, older: null }),
    writeDraft: async () => {},
    clearDrafts: async () => {},
    save: async b => { (window as any).saved = new TextDecoder().decode(b); return 'saved'; },
    onClosing: () => {},
  },
  compare: {
    ...session,
    comparing: async () => new URLSearchParams(location.search).has('compare') ? 'src/invoice.ts' : null,
    // 直せる画面は、名前に editable を含むときだけ
    editing: async () => /editable/.test(location.search) ? null : 'temp',
    saveRight: async bytes => { (window as any).savedRight = new TextDecoder().decode(bytes); return 'saved'; },
    guardClose: () => () => {},
    restarter: async () => async () => {},
  },
  start: {
    waiting: async show => { window.addEventListener('host-drop', e => show((e as CustomEvent).detail)); return new URLSearchParams(location.search).has('start'); },
    pick: async save => { const w = window as any; w.picks ??= 0; return `C:/work/${save ? 'out' : ++w.picks}.txt`; },
    launch: async files => { (window as any).launched = files; },
    registration: async change => {
      const w = window as any;
      if (change) w.registered = change === 'add';
      return { registered: !!w.registered, here: !!w.registered, otherMerge: w.registered ? null : 'kdiff3', otherDiff: null, lines: ['merge.tool = mergebelay'] };
    },
  },
};
