import { Notification } from '../models/Notification.js';
import { isDuplicateKeyError } from '../utils/errors.js';

export async function createNotification({
  recipient,
  sender = null,
  transaction = null,
  book = null,
  type,
  title,
  message,
  dedupeKey = undefined,
}) {
  if (!recipient) return null;
  try {
    const doc = {
      recipient,
      sender,
      transaction,
      book,
      type,
      title,
      message,
    };
    if (dedupeKey) {
      doc.dedupeKey = dedupeKey;
    }
    return await Notification.create(doc);
  } catch (err) {
    if (dedupeKey && isDuplicateKeyError(err)) {
      return null;
    }
    throw err;
  }
}
