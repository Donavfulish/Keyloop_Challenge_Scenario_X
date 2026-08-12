import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { requestIdAls } from './request-id.als';

export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * Honor inbound X-Request-Id (non-empty) or generate UUID; echo on every response.
 * Header name is case-insensitive inbound (Express lowercases); outbound is fixed casing.
 */
@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const inbound = req.headers['x-request-id'];
    const raw = Array.isArray(inbound) ? inbound[0] : inbound;
    const requestId =
      typeof raw === 'string' && raw.trim() !== '' ? raw.trim() : randomUUID();

    res.setHeader(REQUEST_ID_HEADER, requestId);
    requestIdAls.run({ requestId }, () => next());
  }
}
