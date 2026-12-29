import { getConfig } from './config.js';
import { createApp } from './app.js';
import { closePool } from './db.js';

const cfg = getConfig();
const app = createApp();

const server = app.listen(cfg.PORT, cfg.HOST, () => {
  console.log(`N2 Hub API listening on http://${cfg.HOST}:${cfg.PORT}`);
  try {
    const parsedPublic = new URL(cfg.PUBLIC_API_BASE_URL);
    if (parsedPublic.hostname === 'localhost' || parsedPublic.hostname === '127.0.0.1') {
      console.warn(
        `[WARNING] PUBLIC_API_BASE_URL is set to "${cfg.PUBLIC_API_BASE_URL}". ` +
          'Phones and Android emulators cannot open localhost file links. ' +
          'Set PUBLIC_API_BASE_URL to http://10.0.2.2:3000 (emulator) or http://<PC_LAN_IP>:3000 (phone).'
      );
    }
  } catch {
    // Zod already validated PUBLIC_API_BASE_URL as a URL.
  }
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
