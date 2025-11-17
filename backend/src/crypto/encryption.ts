/**
 * Server-side cryptographic utilities
 * NOTE: Server only handles opaque encrypted blobs
 * All vault encryption/decryption happens CLIENT-SIDE
 */

import crypto from 'crypto';
import { hash, verify as argonVerify } from '@node-rs/argon2';

/**
 * Argon2id configuration (OWASP recommended)
 */
const ARGON2_CONFIG = {
  memoryCost: 65536, // 64 MB
  timeCost: 3,       // 3 iterations
  parallelism: 4,    // 4 threads
};

/**
 * Hash a password using Argon2id
 * Used ONLY for authentication, NOT for vault encryption
 */
export async function hashPassword(password: string): Promise<string> {
  return hash(password, ARGON2_CONFIG);
}

/**
 * Verify a password against an Argon2id hash
 */
export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argonVerify(hash, password, ARGON2_CONFIG);
  } catch (error) {
    return false;
  }
}

/**
 * Generate a cryptographically secure random token
 */
export function generateSecureToken(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate a random salt for client-side key derivation
 */
export function generateSalt(bytes: number = 32): string {
  return crypto.randomBytes(bytes).toString('base64');
}

/**
 * HMAC-SHA256 for data integrity verification
 * Used for API request signatures and data integrity
 */
export function createHMAC(data: string, secret: string): string {
  return crypto
    .createHmac('sha256', secret)
    .update(data)
    .digest('hex');
}

/**
 * Verify HMAC signature
 */
export function verifyHMAC(data: string, signature: string, secret: string): boolean {
  const expected = createHMAC(data, secret);
  return crypto.timingSafeEqual(
    Buffer.from(expected),
    Buffer.from(signature)
  );
}

/**
 * Generate RSA-4096 key pair for asymmetric encryption (sharing)
 * Returns public and private key in PEM format
 */
export function generateRSAKeyPair(): { publicKey: string; privateKey: string } {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', {
    modulusLength: 4096,
    publicKeyEncoding: {
      type: 'spki',
      format: 'pem',
    },
    privateKeyEncoding: {
      type: 'pkcs8',
      format: 'pem',
    },
  });

  return { publicKey, privateKey };
}

/**
 * Encrypt data with RSA public key (for sharing vault items)
 * Used to encrypt symmetric keys that can then be shared
 */
export function rsaEncrypt(data: string, publicKey: string): string {
  const buffer = Buffer.from(data, 'utf8');
  const encrypted = crypto.publicEncrypt(
    {
      key: publicKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    buffer
  );
  return encrypted.toString('base64');
}

/**
 * Decrypt data with RSA private key
 */
export function rsaDecrypt(encryptedData: string, privateKey: string): string {
  const buffer = Buffer.from(encryptedData, 'base64');
  const decrypted = crypto.privateDecrypt(
    {
      key: privateKey,
      padding: crypto.constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    buffer
  );
  return decrypted.toString('utf8');
}

/**
 * Constant-time string comparison to prevent timing attacks
 */
export function constantTimeCompare(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }

  try {
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  } catch {
    return false;
  }
}

/**
 * Generate a secure random password
 */
export function generateRandomPassword(
  length: number = 16,
  options: {
    uppercase?: boolean;
    lowercase?: boolean;
    numbers?: boolean;
    symbols?: boolean;
  } = {}
): string {
  const {
    uppercase = true,
    lowercase = true,
    numbers = true,
    symbols = true,
  } = options;

  let charset = '';
  if (uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (lowercase) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (numbers) charset += '0123456789';
  if (symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';

  if (charset.length === 0) {
    throw new Error('At least one character type must be selected');
  }

  const randomBytes = crypto.randomBytes(length);
  let password = '';

  for (let i = 0; i < length; i++) {
    password += charset[randomBytes[i] % charset.length];
  }

  return password;
}

/**
 * Derive a key from a password using PBKDF2
 * Note: This is backup/legacy support. Client should use Argon2id
 */
export function deriveKeyPBKDF2(
  password: string,
  salt: string,
  iterations: number = 100000,
  keyLength: number = 32
): Buffer {
  return crypto.pbkdf2Sync(
    password,
    Buffer.from(salt, 'base64'),
    iterations,
    keyLength,
    'sha256'
  );
}

/**
 * Hash data using SHA-256
 */
export function sha256(data: string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/**
 * Generate a secure session ID
 */
export function generateSessionId(): string {
  return generateSecureToken(32);
}

/**
 * Generate TOTP secret for 2FA
 */
export function generateTOTPSecret(): string {
  return crypto.randomBytes(20).toString('base64');
}
