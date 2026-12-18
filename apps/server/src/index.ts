import { createApp } from './app.js';
import { RedisRoomStore } from './store/redis.js';

async function main(): Promise<void> {
  const app = await createApp();
  await app.start();
  const address = app.httpServer.address();
  const port = typeof address === 'object' && address ? address.port : app.config.port;
  const storeName = app.store instanceof RedisRoomStore ? 'redis' : 'memory';
  console.log(`[server] listening on http://localhost:${port} (store: ${storeName})`);
  if (storeName === 'memory') {
    console.log('[server] REDIS_URL is not set — using the in-memory room store.');
  }

  const shutdown = () => {
    void app.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('[server] failed to start', error);
  process.exit(1);
});
