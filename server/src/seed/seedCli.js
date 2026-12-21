import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { seedDemoData, DEMO_ACCOUNTS } from './seedDemo.js';

async function run() {
  await connectDatabase();
  const result = await seedDemoData({ onlyIfEmpty: false });
  console.log(`Seed complete: ${result.users.length} demo accounts, ${result.books.length} demo books.`);
  console.log(`Owner account: ${DEMO_ACCOUNTS.owner.email} / ${DEMO_ACCOUNTS.owner.password}`);
  console.log(`Borrower account: ${DEMO_ACCOUNTS.borrower.email} / ${DEMO_ACCOUNTS.borrower.password}`);
  await disconnectDatabase();
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
