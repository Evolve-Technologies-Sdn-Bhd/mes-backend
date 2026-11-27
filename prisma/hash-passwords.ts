/**
 * One-off, idempotent migration: bcrypt-hash any user password that is still
 * stored as plaintext. Safe to run multiple times — rows whose passwordHash is
 * already a bcrypt hash (starts with "$2") are skipped.
 *
 * Run with:  npx ts-node prisma/hash-passwords.ts
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

function isBcryptHash(value: string): boolean {
  return /^\$2[aby]?\$/.test(value);
}

async function main() {
  const users = await prisma.user.findMany();
  let hashed = 0;

  for (const user of users) {
    if (isBcryptHash(user.passwordHash)) continue;

    const passwordHash = await bcrypt.hash(user.passwordHash, 10);
    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash },
    });
    hashed++;
    console.log(`  hashed password for "${user.username}"`);
  }

  console.log(
    hashed === 0
      ? 'All user passwords are already hashed. Nothing to do.'
      : `Done. Hashed ${hashed} plaintext password(s).`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
