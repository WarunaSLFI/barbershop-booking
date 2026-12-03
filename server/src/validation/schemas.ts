import { z } from 'zod';
import type {
  CreateBookingRequest,
  MoveBookingRequest,
  OpenSlotRequest,
  OwnerCancelRequest,
} from '../../../shared/api-contract.js';

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const id = z.string().regex(uuidPattern);

/** The owner access key: 32 random bytes as lowercase hex. */
export const OWNER_KEY_PATTERN = /^[0-9a-f]{64}$/;

/** `Authorization: Bearer <64 hex>` → the token itself. */
export const bearerToken = z
  .string()
  .regex(/^Bearer [0-9a-f]{64}$/)
  .transform((header) => header.slice('Bearer '.length));

/** A real calendar date, e.g. 2026-12-24 (rejects 2026-02-30). */
const calendarDate = z
  .string()
  .regex(/^20\d{2}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(value + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  });

/** On the hour or half hour, 24-hour clock. */
const slotTime = z.string().regex(/^(?:[01]\d|2[0-3]):(?:00|30)$/);

const bookingParams = z.object({ id });

// Customer API

export const createBookingRequest = z.object({
  body: z.object({ slotId: id }) satisfies z.ZodType<CreateBookingRequest>,
});

export const bookingAccessRequest = z.object({
  params: bookingParams,
  authorization: bearerToken,
});

// Owner API

export const openSlotRequest = z.object({
  body: z.object({ date: calendarDate, time: slotTime }) satisfies z.ZodType<OpenSlotRequest>,
});

export const slotRequest = z.object({
  params: z.object({ id }),
});

export const moveBookingRequest = z.object({
  params: bookingParams,
  body: z
    .object({ fromSlotId: id, toSlotId: id })
    .refine(({ fromSlotId, toSlotId }) => fromSlotId !== toSlotId) satisfies z.ZodType<MoveBookingRequest>,
});

export const ownerCancelRequest = z.object({
  params: bookingParams,
  body: z.object({ slotId: id }) satisfies z.ZodType<OwnerCancelRequest>,
});
