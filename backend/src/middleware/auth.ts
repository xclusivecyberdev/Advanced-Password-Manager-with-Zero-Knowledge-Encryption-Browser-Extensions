/**
 * Authentication middleware
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { UserRepository } from '../models/repositories/UserRepository';
import { query } from '../models/db';

const JWT_SECRET = process.env.JWT_SECRET || 'change-this-secret';

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    sessionId: string;
  };
}

/**
 * Verify JWT token and attach user to request
 */
export async function authenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Get token from Authorization header
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        success: false,
        error: {
          code: 'NO_TOKEN',
          message: 'No authentication token provided',
        },
      });
      return;
    }

    const token = authHeader.substring(7);

    // Verify JWT token
    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId: string;
      email: string;
      sessionId: string;
    };

    // Check if session is still active
    const session = await query(
      `SELECT * FROM sessions
       WHERE id = $1 AND user_id = $2 AND active = TRUE AND revoked = FALSE
       AND expires_at > CURRENT_TIMESTAMP`,
      [decoded.sessionId, decoded.userId]
    );

    if (session.rows.length === 0) {
      res.status(401).json({
        success: false,
        error: {
          code: 'SESSION_EXPIRED',
          message: 'Session has expired or been revoked',
        },
      });
      return;
    }

    // Update last activity
    await query(
      'UPDATE sessions SET last_activity_at = CURRENT_TIMESTAMP WHERE id = $1',
      [decoded.sessionId]
    );

    // Attach user to request
    req.user = {
      id: decoded.userId,
      email: decoded.email,
      sessionId: decoded.sessionId,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        success: false,
        error: {
          code: 'INVALID_TOKEN',
          message: 'Invalid authentication token',
        },
      });
      return;
    }

    res.status(500).json({
      success: false,
      error: {
        code: 'AUTH_ERROR',
        message: 'Authentication error',
      },
    });
  }
}

/**
 * Optional authentication - continues even if not authenticated
 */
export async function optionalAuthenticate(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next();
      return;
    }

    const token = authHeader.substring(7);
    const decoded = jwt.verify(token, JWT_SECRET) as {
      userId: string;
      email: string;
      sessionId: string;
    };

    req.user = {
      id: decoded.userId,
      email: decoded.email,
      sessionId: decoded.sessionId,
    };
  } catch (error) {
    // Ignore errors for optional auth
  }

  next();
}

/**
 * Check if user has verified email
 */
export async function requireEmailVerification(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!req.user) {
    res.status(401).json({
      success: false,
      error: {
        code: 'NOT_AUTHENTICATED',
        message: 'Authentication required',
      },
    });
    return;
  }

  const user = await UserRepository.findById(req.user.id);
  if (!user) {
    res.status(401).json({
      success: false,
      error: {
        code: 'USER_NOT_FOUND',
        message: 'User not found',
      },
    });
    return;
  }

  if (!user.email_verified) {
    res.status(403).json({
      success: false,
      error: {
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Email verification required',
      },
    });
    return;
  }

  next();
}

/**
 * Generate JWT tokens
 */
export function generateTokens(
  userId: string,
  email: string,
  sessionId: string
): {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
} {
  const expiresIn = 7 * 24 * 60 * 60; // 7 days

  const accessToken = jwt.sign(
    { userId, email, sessionId },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRY || '7d' }
  );

  const refreshToken = jwt.sign(
    { userId, email, sessionId, type: 'refresh' },
    JWT_SECRET,
    { expiresIn: process.env.REFRESH_TOKEN_EXPIRY || '30d' }
  );

  return {
    accessToken,
    refreshToken,
    expiresIn,
  };
}

/**
 * Verify refresh token
 */
export function verifyRefreshToken(token: string): {
  userId: string;
  email: string;
  sessionId: string;
} {
  const decoded = jwt.verify(token, JWT_SECRET) as {
    userId: string;
    email: string;
    sessionId: string;
    type: string;
  };

  if (decoded.type !== 'refresh') {
    throw new Error('Invalid token type');
  }

  return {
    userId: decoded.userId,
    email: decoded.email,
    sessionId: decoded.sessionId,
  };
}
