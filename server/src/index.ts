import { getConfig } from './config.js';
import { createApp } from './app.js';
import { closePool } from './db.js';

const cfg = getConfig();
const app = createApp();

const server = app.listen(cfg.PORT, cfg.HOST, () => {
  console.log(`N2 Hub API listening on http://${cfg.HOST}:${cfg.PORT}`);
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down...`);
  server.close(async () => {
    await closePool();
    process.exit(0);
  });
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));
