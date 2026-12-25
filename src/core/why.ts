/** 投げられたものから、利用者に見せる理由を取り出す */
export const why = (e: unknown) => e instanceof Error ? e.message : String(e);
