import { timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { bearerToken, OWNER_KEY_PATTERN } from '../validation/schemas.js';

/**
 * Guards owner routes with a shared access key. With no key configured, owner access is
 * switched off. The comparison is constant-time so response timing does not leak the key.
 */
export function requireOwnerKey(ownerKey: string | undefined): RequestHandler {
  if (ownerKey !== undefined && !OWNER_KEY_PATTERN.test(ownerKey)) {
    throw new Error('OWNER_ACCESS_KEY must be 64 lowercase hex characters');
  }
  const expected = ownerKey ? Buffer.from(ownerKey, 'hex') : undefined;

  return (req, res, next) => {
    if (!expected) {
      res.status(503).json({ message: 'Owner access is not enabled on this server.' });
      return;
    }
    const provided = bearerToken.safeParse(req.get('Authorization') ?? '');
    if (!provided.success || !timingSafeEqual(expected, Buffer.from(provided.data, 'hex'))) {
      res.status(401).json({ message: 'Enter the owner access key.' });
      return;
    }
    next();
  };
}
