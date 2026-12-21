import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { createApp } from './app.js';
import { seedDemoData } from './seed/seedDemo.js';
import { syncDueReminders } from './services/reminderService.js';

async function bootstrap() {
  const { usingInMemory } = await connectDatabase();
  console.log(
    `[BookBridge] MongoDB connected (${usingInMemory ? 'embedded mongodb-memory-server' : 'external MONGODB_URI'})`
  );

  if (env.autoSeedDemo) {
    const result = await seedDemoData({ onlyIfEmpty: true });
    if (result.seeded) {
      console.log(
        `[BookBridge] Seeded demo accounts (${result.users.length}) and books (${result.books.length}) in Tansen, Palpa.`
      );
    }
  }

  const app = createApp();
  const server = app.listen(env.port, () => {
    console.log(`[BookBridge] API listening on http://localhost:${env.port}`);
  });

  // Periodically check due-date & overdue reminders every 15 minutes.
  const reminderTimer = setInterval(() => {
    syncDueReminders().catch((err) => {
      console.error('[BookBridge] Reminder sync failed:', err.message);
    });
  }, 15 * 60 * 1000);
  reminderTimer.unref();

  const shutdown = async () => {
    clearInterval(reminderTimer);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

bootstrap().catch((err) => {
  console.error('[BookBridge] Failed to start server:', err);
  process.exit(1);
});
