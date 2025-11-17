/**
 * Cryptography tests
 */

import {
  hashPassword,
  verifyPassword,
  generateSecureToken,
  generateSalt,
  createHMAC,
  verifyHMAC,
  generateRSAKeyPair,
  rsaEncrypt,
  rsaDecrypt,
  constantTimeCompare,
  generateRandomPassword,
} from '../crypto/encryption';

describe('Cryptography Tests', () => {
  describe('Password Hashing (Argon2id)', () => {
    it('should hash password', async () => {
      const password = 'test-password-123';
      const hash = await hashPassword(password);

      expect(hash).toBeDefined();
      expect(hash.length).toBeGreaterThan(50);
      expect(hash).toContain('$argon2id$');
    });

    it('should verify correct password', async () => {
      const password = 'test-password-123';
      const hash = await hashPassword(password);
      const isValid = await verifyPassword(hash, password);

      expect(isValid).toBe(true);
    });

    it('should reject incorrect password', async () => {
      const password = 'test-password-123';
      const hash = await hashPassword(password);
      const isValid = await verifyPassword(hash, 'wrong-password');

      expect(isValid).toBe(false);
    });

    it('should generate different hashes for same password', async () => {
      const password = 'test-password-123';
      const hash1 = await hashPassword(password);
      const hash2 = await hashPassword(password);

      expect(hash1).not.toBe(hash2);
      expect(await verifyPassword(hash1, password)).toBe(true);
      expect(await verifyPassword(hash2, password)).toBe(true);
    });
  });

  describe('Token Generation', () => {
    it('should generate secure token', () => {
      const token = generateSecureToken(32);

      expect(token).toBeDefined();
      expect(token.length).toBe(64); // 32 bytes = 64 hex chars
      expect(/^[a-f0-9]+$/.test(token)).toBe(true);
    });

    it('should generate different tokens', () => {
      const token1 = generateSecureToken();
      const token2 = generateSecureToken();

      expect(token1).not.toBe(token2);
    });

    it('should generate salt', () => {
      const salt = generateSalt(32);

      expect(salt).toBeDefined();
      expect(salt.length).toBeGreaterThan(40); // Base64 encoded
    });
  });

  describe('HMAC', () => {
    it('should create HMAC', () => {
      const data = 'test-data';
      const secret = 'test-secret';
      const hmac = createHMAC(data, secret);

      expect(hmac).toBeDefined();
      expect(hmac.length).toBe(64); // SHA256 = 64 hex chars
    });

    it('should verify valid HMAC', () => {
      const data = 'test-data';
      const secret = 'test-secret';
      const hmac = createHMAC(data, secret);
      const isValid = verifyHMAC(data, hmac, secret);

      expect(isValid).toBe(true);
    });

    it('should reject invalid HMAC', () => {
      const data = 'test-data';
      const secret = 'test-secret';
      const hmac = createHMAC(data, secret);
      const isValid = verifyHMAC(data, hmac, 'wrong-secret');

      expect(isValid).toBe(false);
    });

    it('should reject tampered data', () => {
      const data = 'test-data';
      const secret = 'test-secret';
      const hmac = createHMAC(data, secret);
      const isValid = verifyHMAC('tampered-data', hmac, secret);

      expect(isValid).toBe(false);
    });
  });

  describe('RSA Encryption', () => {
    it('should generate RSA key pair', () => {
      const { publicKey, privateKey } = generateRSAKeyPair();

      expect(publicKey).toBeDefined();
      expect(privateKey).toBeDefined();
      expect(publicKey.length).toBeGreaterThan(100);
      expect(privateKey.length).toBeGreaterThan(100);
    });

    it('should encrypt and decrypt with RSA', () => {
      const { publicKey, privateKey } = generateRSAKeyPair();
      const plaintext = 'secret message';

      const encrypted = rsaEncrypt(plaintext, publicKey);
      const decrypted = rsaDecrypt(encrypted, privateKey);

      expect(encrypted).not.toBe(plaintext);
      expect(decrypted).toBe(plaintext);
    });

    it('should fail to decrypt with wrong key', () => {
      const { publicKey: publicKey1 } = generateRSAKeyPair();
      const { privateKey: privateKey2 } = generateRSAKeyPair();
      const plaintext = 'secret message';

      const encrypted = rsaEncrypt(plaintext, publicKey1);

      expect(() => {
        rsaDecrypt(encrypted, privateKey2);
      }).toThrow();
    });
  });

  describe('Constant Time Compare', () => {
    it('should compare equal strings as true', () => {
      const result = constantTimeCompare('test-string', 'test-string');
      expect(result).toBe(true);
    });

    it('should compare different strings as false', () => {
      const result = constantTimeCompare('test-string', 'different');
      expect(result).toBe(false);
    });

    it('should compare different length strings as false', () => {
      const result = constantTimeCompare('short', 'much-longer-string');
      expect(result).toBe(false);
    });
  });

  describe('Password Generation', () => {
    it('should generate password with default options', () => {
      const password = generateRandomPassword();

      expect(password).toBeDefined();
      expect(password.length).toBe(16);
    });

    it('should generate password with custom length', () => {
      const password = generateRandomPassword(24);

      expect(password.length).toBe(24);
    });

    it('should include specified character types', () => {
      const password = generateRandomPassword(20, {
        uppercase: true,
        lowercase: true,
        numbers: true,
        symbols: true,
      });

      expect(/[A-Z]/.test(password)).toBe(true);
      expect(/[a-z]/.test(password)).toBe(true);
      expect(/[0-9]/.test(password)).toBe(true);
      expect(/[^a-zA-Z0-9]/.test(password)).toBe(true);
    });

    it('should generate different passwords', () => {
      const password1 = generateRandomPassword();
      const password2 = generateRandomPassword();

      expect(password1).not.toBe(password2);
    });

    it('should throw error if no character types selected', () => {
      expect(() => {
        generateRandomPassword(16, {
          uppercase: false,
          lowercase: false,
          numbers: false,
          symbols: false,
        });
      }).toThrow();
    });
  });
});
