import { z } from 'zod';
import { OWNER_KEY_PATTERN } from '../validation/schemas.js';

const databaseUrl = z.string({ error: 'DATABASE_URL is required' }).min(1, 'DATABASE_URL is required');

const port = z.coerce
  .number()
  .int('PORT must be a valid port')
  .min(1, 'PORT must be a valid port')
  .max(65535, 'PORT must be a valid port')
  .default(3001);

/** The hosted demo may only ever touch its own throwaway database. */
const demoDatabaseUrl = z.string().refine((value) => {
  const url = URL.parse(value);
  return !!url && /^postgres(?:ql)?:$/.test(url.protocol) && url.pathname === '/barbershop_booking';
}, 'DATABASE_URL must point to the dedicated barbershop_booking database.');

export const migrateEnv = z.object({ DATABASE_URL: databaseUrl });

export const apiEnv = z.object({
  DATABASE_URL: databaseUrl,
  PORT: port,
  OWNER_ACCESS_KEY: z
    .string()
    .regex(OWNER_KEY_PATTERN, 'OWNER_ACCESS_KEY must be 64 lowercase hex characters')
    .optional(),
});

export const demoEnv = z.object({
  DATABASE_URL: demoDatabaseUrl,
  PORT: port,
});

/** Reads and validates environment variables once at startup, failing fast with every problem listed. */
export function loadEnv<S extends z.ZodType>(schema: S, env: NodeJS.ProcessEnv = process.env): z.output<S> {
  const parsed = schema.safeParse(env);
  if (!parsed.success) throw new Error('Invalid environment:\n' + z.prettifyError(parsed.error));
  return parsed.data;
}
