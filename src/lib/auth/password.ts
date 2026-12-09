import { hash, verify } from "@node-rs/argon2";

// Argon2id（@node-rs/argon2 の既定アルゴリズム）
export const hashPassword = (pw: string) => hash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });
export const verifyPassword = async (h: string, pw: string) => {
  try { return await verify(h, pw); } catch { return false; }
};
