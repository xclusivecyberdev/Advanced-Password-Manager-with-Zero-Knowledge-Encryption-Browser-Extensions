/**
 * User repository for database operations
 */

import { query, queryOne, transaction } from '../db';
import { User, UserPublic } from '../types';
import { generateSalt, generateRSAKeyPair } from '../../crypto/encryption';

export class UserRepository {
  /**
   * Create a new user
   */
  static async create(data: {
    email: string;
    password_hash: string;
    kdf_salt: string;
    kdf_iterations: number;
    kdf_memory: number;
    kdf_parallelism: number;
    password_hint?: string;
    public_key: string;
  }): Promise<User> {
    const result = await queryOne<User>(
      `INSERT INTO users (
        email, password_hash, kdf_salt, kdf_iterations, kdf_memory,
        kdf_parallelism, password_hint, public_key
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING *`,
      [
        data.email.toLowerCase(),
        data.password_hash,
        data.kdf_salt,
        data.kdf_iterations,
        data.kdf_memory,
        data.kdf_parallelism,
        data.password_hint,
        data.public_key,
      ]
    );

    if (!result) {
      throw new Error('Failed to create user');
    }

    return result;
  }

  /**
   * Find user by ID
   */
  static async findById(id: string): Promise<User | null> {
    return queryOne<User>(
      'SELECT * FROM users WHERE id = $1 AND status = $2',
      [id, 'active']
    );
  }

  /**
   * Find user by email
   */
  static async findByEmail(email: string): Promise<User | null> {
    return queryOne<User>(
      'SELECT * FROM users WHERE email = $1 AND status = $2',
      [email.toLowerCase(), 'active']
    );
  }

  /**
   * Update user
   */
  static async update(id: string, data: Partial<User>): Promise<User | null> {
    const fields: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;

    // Build dynamic UPDATE query
    Object.entries(data).forEach(([key, value]) => {
      if (value !== undefined && key !== 'id') {
        fields.push(`${key} = $${paramIndex}`);
        values.push(value);
        paramIndex++;
      }
    });

    if (fields.length === 0) {
      return this.findById(id);
    }

    values.push(id);
    const result = await queryOne<User>(
      `UPDATE users SET ${fields.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
      values
    );

    return result;
  }

  /**
   * Update last login time
   */
  static async updateLastLogin(id: string): Promise<void> {
    await query(
      'UPDATE users SET last_login_at = CURRENT_TIMESTAMP, failed_login_attempts = 0 WHERE id = $1',
      [id]
    );
  }

  /**
   * Increment failed login attempts
   */
  static async incrementFailedLogins(id: string): Promise<number> {
    const result = await queryOne<{ failed_login_attempts: number }>(
      `UPDATE users
       SET failed_login_attempts = failed_login_attempts + 1
       WHERE id = $1
       RETURNING failed_login_attempts`,
      [id]
    );

    return result?.failed_login_attempts || 0;
  }

  /**
   * Lock user account
   */
  static async lockAccount(id: string, minutes: number = 30): Promise<void> {
    await query(
      `UPDATE users
       SET locked_until = CURRENT_TIMESTAMP + INTERVAL '${minutes} minutes'
       WHERE id = $1`,
      [id]
    );
  }

  /**
   * Check if account is locked
   */
  static async isAccountLocked(id: string): Promise<boolean> {
    const result = await queryOne<{ locked_until: Date | null }>(
      'SELECT locked_until FROM users WHERE id = $1',
      [id]
    );

    if (!result || !result.locked_until) {
      return false;
    }

    return new Date(result.locked_until) > new Date();
  }

  /**
   * Enable MFA
   */
  static async enableMFA(
    id: string,
    method: 'totp' | 'email' | 'sms',
    secret?: string,
    backupCodes?: string[]
  ): Promise<void> {
    await query(
      `UPDATE users
       SET mfa_enabled = TRUE, mfa_method = $2, totp_secret = $3, backup_codes = $4
       WHERE id = $1`,
      [id, method, secret, backupCodes]
    );
  }

  /**
   * Disable MFA
   */
  static async disableMFA(id: string): Promise<void> {
    await query(
      `UPDATE users
       SET mfa_enabled = FALSE, mfa_method = NULL, totp_secret = NULL, backup_codes = NULL
       WHERE id = $1`,
      [id]
    );
  }

  /**
   * Verify email
   */
  static async verifyEmail(id: string): Promise<void> {
    await query('UPDATE users SET email_verified = TRUE WHERE id = $1', [id]);
  }

  /**
   * Update password
   */
  static async updatePassword(
    id: string,
    password_hash: string,
    kdf_salt: string
  ): Promise<void> {
    await query(
      `UPDATE users
       SET password_hash = $2, kdf_salt = $3, account_revision = account_revision + 1
       WHERE id = $1`,
      [id, password_hash, kdf_salt]
    );
  }

  /**
   * Delete user (soft delete)
   */
  static async delete(id: string): Promise<void> {
    await query(
      'UPDATE users SET status = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1',
      [id, 'deleted']
    );
  }

  /**
   * Get user public info (safe to expose)
   */
  static async getPublicInfo(id: string): Promise<UserPublic | null> {
    return queryOne<UserPublic>(
      `SELECT id, email, email_verified, mfa_enabled, account_revision, created_at, last_login_at
       FROM users WHERE id = $1 AND status = $2`,
      [id, 'active']
    );
  }

  /**
   * Check if email exists
   */
  static async emailExists(email: string): Promise<boolean> {
    const result = await queryOne<{ exists: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM users WHERE email = $1) as exists',
      [email.toLowerCase()]
    );
    return result?.exists || false;
  }

  /**
   * Get user's public key (for sharing)
   */
  static async getPublicKey(userId: string): Promise<string | null> {
    const result = await queryOne<{ public_key: string }>(
      'SELECT public_key FROM users WHERE id = $1',
      [userId]
    );
    return result?.public_key || null;
  }

  /**
   * Search users by email (for sharing)
   */
  static async searchByEmail(
    email: string,
    limit: number = 10
  ): Promise<UserPublic[]> {
    const result = await query<UserPublic>(
      `SELECT id, email, email_verified, mfa_enabled, account_revision, created_at
       FROM users
       WHERE email ILIKE $1 AND status = $2
       LIMIT $3`,
      [`%${email}%`, 'active', limit]
    );
    return result.rows;
  }

  /**
   * Get account statistics
   */
  static async getStats(userId: string): Promise<{
    device_count: number;
    active_session_count: number;
    vault_version: number;
    last_sync: Date | null;
  }> {
    const result = await queryOne<any>(
      `SELECT
        (SELECT COUNT(*) FROM devices WHERE user_id = $1 AND active = TRUE) as device_count,
        (SELECT COUNT(*) FROM sessions WHERE user_id = $1 AND active = TRUE) as active_session_count,
        (SELECT version FROM vaults WHERE user_id = $1) as vault_version,
        (SELECT last_synced_at FROM vaults WHERE user_id = $1) as last_sync
      `,
      [userId]
    );

    return {
      device_count: parseInt(result?.device_count || '0'),
      active_session_count: parseInt(result?.active_session_count || '0'),
      vault_version: parseInt(result?.vault_version || '0'),
      last_sync: result?.last_sync || null,
    };
  }
}
