import { createHash, randomBytes } from 'node:crypto';

/** A 64-character hex secret the customer keeps to view or cancel their booking. */
export function createCancelToken(): string {
  return randomBytes(32).toString('hex');
}

/** Only the hash is stored, so a database leak does not expose working tokens. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
