import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';
import { env } from './env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
let memoryServer = null;
let connectedUri = null;
let usingInMemory = false;

export function getDbStatus() {
  return {
    connected: mongoose.connection.readyState === 1,
    mode: usingInMemory ? 'mongodb-memory-server' : 'external-mongodb',
    name: mongoose.connection.name || null,
  };
}

export async function connectDatabase({ forceMemory = false, uriOverride = null } = {}) {
  if (mongoose.connection.readyState === 1) {
    return { uri: connectedUri, usingInMemory };
  }

  mongoose.set('strictQuery', true);
  const targetUri = forceMemory ? '' : uriOverride || env.mongodbUri;

  if (targetUri) {
    await mongoose.connect(targetUri, { serverSelectionTimeoutMS: 10000 });
    connectedUri = targetUri;
    usingInMemory = false;
  } else {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    const options = {};
    if (env.usePersistentMemoryDb && !forceMemory) {
      const dbPath = path.resolve(__dirname, '../../.data/mongo');
      fs.mkdirSync(dbPath, { recursive: true });
      options.instance = { dbPath, storageEngine: 'wiredTiger' };
    }
    memoryServer = await MongoMemoryServer.create(options);
    const uri = memoryServer.getUri('bookbridge');
    await mongoose.connect(uri);
    connectedUri = uri;
    usingInMemory = true;
  }

  // Ensure unique partial indexes and text indexes exist before handling traffic.
  const models = Object.values(mongoose.models);
  await Promise.all(models.map((m) => m.init()));

  return { uri: connectedUri, usingInMemory };
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
  connectedUri = null;
  usingInMemory = false;
}
