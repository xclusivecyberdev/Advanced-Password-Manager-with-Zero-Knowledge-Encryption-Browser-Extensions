/**
 * Vault controller - handles encrypted vault operations
 * Server NEVER decrypts vault data
 */

import { Response } from 'express';
import { AuthRequest } from '../middleware/auth';
import { VaultRepository } from '../models/repositories/VaultRepository';
import { query } from '../models/db';

export class VaultController {
  /**
   * Get user's encrypted vault
   */
  static async getVault(req: AuthRequest, res: Response): Promise<void> {
    try {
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

      const vault = await VaultRepository.getByUserId(req.user.id);

      if (!vault) {
        res.status(404).json({
          success: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: 'Vault not found',
          },
        });
        return;
      }

      // Return encrypted vault data (server cannot decrypt it)
      res.status(200).json({
        success: true,
        data: {
          vault_id: vault.id,
          encrypted_data: vault.encrypted_data,
          iv: vault.iv,
          data_hash: vault.data_hash,
          encryption_method: vault.encryption_method,
          version: vault.version,
          sync_token: vault.sync_token,
          last_synced_at: vault.last_synced_at,
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Get vault error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'VAULT_FETCH_FAILED',
          message: 'Failed to retrieve vault',
        },
      });
    }
  }

  /**
   * Update user's encrypted vault
   */
  static async updateVault(req: AuthRequest, res: Response): Promise<void> {
    try {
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

      const { encrypted_data, iv, data_hash, sync_token } = req.body;

      // Validate required fields
      if (!encrypted_data || !iv || !data_hash) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_FIELDS',
            message: 'Missing required fields: encrypted_data, iv, data_hash',
          },
        });
        return;
      }

      try {
        // Update vault (includes conflict detection)
        const updatedVault = await VaultRepository.update(req.user.id, {
          encrypted_data,
          iv,
          data_hash,
          sync_token,
        });

        if (!updatedVault) {
          res.status(404).json({
            success: false,
            error: {
              code: 'VAULT_NOT_FOUND',
              message: 'Vault not found',
            },
          });
          return;
        }

        // Log vault update
        await query(
          `INSERT INTO audit_logs (user_id, event_type, event_status, event_details)
           VALUES ($1, $2, $3, $4)`,
          [
            req.user.id,
            'vault_update',
            'success',
            JSON.stringify({ version: updatedVault.version }),
          ]
        );

        res.status(200).json({
          success: true,
          data: {
            vault_id: updatedVault.id,
            version: updatedVault.version,
            sync_token: updatedVault.sync_token,
            last_synced_at: updatedVault.last_synced_at,
          },
          timestamp: new Date(),
        });
      } catch (error: any) {
        if (error.message && error.message.includes('SYNC_CONFLICT')) {
          // Return conflict error with current vault state
          const currentVault = await VaultRepository.getByUserId(req.user.id);

          res.status(409).json({
            success: false,
            error: {
              code: 'SYNC_CONFLICT',
              message: 'Vault was modified by another device',
              details: {
                server_version: currentVault?.version,
                server_sync_token: currentVault?.sync_token,
              },
            },
          });
          return;
        }
        throw error;
      }
    } catch (error) {
      console.error('Update vault error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'VAULT_UPDATE_FAILED',
          message: 'Failed to update vault',
        },
      });
    }
  }

  /**
   * Get vault history
   */
  static async getHistory(req: AuthRequest, res: Response): Promise<void> {
    try {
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

      const limit = parseInt(req.query.limit as string) || 50;
      const history = await VaultRepository.getHistory(req.user.id, limit);

      res.status(200).json({
        success: true,
        data: {
          history: history.map((h) => ({
            version: h.version,
            encrypted_data: h.encrypted_data,
            iv: h.iv,
            data_hash: h.data_hash,
            created_at: h.created_at,
            change_description: h.change_description,
          })),
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Get vault history error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'HISTORY_FETCH_FAILED',
          message: 'Failed to retrieve vault history',
        },
      });
    }
  }

  /**
   * Rollback vault to specific version
   */
  static async rollback(req: AuthRequest, res: Response): Promise<void> {
    try {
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

      const { version } = req.body;

      if (!version) {
        res.status(400).json({
          success: false,
          error: {
            code: 'MISSING_VERSION',
            message: 'Version number required',
          },
        });
        return;
      }

      const vault = await VaultRepository.rollbackToVersion(req.user.id, version);

      if (!vault) {
        res.status(404).json({
          success: false,
          error: {
            code: 'VERSION_NOT_FOUND',
            message: 'Vault version not found',
          },
        });
        return;
      }

      // Log rollback event
      await query(
        `INSERT INTO audit_logs (user_id, event_type, event_status, event_details)
         VALUES ($1, $2, $3, $4)`,
        [
          req.user.id,
          'vault_rollback',
          'success',
          JSON.stringify({ to_version: version, new_version: vault.version }),
        ]
      );

      res.status(200).json({
        success: true,
        data: {
          vault_id: vault.id,
          version: vault.version,
          sync_token: vault.sync_token,
          message: `Rolled back to version ${version}`,
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Vault rollback error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'ROLLBACK_FAILED',
          message: 'Failed to rollback vault',
        },
      });
    }
  }

  /**
   * Get vault sync info (for conflict detection)
   */
  static async getSyncInfo(req: AuthRequest, res: Response): Promise<void> {
    try {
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

      const syncInfo = await VaultRepository.getSyncInfo(req.user.id);

      if (!syncInfo) {
        res.status(404).json({
          success: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: 'Vault not found',
          },
        });
        return;
      }

      res.status(200).json({
        success: true,
        data: syncInfo,
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Get sync info error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'SYNC_INFO_FAILED',
          message: 'Failed to retrieve sync info',
        },
      });
    }
  }

  /**
   * Export vault (for backup)
   */
  static async exportVault(req: AuthRequest, res: Response): Promise<void> {
    try {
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

      const vault = await VaultRepository.getByUserId(req.user.id);

      if (!vault) {
        res.status(404).json({
          success: false,
          error: {
            code: 'VAULT_NOT_FOUND',
            message: 'Vault not found',
          },
        });
        return;
      }

      // Log export event
      await query(
        `INSERT INTO audit_logs (user_id, event_type, event_status)
         VALUES ($1, $2, $3)`,
        [req.user.id, 'vault_export', 'success']
      );

      // Return encrypted vault for export
      res.status(200).json({
        success: true,
        data: {
          export_date: new Date(),
          vault_version: vault.version,
          encrypted_data: vault.encrypted_data,
          iv: vault.iv,
          data_hash: vault.data_hash,
          encryption_method: vault.encryption_method,
        },
        timestamp: new Date(),
      });
    } catch (error) {
      console.error('Export vault error:', error);
      res.status(500).json({
        success: false,
        error: {
          code: 'EXPORT_FAILED',
          message: 'Failed to export vault',
        },
      });
    }
  }
}
