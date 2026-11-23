import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ ok: false, error: 'Não autorizado: token ausente.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token || token === 'undefined' || token === 'null') {
    return res.status(401).json({
      ok: false,
      code: 'AUTH_MISSING',
      error: 'Não autorizado: token ausente.',
    });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = decodedToken;
    next();
  } catch (error) {
    const errCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code || '')
        : '';
    console.error('Error verifying Firebase ID token:', errCode || error);
    return res.status(401).json({
      ok: false,
      code: 'AUTH_EXPIRED',
      error: 'Sua sessão expirou ou ficou inválida. Renove o login para continuar.',
    });
  }
};
