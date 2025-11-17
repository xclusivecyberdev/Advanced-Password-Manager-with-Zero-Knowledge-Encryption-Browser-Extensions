/**
 * Vault repository for encrypted vault data operations
 */

import { query, queryOne, transaction } from '../db';
import { Vault, VaultHistory } from '../types';

export class VaultRepository {
  /**
   * Create a new vault for user
   */
  static async create(data: {
    user_id: string;
    encrypted_data: string;
    iv: string;
    data_hash: string;
    encryption_method?: string;
  }): Promise<Vault> {
    const result = await queryOne<Vault>(
      `INSERT INTO vaults (user_id, encrypted_data, iv, data_hash, encryption_method, sync_token)
       VALUES ($1, $2, $3, $4, $5, gen_random_uuid()::text)
       RETURNING *`,
      [
        data.user_id,
        data.encrypted_data,
        data.iv,
        data.data_hash,
        data.encryption_method || 'AES-256-GCM',
      ]
    );

    if (!result) {
      throw new Error('Failed to create vault');
    }

    return result;
  }

  /**
   * Get vault by user ID
   */
  static async getByUserId(userId: string): Promise<Vault | null> {
    return queryOne<Vault>(
      'SELECT * FROM vaults WHERE user_id = $1',
      [userId]
    );
  }

  /**
   * Update vault data
   */
  static async update(
    userId: string,
    data: {
      encrypted_data: string;
      iv: string;
      data_hash: string;
      sync_token?: string;
    }
  ): Promise<Vault | null> {
    // Use transaction to ensure atomic update with history
    return transaction(async (client) => {
      // Get current vault
      const currentVault = await client.query<Vault>(
        'SELECT * FROM vaults WHERE user_id = $1 FOR UPDATE',
        [userId]
      );

      if (currentVault.rows.length === 0) {
        throw new Error('Vault not found');
      }

      const vault = currentVault.rows[0];

      // Check sync token for conflict detection
      if (data.sync_token && data.sync_token !== vault.sync_token) {
        throw new Error('SYNC_CONFLICT: Vault was modified by another device');
      }

      // Save current version to history
      await client.query(
        `INSERT INTO vault_history (vault_id, user_id, encrypted_data, iv, data_hash, version)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          vault.id,
          userId,
          vault.encrypted_data,
          vault.iv,
          vault.data_hash,
          vault.version,
        ]
      );

      // Update vault with new data
      const updated = await client.query<Vault>(
        `UPDATE vaults
         SET encrypted_data = $2, iv = $3, data_hash = $4,
             sync_token = gen_random_uuid()::text,
             last_synced_at = CURRENT_TIMESTAMP
         WHERE user_id = $1
         RETURNING *`,
        [userId, data.encrypted_data, data.iv, data.data_hash]
      );

      return updated.rows[0];
    });
  }

  /**
   * Get vault history
   */
  static async getHistory(
    userId: string,
    limit: number = 50
  ): Promise<VaultHistory[]> {
    const result = await query<VaultHistory>(
      `SELECT * FROM vault_history
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [userId, limit]
    );
    return result.rows;
  }

  /**
   * Get specific vault version
   */
  static async getVersion(
    userId: string,
    version: number
  ): Promise<VaultHistory | null> {
    return queryOne<VaultHistory>(
      `SELECT * FROM vault_history
       WHERE user_id = $1 AND version = $2`,
      [userId, version]
    );
  }

  /**
   * Rollback to specific version
   */
  static async rollbackToVersion(
    userId: string,
    version: number
  ): Promise<Vault | null> {
    return transaction(async (client) => {
      // Get the historical version
      const historyResult = await client.query<VaultHistory>(
        'SELECT * FROM vault_history WHERE user_id = $1 AND version = $2',
        [userId, version]
      );

      if (historyResult.rows.length === 0) {
        throw new Error('Version not found');
      }

      const historicalVault = historyResult.rows[0];

      // Update current vault with historical data
      const updated = await client.query<Vault>(
        `UPDATE vaults
         SET encrypted_data = $2, iv = $3, data_hash = $4,
             sync_token = gen_random_uuid()::text,
             last_synced_at = CURRENT_TIMESTAMP
         WHERE user_id = $1
         RETURNING *`,
        [
          userId,
          historicalVault.encrypted_data,
          historicalVault.iv,
          historicalVault.data_hash,
        ]
      );

      return updated.rows[0];
    });
  }

  /**
   * Delete vault (CASCADE will delete history)
   */
  static async delete(userId: string): Promise<void> {
    await query('DELETE FROM vaults WHERE user_id = $1', [userId]);
  }

  /**
   * Get vault sync info
   */
  static async getSyncInfo(userId: string): Promise<{
    version: number;
    sync_token: string;
    last_synced_at: Date;
  } | null> {
    return queryOne(
      'SELECT version, sync_token, last_synced_at FROM vaults WHERE user_id = $1',
      [userId]
    );
  }

  /**
   * Check if vault exists for user
   */
  static async exists(userId: string): Promise<boolean> {
    const result = await queryOne<{ exists: boolean }>(
      'SELECT EXISTS(SELECT 1 FROM vaults WHERE user_id = $1) as exists',
      [userId]
    );
    return result?.exists || false;
  }

  /**
   * Get vault size (for statistics)
   */
  static async getSize(userId: string): Promise<number> {
    const result = await queryOne<{ size: number }>(
      'SELECT length(encrypted_data) as size FROM vaults WHERE user_id = $1',
      [userId]
    );
    return result?.size || 0;
  }

  /**
   * Verify vault integrity (check HMAC)
   */
  static async verifyIntegrity(userId: string, expectedHash: string): Promise<boolean> {
    const vault = await this.getByUserId(userId);
    if (!vault) {
      return false;
    }
    return vault.data_hash === expectedHash;
  }
}
