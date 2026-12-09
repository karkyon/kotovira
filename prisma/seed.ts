import { PrismaClient } from "@prisma/client";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { validatePackText } from "../src/lib/scene-pack/validate";
import { importPack } from "../src/lib/scene-pack/importer";
import { hashPassword } from "../src/lib/auth/password";

const prisma = new PrismaClient();

async function main() {
  const dir = join(__dirname, "packs");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
    const text = readFileSync(join(dir, f), "utf8");
    const r = validatePackText(text);
    if (!r.ok || !r.pack) throw new Error(`${f}: ${JSON.stringify(r.errors)}`);
    const exists = await prisma.scenarioPack.findUnique({ where: { packKey_version: { packKey: r.pack.packId, version: r.pack.version } } });
    if (exists) continue;
    await prisma.$transaction((tx) => importPack(tx, r.pack!, { checksum: r.checksum, source: "starter" }));
    console.log(`imported ${r.pack.packId}@${r.pack.version}`);
  }
  const email = process.env.SEED_USER_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_USER_PASSWORD;
  if (email && password) {
    const u = await prisma.user.findUnique({ where: { authIssuer_authSubject: { authIssuer: "local", authSubject: email } } });
    if (!u) {
      await prisma.user.create({ data: { authIssuer: "local", authSubject: email, email, displayName: process.env.SEED_USER_NAME || email.split("@")[0], passwordHash: await hashPassword(password), preferences: { create: {} } } });
      console.log(`created user ${email}`);
    }
  }
}

main().finally(() => prisma.$disconnect());
