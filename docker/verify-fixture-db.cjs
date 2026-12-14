const { createRequire } = require('node:module');
const { resolve } = require('node:path');

async function verify() {
  const database = process.env.EXPECTED_DB;
  const target = new URL(process.env.DATABASE_URL);
  if (!database || target.hostname !== 'postgres-fixture' || target.port !== '5432'
      || target.pathname !== '/' + database || target.username !== 'fixture') {
    throw new Error('Unexpected fixture connection settings');
  }
  const appRequire = createRequire(resolve('package.json'));
  const { PrismaClient } = appRequire('@prisma/client');
  const prisma = new PrismaClient();
  try {
    const [row] = await prisma.$queryRaw`SELECT current_database() AS db, current_user AS role`;
    if (row.db !== database || row.role !== 'fixture') throw new Error('Unexpected PostgreSQL session');
    console.log('Fixture database verified: ' + database);
  } finally {
    await prisma.$disconnect();
  }
}

verify().catch(() => {
  console.error('Unable to verify the isolated PostgreSQL fixture');
  process.exitCode = 1;
});
