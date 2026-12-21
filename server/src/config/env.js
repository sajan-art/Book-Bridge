import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const isProd = nodeEnv === 'production';

function getSecret(envName, devFallback) {
  const val = process.env[envName];
  if (val && val.trim().length >= 16) {
    return val.trim();
  }
  if (isProd) {
    throw new Error(`Missing or weak required secret environment variable: ${envName}`);
  }
  return devFallback;
}

export const env = {
  port: Number(process.env.PORT || 4000),
  nodeEnv,
  isProd,
  isTest: nodeEnv === 'test',
  mongodbUri: (process.env.MONGODB_URI || '').trim(),
  usePersistentMemoryDb: process.env.USE_PERSISTENT_MEMORY_DB === 'true',
  jwtSecret: getSecret('JWT_SECRET', 'book-bridge-dev-jwt-secret-change-in-production-2026'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  verificationSecret: getSecret(
    'VERIFICATION_SECRET',
    'book-bridge-dev-hmac-secret-change-in-production-2026'
  ),
  verificationTtlMinutes: Math.max(1, Number(process.env.VERIFICATION_TTL_MINUTES || 15)),
  verificationMaxAttempts: Math.max(1, Number(process.env.VERIFICATION_MAX_ATTEMPTS || 5)),
  verificationLockMinutes: Math.max(1, Number(process.env.VERIFICATION_LOCK_MINUTES || 15)),
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  smsConfigured: Boolean(process.env.SMS_PROVIDER && process.env.SMS_PROVIDER !== 'none'),
  autoSeedDemo: process.env.AUTO_SEED_DEMO !== 'false',
  uploadsDir: path.resolve(__dirname, '../../uploads'),
  coversDir: path.resolve(__dirname, '../../public/covers'),
};
