/**
 * Authentication controller
 */

import { Request, Response } from 'express';
import { AuthRequest, generateTokens, verifyRefreshToken } from '../middleware/auth';
import { UserRepository } from '../models/repositories/UserRepository';
import { VaultRepository } from '../models/repositories/VaultRepository';
import { hashPassword, verifyPassword, generateSalt } from '../crypto/encryption';
import { query, transaction } from '../models/db';
import { v4 as uuidv4 } from 'uuid';
import { authenticator } from 'otplib';

export class AuthController {
  /**
   * Register a new user
   */
  static async register(req: Request, res: Response): Promise<void> {
    try {
      const {
        email,
        password_hash, // Client sends pre-hashed password (Argon2)
        kdf_salt,
        kdf_iterations,
        kdf_memory,
        kdf_parallelism,
        password_hint,
        public_key,
        device_info,
      } = req.body;

      // Validate required fields
      if (!email || !password_hash || !kdf_salt || !public_key) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_FIELDS',
            message: 'Missing required fields',
          },
        });
        return;
      }

      // Check if email already exists
      const existingUser = await UserRepository.findByEmail(email);
      if (existingUser) {
        res.status(409).json({
          success: false,
          error: {
            code: 'EMAIL_EXISTS',
            message: 'Email already registered',
          },
        });
        return;
      }

      // Hash the client's password hash (defense in depth)
      const serverPasswordHash = await hashPassword(password_hash);

      // Create user and initial vault in transaction
      const result = await transaction(async (client) => {
        // Create user
        const userResult = await client.query(
          `INSERT INTO users (
            email, password_hash, kdf_salt, kdf_iterations, kdf_memory,
            kdf_parallelism, password_hint, public_key
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
          RETURNING id, email, created_at`,
          [
            email.toLowerCase(),
            serverPasswordHash,
            kdf_salt,
            kdf_iterations || 3,
            kdf_memory || 65536,
            kdf_parallelism || 4,
            password_hint,
            public_key,
          ]
        );

        const user = userResult.rows[0];

        // Create empty vault
        const emptyVault = JSON.stringify({
          items: [],
          folders: [],
          settings: {
            auto_lock_timeout: 15,
            clear_clipboard_timeout: 30,
            password_generator_settings: {
              length: 16,
              uppercase: true,
              lowercase: true,
              numbers: true,
              symbols: true,
              exclude_ambiguous: false,
              min_numbers: 1,
              min_symbols: 1,
            },
            breach_monitoring_enabled: true,
            biometric_unlock_enabled: false,
          },
        });

        // In real implementation, this would be encrypted client-side
        // For initial setup, we use a placeholder
        await client.query(
          `INSERT INTO vaults (user_id, encrypted_data, iv, data_hash, sync_token)
           VALUES ($1, $2, $3, $4, gen_random_uuid()::text)`,
          [
            user.id,
            emptyVault,
            generateSalt(12), // Placeholder IV
            'initial', // Placeholder hash
          ]
        );

        // Register device
        const deviceResult = await client.query(
          `INSERT INTO devices (
            user_id, device_name, device_type, browser, os, fingerprint
          ) VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id`,
          [
            user.id,
            device_info?.device_name || 'Unknown Device',
            device_info?.device_type || 'web',
            device_info?.browser,
            device_info?.os,
            device_info?.fingerprint || uuidv4(),
          ]
        );

        const device = deviceResult.rows[0];

        // Create session
        const sessionId = uuidv4();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

        await client.query(
          `INSERT INTO sessions (
            id, user_id, device_id, session_token, expires_at, ip_address, user_agent
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            sessionId,
            user.id,
            device.id,
            uuidv4(),
            expiresAt,
            req.ip,
            req.headers['user-agent'],
          ]
        );

        // Log registration event
        await client.query(
          `INSERT INTO audit_logs (user_id, device_id, event_type, event_status, ip_address, user_agent)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [user.id, device.id, 'register', 'success', req.ip, req.headers['user-agent']]
        );

        return { user, sessionId };
      });

      // Generate tokens
      const tokens = generateTokens(result.user.id, result.user.email, result.sessionId);

      res.status(201).json({
        success: true,
        data: {
          user: {
            id: result.user.id,
            email: result.user.email,
            created_at: result.user.created_at,
          },
          tokens,
          kdf_params: {
            kdf_salt,
            kdf_iterations: kdf_iterations || 3,
            kdf_memory: kdf_memory || 65536,
            kdf_parallelism: kdf_parallelism || 4,
          },
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Registration error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'REGISTRATION_FAILED',
          message: 'Failed to register user',
        },
      });
    }
  }

  /**
   * Login
   */
  static async login(req: Request, res: Response): Promise<void> {
    try {
      const { email, password_hash, device_info, mfa_code } = req.body;

      if (!email || !password_hash) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_CREDENTIALS',
            message: 'Email and password are required',
          },
        });
        return;
      }

      // Find user
      const user = await UserRepository.findByEmail(email);
      if (!user) {
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password',
          },
        });
        return;
      }

      // Check if account is locked
      if (await UserRepository.isAccountLocked(user.id)) {
        res.status(423).json({
          success: false,
          error: {
            code: 'ACCOUNT_LOCKED',
            message: 'Account is temporarily locked due to too many failed login attempts',
          },
        });
        return;
      }

      // Verify password
      const isValidPassword = await verifyPassword(user.password_hash, password_hash);
      if (!isValidPassword) {
        // Increment failed attempts
        const failedAttempts = await UserRepository.incrementFailedLogins(user.id);

        // Lock account after 5 failed attempts
        if (failedAttempts >= 5) {
          await UserRepository.lockAccount(user.id, 30);
        }

        // Log failed login
        await query(
          `INSERT INTO audit_logs (user_id, event_type, event_status, ip_address, user_agent)
           VALUES ($1, $2, $3, $4, $5)`,
          [user.id, 'login', 'failure', req.ip, req.headers['user-agent']]
        );

        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_CREDENTIALS',
            message: 'Invalid email or password',
          },
        });
        return;
      }

      // Check MFA if enabled
      if (user.mfa_enabled) {
        if (!mfa_code) {
          res.status(200).json({
            success: true,
            data: {
              mfa_required: true,
              mfa_method: user.mfa_method,
            },
            timestamp: new Date(),
          });
          return;
        }

        // Verify MFA code
        const isValidMFA = await this.verifyMFACode(user, mfa_code);
        if (!isValidMFA) {
          res.status(401).json({
            success: false,
            error: {
              code: 'INVALID_MFA',
              message: 'Invalid MFA code',
            },
          });
          return;
        }
      }

      // Create session
      const result = await transaction(async (client) => {
        // Get or create device
        let deviceResult = await client.query(
          'SELECT id FROM devices WHERE user_id = $1 AND fingerprint = $2',
          [user.id, device_info?.fingerprint || 'unknown']
        );

        let deviceId;
        if (deviceResult.rows.length === 0) {
          // Register new device
          const newDevice = await client.query(
            `INSERT INTO devices (
              user_id, device_name, device_type, browser, os, fingerprint, last_ip
            ) VALUES ($1, $2, $3, $4, $5, $6, $7)
            RETURNING id`,
            [
              user.id,
              device_info?.device_name || 'Unknown Device',
              device_info?.device_type || 'web',
              device_info?.browser,
              device_info?.os,
              device_info?.fingerprint || uuidv4(),
              req.ip,
            ]
          );
          deviceId = newDevice.rows[0].id;
        } else {
          deviceId = deviceResult.rows[0].id;
          // Update device info
          await client.query(
            `UPDATE devices
             SET last_seen_at = CURRENT_TIMESTAMP, last_ip = $2
             WHERE id = $1`,
            [deviceId, req.ip]
          );
        }

        // Create session
        const sessionId = uuidv4();
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

        await client.query(
          `INSERT INTO sessions (
            id, user_id, device_id, session_token, expires_at, ip_address, user_agent
          ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [sessionId, user.id, deviceId, uuidv4(), expiresAt, req.ip, req.headers['user-agent']]
        );

        // Update last login
        await client.query(
          'UPDATE users SET last_login_at = CURRENT_TIMESTAMP, failed_login_attempts = 0 WHERE id = $1',
          [user.id]
        );

        // Log successful login
        await client.query(
          `INSERT INTO audit_logs (user_id, device_id, event_type, event_status, ip_address, user_agent)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [user.id, deviceId, 'login', 'success', req.ip, req.headers['user-agent']]
        );

        return { sessionId, deviceId };
      });

      // Generate tokens
      const tokens = generateTokens(user.id, user.email, result.sessionId);

      res.status(200).json({
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email,
            email_verified: user.email_verified,
            mfa_enabled: user.mfa_enabled,
          },
          tokens,
          kdf_params: {
            kdf_salt: user.kdf_salt,
            kdf_iterations: user.kdf_iterations,
            kdf_memory: user.kdf_memory,
            kdf_parallelism: user.kdf_parallelism,
          },
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'LOGIN_FAILED',
          message: 'Login failed',
        },
      });
    }
  }

  /**
   * Logout
   */
  static async logout(req: AuthRequest, res: Response): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({
          success: false,
          error: {
            code: 'NOT_AUTHENTICATED',
            message: 'Not authenticated',
          },
        });
        return;
      }

      // Revoke session
      await query(
        `UPDATE sessions
         SET active = FALSE, revoked = TRUE, revoked_at = CURRENT_TIMESTAMP
         WHERE id = $1`,
        [req.user.sessionId]
      );

      // Log logout
      await query(
        `INSERT INTO audit_logs (user_id, event_type, event_status)
         VALUES ($1, $2, $3)`,
        [req.user.id, 'logout', 'success']
      );

      res.status(200).json({
        success: true,
        data: {
          message: 'Logged out successfully',
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Logout error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'LOGOUT_FAILED',
          message: 'Logout failed',
        },
      });
    }
  }

  /**
   * Refresh token
   */
  static async refreshToken(req: Request, res: Response): Promise<void> {
    try {
      const { refresh_token } = req.body;

      if (!refresh_token) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_TOKEN',
            message: 'Refresh token required',
          },
        });
        return;
      }

      // Verify refresh token
      const decoded = verifyRefreshToken(refresh_token);

      // Check if session is still valid
      const session = await query(
        `SELECT * FROM sessions
         WHERE id = $1 AND user_id = $2 AND active = TRUE AND revoked = FALSE`,
        [decoded.sessionId, decoded.userId]
      );

      if (session.rows.length === 0) {
        res.status(401).json({
          success: false,
          error: {
            code: 'INVALID_SESSION',
            message: 'Session is invalid or expired',
          },
        });
        return;
      }

      // Generate new tokens
      const tokens = generateTokens(decoded.userId, decoded.email, decoded.sessionId);

      res.status(200).json({
        success: true,
        data: { tokens },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Token refresh error:', error);
      res.status(401).json({
        success: false,
        error: {
          code: 'REFRESH_FAILED',
          message: 'Failed to refresh token',
        },
      });
    }
  }

  /**
   * Verify MFA code
   */
  private static async verifyMFACode(user: any, code: string): Promise<boolean> {
    if (user.mfa_method === 'totp' && user.totp_secret) {
      // Verify TOTP code
      return authenticator.verify({
        token: code,
        secret: user.totp_secret,
      });
    }

    // Check backup codes
    if (user.backup_codes && user.backup_codes.includes(code)) {
      // Remove used backup code
      await query(
        'UPDATE users SET backup_codes = array_remove(backup_codes, $1) WHERE id = $2',
        [code, user.id]
      );
      return true;
    }

    return false;
  }
}
