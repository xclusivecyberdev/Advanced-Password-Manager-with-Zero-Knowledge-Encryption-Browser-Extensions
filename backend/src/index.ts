/**
 * ZeroVault Backend API Server
 */

import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import { checkConnection } from './models/db';
import { AuthController } from './controllers/AuthController';
import { VaultController } from './controllers/VaultController';
import { authenticate } from './middleware/auth';
import { BreachMonitorService } from './services/BreachMonitorService';

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", 'data:', 'https:'],
    },
  },
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true,
  },
}));

// CORS configuration
const allowedOrigins = process.env.ALLOWED_ORIGINS?.split(',') || [
  'http://localhost:3000',
  'chrome-extension://*',
];

app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, Postman, etc.)
    if (!origin) return callback(null, true);

    if (allowedOrigins.some(allowed => {
      if (allowed.includes('*')) {
        const pattern = allowed.replace('*', '.*');
        return new RegExp(pattern).test(origin);
      }
      return allowed === origin;
    })) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Compression
app.use(compression());

// Rate limiting
const generalLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100'),
  message: 'Too many requests from this IP, please try again later.',
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_LOGIN_MAX || '5'),
  message: 'Too many login attempts, please try again later.',
  skipSuccessfulRequests: true,
});

app.use('/api/', generalLimiter);

// Health check endpoint
app.get('/health', async (req, res) => {
  const dbConnected = await checkConnection();
  res.status(dbConnected ? 200 : 503).json({
    status: dbConnected ? 'healthy' : 'unhealthy',
    timestamp: new Date(),
    database: dbConnected ? 'connected' : 'disconnected',
  });
});

// API Routes

// Authentication routes
app.post('/api/auth/register', authLimiter, AuthController.register);
app.post('/api/auth/login', authLimiter, AuthController.login);
app.post('/api/auth/logout', authenticate, AuthController.logout);
app.post('/api/auth/refresh', AuthController.refreshToken);

// Vault routes (all require authentication)
app.get('/api/vault', authenticate, VaultController.getVault);
app.put('/api/vault', authenticate, VaultController.updateVault);
app.get('/api/vault/history', authenticate, VaultController.getHistory);
app.post('/api/vault/rollback', authenticate, VaultController.rollback);
app.get('/api/vault/sync-info', authenticate, VaultController.getSyncInfo);
app.get('/api/vault/export', authenticate, VaultController.exportVault);

// Password utilities
app.post('/api/password/check-breach', async (req, res) => {
  try {
    const { password } = req.body;

    if (!password) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_PASSWORD',
          message: 'Password required',
        },
      });
      return;
    }

    const result = await BreachMonitorService.checkPassword(password);

    res.json({
      success: true,
      data: result,
      timestamp: new Date(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'BREACH_CHECK_FAILED',
        message: 'Failed to check password breach',
      },
    });
  }
});

app.post('/api/password/analyze', (req, res) => {
  try {
    const { password } = req.body;

    if (!password) {
      res.status(400).json({
        success: false,
        error: {
          code: 'MISSING_PASSWORD',
          message: 'Password required',
        },
      });
      return;
    }

    const analysis = BreachMonitorService.analyzePasswordStrength(password);

    res.json({
      success: true,
      data: analysis,
      timestamp: new Date(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'ANALYSIS_FAILED',
        message: 'Failed to analyze password',
      },
    });
  }
});

app.post('/api/password/generate', (req, res) => {
  try {
    const options = req.body;
    const password = BreachMonitorService.generatePassword(options);

    res.json({
      success: true,
      data: { password },
      timestamp: new Date(),
    });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      error: {
        code: 'GENERATION_FAILED',
        message: error.message || 'Failed to generate password',
      },
    });
  }
});

// User profile routes
app.get('/api/user/profile', authenticate, async (req: any, res) => {
  try {
    const { query } = await import('./models/db');
    const result = await query(
      `SELECT id, email, email_verified, mfa_enabled, created_at, last_login_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      res.status(404).json({
        success: false,
        error: {
          code: 'USER_NOT_FOUND',
          message: 'User not found',
        },
      });
      return;
    }

    res.json({
      success: true,
      data: result.rows[0],
      timestamp: new Date(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'PROFILE_FETCH_FAILED',
        message: 'Failed to fetch profile',
      },
    });
  }
});

// Devices routes
app.get('/api/devices', authenticate, async (req: any, res) => {
  try {
    const { query } = await import('./models/db');
    const result = await query(
      `SELECT id, device_name, device_type, browser, os, last_seen_at, trusted, active
       FROM devices WHERE user_id = $1 AND active = TRUE
       ORDER BY last_seen_at DESC`,
      [req.user.id]
    );

    res.json({
      success: true,
      data: { devices: result.rows },
      timestamp: new Date(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'DEVICES_FETCH_FAILED',
        message: 'Failed to fetch devices',
      },
    });
  }
});

app.delete('/api/devices/:deviceId', authenticate, async (req: any, res) => {
  try {
    const { deviceId } = req.params;
    const { query } = await import('./models/db');

    // Deactivate device and revoke its sessions
    await query(
      'UPDATE devices SET active = FALSE WHERE id = $1 AND user_id = $2',
      [deviceId, req.user.id]
    );

    await query(
      `UPDATE sessions SET active = FALSE, revoked = TRUE, revoked_at = CURRENT_TIMESTAMP
       WHERE device_id = $1 AND user_id = $2`,
      [deviceId, req.user.id]
    );

    res.json({
      success: true,
      data: { message: 'Device removed successfully' },
      timestamp: new Date(),
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      error: {
        code: 'DEVICE_REMOVE_FAILED',
        message: 'Failed to remove device',
      },
    });
  }
});

// Error handling middleware
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  console.error('Unhandled error:', err);

  res.status(err.status || 500).json({
    success: false,
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: err.message || 'Internal server error',
    },
    timestamp: new Date(),
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: 'NOT_FOUND',
      message: 'Endpoint not found',
    },
    timestamp: new Date(),
  });
});

// Start server
async function startServer() {
  try {
    // Check database connection
    const dbConnected = await checkConnection();
    if (!dbConnected) {
      console.error('❌ Failed to connect to database');
      process.exit(1);
    }

    console.log('✅ Database connected');

    app.listen(PORT, () => {
      console.log(`🚀 ZeroVault API server running on port ${PORT}`);
      console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
      console.log(`🔒 Security features enabled`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
  process.exit(1);
});

process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
  process.exit(1);
});

startServer();

export default app;
