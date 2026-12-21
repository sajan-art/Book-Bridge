import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { ZodError } from 'zod';
import { env } from './config/env.js';
import { getDbStatus } from './config/db.js';
import authRoutes from './routes/authRoutes.js';
import bookRoutes from './routes/bookRoutes.js';
import transactionRoutes from './routes/transactionRoutes.js';
import notificationRoutes from './routes/notificationRoutes.js';
import { AppError } from './utils/errors.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false,
    })
  );

  app.use(
    cors({
      origin(origin, cb) {
        if (!origin || env.clientOrigins.includes(origin) || !env.isProd) {
          return cb(null, true);
        }
        return cb(new AppError(403, 'Origin not allowed by CORS.', 'CORS_FORBIDDEN'));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: env.isTest ? 5000 : 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  // Serve uploaded cover images and seeded SVG covers.
  fs.mkdirSync(env.uploadsDir, { recursive: true });
  fs.mkdirSync(env.coversDir, { recursive: true });
  app.use('/uploads', express.static(env.uploadsDir));
  app.use('/covers', express.static(env.coversDir));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'book-bridge-api',
      db: getDbStatus(),
      smsConfigured: env.smsConfigured,
      verificationTtlMinutes: env.verificationTtlMinutes,
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/books', bookRoutes);
  app.use('/api/transactions', transactionRoutes);
  app.use('/api/notifications', notificationRoutes);

  // Serve built React app in production if present.
  const clientDist = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api\/|\/uploads\/|\/covers\/).*/, (_req, res) => {
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  // 404 for unknown API routes.
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: 'API endpoint not found.' },
    });
  });

  // Centralized error handler.
  app.use((err, _req, res, _next) => {
    if (err instanceof ZodError) {
      return res.status(400).json({
        error: {
          code: 'VALIDATION_ERROR',
          message: err.issues.map((i) => i.message).join('. '),
          issues: err.issues,
        },
      });
    }

    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: { code: 'FILE_TOO_LARGE', message: 'Cover image must be 5 MB or smaller.' },
      });
    }

    if (err instanceof AppError) {
      return res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
        },
      });
    }

    console.error('[BookBridge API Error]', err);
    return res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: env.isProd ? 'Something went wrong.' : err.message || 'Internal server error.',
      },
    });
  });

  return app;
}
