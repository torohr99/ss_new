const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

async function main() {
  const suffix = randomUUID();
  const user = await prisma.user.create({
    data: {
      username: `game-save-cascade-${suffix}`,
      email: `game-save-cascade-${suffix}@example.test`,
      password_hash: 'ci-only-not-a-real-password'
    }
  });
  const save = await prisma.gameSave.create({
    data: {
      userId: user.id,
      gameKey: 'football-franchise',
      slotKey: 'main',
      schemaVersion: 2,
      revision: 1,
      state: { schemaVersion: 2, season: 1, week: 1 },
      stateBytes: 48
    }
  });

  await prisma.user.delete({ where: { id: user.id } });
  const remaining = await prisma.gameSave.findUnique({ where: { id: save.id } });
  if (remaining) throw new Error('GameSave was not deleted with its owning account.');
  process.stdout.write('GameSave account-deletion cascade passed.\n');
}

main()
  .catch(error => {
    process.stderr.write(`GameSave account-deletion cascade failed: ${error.message}\n`);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
