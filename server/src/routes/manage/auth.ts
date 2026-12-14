import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

// Server-only key for /api/v1/manage. Read per request so a missing or short
// key always answers 503 (the API stays off) instead of accepting anything.
const MIN_KEY_LENGTH = 32;

function sha256(value: string) {
  return crypto.createHash('sha256').update(value).digest();
}

export function requireManageKey(req: Request, res: Response, next: NextFunction) {
  const expected = process.env.ROOST_MANAGE_API_KEY?.trim() || '';
  if (expected.length < MIN_KEY_LENGTH) {
    return res.status(503).json({ error: 'Management API is not configured' });
  }
  const header = req.headers.authorization;
  const given = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  // Hashing gives equal-length buffers, so timingSafeEqual never throws or leaks length.
  if (!given || !crypto.timingSafeEqual(sha256(given), sha256(expected))) {
    return res.status(401).json({ error: 'Invalid or missing management API key' });
  }
  return next();
}
