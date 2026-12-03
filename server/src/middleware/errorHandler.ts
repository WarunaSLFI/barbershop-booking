import type { ErrorRequestHandler, Response } from 'express';
import type { ApiError } from '../../../shared/api-contract.js';

/** Maps body-parser failures to clear 4xx errors and hides everything else behind a 500. */
export const errorHandler: ErrorRequestHandler = (error, _req, res: Response<ApiError>, _next) => {
  if (error?.type === 'entity.parse.failed') {
    res.status(400).json({ code: 'INVALID_JSON', message: 'Send a valid JSON request body.' });
  } else if (error?.type === 'entity.too.large') {
    res.status(413).json({ code: 'REQUEST_TOO_LARGE', message: 'The request body is too large.' });
  } else {
    // Log the error class only, never the message, which could contain request data.
    console.error('Booking API request failed:', error instanceof Error ? error.name : 'Unknown error');
    res.status(500).json({ code: 'INTERNAL_ERROR', message: 'Something went wrong.' });
  }
};
