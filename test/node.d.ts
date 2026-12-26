// テストが使う Node の機能だけの型。部品(@types/node)を足さないために、使う分だけを書く
declare module 'node:test' {
  export function test(name: string, run: () => void | Promise<void>): Promise<void>;
  export default test;
}
declare module 'node:assert/strict' {
  type Expected = RegExp | Function | object;
  interface Assert {
    ok(value: unknown, message?: string): asserts value;
    equal<T>(actual: unknown, expected: T, message?: string): asserts actual is T;
    notEqual(actual: unknown, expected: unknown, message?: string): void;
    deepEqual(actual: unknown, expected: unknown, message?: string): void;
    notDeepEqual(actual: unknown, expected: unknown, message?: string): void;
    match(value: string, pattern: RegExp, message?: string): void;
    doesNotMatch(value: string, pattern: RegExp, message?: string): void;
    throws(run: () => unknown, expected?: Expected, message?: string): void;
    rejects(run: Promise<unknown> | (() => Promise<unknown>), expected?: Expected, message?: string): Promise<void>;
  }
  const assert: Assert;
  export default assert;
}
declare module 'node:fs' {
  export function readFileSync(path: string | URL): Uint8Array;
  export function readFileSync(path: string | URL, encoding: 'utf8'): string;
  export function existsSync(path: string | URL): boolean;
  export function readdirSync(path: string | URL, options?: { recursive?: boolean }): string[];
}
declare module 'node:path' {
  interface Path { join(...parts: string[]): string; dirname(path: string): string }
  export const posix: Path;
  export function join(...parts: string[]): string;
}
interface ImportMeta { readonly url: string; readonly dirname: string }
declare function setImmediate(run: (value?: unknown) => void): void;
declare const Buffer: { from(bytes: Uint8Array): { toString(encoding: 'hex'): string } };
