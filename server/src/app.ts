import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import { getConfig } from './config.js';
import { requireAuth } from './auth.js';
import { createAuthRouter } from './routes/auth.js';
import { createCoursesRouter } from './routes/courses.js';
import { createMaterialsRouter, createFilesRouter } from './routes/materials.js';
import { createSessionsRouter } from './routes/sessions.js';

export function redactLogPath(rawUrl: string): string {
  const pathOnly = rawUrl.split('?')[0] ?? rawUrl;
  return pathOnly.startsWith('/files/') ? '/files/[redacted]' : pathOnly;
}

export function createApp() {
  const cfg = getConfig();
  const app = express();

  app.disable('x-powered-by');
  if (cfg.TRUST_PROXY > 0) {
    app.set('trust proxy', cfg.TRUST_PROXY);
  }
  app.use(helmet());
  app.use(
    cors({
      origin: cfg.CORS_ORIGIN === '*' ? true : cfg.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: false,
    })
  );
  app.use(express.json({ limit: '64kb' }));

  // SEC8: Minimal safe request logger (never logs bodies, tokens, passwords, or meeting details).
  app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      if (cfg.NODE_ENV !== 'test') {
        const safePath = redactLogPath(req.originalUrl || req.url);
        console.log(`${req.method} ${safePath} ${res.statusCode} ${Date.now() - start}ms`);
      }
    });
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.use('/auth', createAuthRouter());
  app.use('/files', createFilesRouter());

  // Everything below requires a valid short-lived access token.
  const auth = requireAuth(cfg.ACCESS_TOKEN_SECRET);
  app.use('/', auth, createCoursesRouter());
  app.use('/', auth, createMaterialsRouter());
  app.use('/', auth, createSessionsRouter());

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found.' });
  });

  // Express 5 catches rejected async handlers automatically and forwards them here.
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const bodyErr = err as { status?: number; statusCode?: number; type?: string } | null;
    const status = bodyErr?.status ?? bodyErr?.statusCode;
    if (bodyErr?.type === 'entity.too.large' || status === 413) {
      res.status(413).json({ error: 'Request is too large.' });
      return;
    }
    if (
      bodyErr?.type === 'entity.parse.failed' ||
      (err instanceof SyntaxError && status === 400)
    ) {
      res.status(400).json({ error: 'Invalid request.' });
      return;
    }
    console.error('Unhandled API error:', err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ error: 'Something went wrong.' });
  });

  return app;
}
