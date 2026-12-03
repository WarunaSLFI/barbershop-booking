import type { Request, RequestHandler, Response } from 'express';
import type { z } from 'zod';

export type ErrorBody = { code?: string; message: string };
export type Rejection = { status: number; body: ErrorBody };

/**
 * Parses the parts of a request a route cares about with a Zod schema, then calls the
 * handler with typed input. Invalid requests get the route's own rejection, because some
 * routes answer 404 rather than 400 so they never reveal whether an id exists.
 */
export function validateRequest<S extends z.ZodType>(
  schema: S,
  rejection: Rejection,
  handler: (input: z.output<S>, res: Response) => Promise<void> | void,
): RequestHandler {
  return async (req, res) => {
    const parsed = schema.safeParse(requestParts(req));
    if (!parsed.success) {
      res.status(rejection.status).json(rejection.body);
      return;
    }
    await handler(parsed.data, res);
  };
}

function requestParts(req: Request) {
  return { params: req.params, body: req.body ?? {}, authorization: req.get('Authorization') ?? '' };
}
