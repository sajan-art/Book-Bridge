import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { AppError } from '../utils/errors.js';

fs.mkdirSync(env.uploadsDir, { recursive: true });

const ALLOWED_MIME_TYPES = new Map([
  ['image/jpeg', '.jpg'],
  ['image/png', '.png'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

const storage = multer.diskStorage({
  destination(_req, _file, cb) {
    cb(null, env.uploadsDir);
  },
  filename(_req, file, cb) {
    const ext = ALLOWED_MIME_TYPES.get(file.mimetype) || '.jpg';
    const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}${ext}`;
    cb(null, name);
  },
});

export const uploadCover = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError(400, 'Cover image must be a JPG, PNG, WebP, or GIF file.', 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  },
});
