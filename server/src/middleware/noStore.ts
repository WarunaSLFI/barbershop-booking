import type { RequestHandler } from 'express';

/** API responses hold live availability and private booking data, so never cache them. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
};
