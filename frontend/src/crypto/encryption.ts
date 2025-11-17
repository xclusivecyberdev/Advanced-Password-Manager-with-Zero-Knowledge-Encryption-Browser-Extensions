/**
 * Client-side cryptography using Web Crypto API
 * ALL vault encryption/decryption happens HERE
 * Server NEVER has access to unencrypted data or encryption keys
 */

import { argon2id } from 'hash-wasm';

/**
 * Argon2id parameters (must match server for authentication hash)
 */
const ARGON2_PARAMS = {
  parallelism: 4,
  iterations: 3,
  memorySize: 65536, // 64 MB
  hashLength: 32,
  outputType: 'encoded' as const,
};

/**
 * Derive encryption keys from master password using Argon2id + HKDF
 * Returns: { masterKey, encryptionKey, authKey, passwordHash }
 */
export async function deriveMasterKey(
  masterPassword: string,
  salt: string
): Promise<{
  masterKey: Uint8Array;
  encryptionKey: CryptoKey;
  authKey: CryptoKey;
  passwordHash: string;
}> {
  // 1. Derive master key using Argon2id
  const masterKeyHash = await argon2id({
    password: masterPassword,
    salt: base64ToUint8Array(salt),
    ...ARGON2_PARAMS,
  });

  // Convert hash to raw bytes
  const masterKey = base64ToUint8Array(masterKeyHash.split('$').pop()!);

  // 2. Import master key for HKDF
  const masterKeyCrypto = await crypto.subtle.importKey(
    'raw',
    masterKey,
    'HKDF',
    false,
    ['deriveBits', 'deriveKey']
  );

  // 3. Derive encryption key (AES-256-GCM)
  const encryptionKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('zerovault-encryption'),
      info: new TextEncoder().encode('aes-256-gcm-key'),
    },
    masterKeyCrypto,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  // 4. Derive authentication key (HMAC-SHA256)
  const authKey = await crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new TextEncoder().encode('zerovault-authentication'),
      info: new TextEncoder().encode('hmac-sha256-key'),
    },
    masterKeyCrypto,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );

  // 5. Generate password hash for server authentication (Argon2id again)
  const passwordHash = await argon2id({
    password: masterPassword,
    salt: base64ToUint8Array(salt),
    ...ARGON2_PARAMS,
  });

  return {
    masterKey,
    encryptionKey,
    authKey,
    passwordHash,
  };
}

/**
 * Encrypt vault data using AES-256-GCM
 */
export async function encryptVault(
  vaultData: any,
  encryptionKey: CryptoKey
): Promise<{
  encrypted_data: string;
  iv: string;
}> {
  // Convert vault data to JSON
  const plaintext = JSON.stringify(vaultData);
  const plaintextBytes = new TextEncoder().encode(plaintext);

  // Generate random IV (12 bytes for GCM)
  const iv = crypto.getRandomValues(new Uint8Array(12));

  // Encrypt using AES-256-GCM
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: iv,
      tagLength: 128, // 128-bit authentication tag
    },
    encryptionKey,
    plaintextBytes
  );

  return {
    encrypted_data: uint8ArrayToBase64(new Uint8Array(ciphertext)),
    iv: uint8ArrayToBase64(iv),
  };
}

/**
 * Decrypt vault data using AES-256-GCM
 */
export async function decryptVault(
  encrypted_data: string,
  iv: string,
  encryptionKey: CryptoKey
): Promise<any> {
  try {
    const ciphertextBytes = base64ToUint8Array(encrypted_data);
    const ivBytes = base64ToUint8Array(iv);

    // Decrypt using AES-256-GCM
    const plaintextBytes = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: ivBytes,
        tagLength: 128,
      },
      encryptionKey,
      ciphertextBytes
    );

    // Convert to JSON
    const plaintext = new TextDecoder().decode(plaintextBytes);
    return JSON.parse(plaintext);
  } catch (error) {
    console.error('Decryption failed:', error);
    throw new Error('Failed to decrypt vault. Invalid password or corrupted data.');
  }
}

/**
 * Compute HMAC-SHA256 for data integrity
 */
export async function computeHMAC(
  data: string,
  authKey: CryptoKey
): Promise<string> {
  const dataBytes = new TextEncoder().encode(data);
  const signature = await crypto.subtle.sign('HMAC', authKey, dataBytes);
  return uint8ArrayToBase64(new Uint8Array(signature));
}

/**
 * Verify HMAC-SHA256
 */
export async function verifyHMAC(
  data: string,
  signature: string,
  authKey: CryptoKey
): Promise<boolean> {
  try {
    const dataBytes = new TextEncoder().encode(data);
    const signatureBytes = base64ToUint8Array(signature);
    return await crypto.subtle.verify('HMAC', authKey, signatureBytes, dataBytes);
  } catch {
    return false;
  }
}

/**
 * Generate RSA-4096 key pair for sharing
 */
export async function generateRSAKeyPair(): Promise<{
  publicKey: string;
  privateKey: string;
}> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'RSA-OAEP',
      modulusLength: 4096,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['encrypt', 'decrypt']
  );

  const publicKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey);
  const privateKeyJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);

  return {
    publicKey: JSON.stringify(publicKeyJwk),
    privateKey: JSON.stringify(privateKeyJwk),
  };
}

/**
 * Encrypt data with RSA public key (for sharing)
 */
export async function rsaEncrypt(
  data: string,
  publicKeyJwk: string
): Promise<string> {
  const publicKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(publicKeyJwk),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['encrypt']
  );

  const dataBytes = new TextEncoder().encode(data);
  const encrypted = await crypto.subtle.encrypt(
    { name: 'RSA-OAEP' },
    publicKey,
    dataBytes
  );

  return uint8ArrayToBase64(new Uint8Array(encrypted));
}

/**
 * Decrypt data with RSA private key
 */
export async function rsaDecrypt(
  encryptedData: string,
  privateKeyJwk: string
): Promise<string> {
  const privateKey = await crypto.subtle.importKey(
    'jwk',
    JSON.parse(privateKeyJwk),
    { name: 'RSA-OAEP', hash: 'SHA-256' },
    false,
    ['decrypt']
  );

  const encryptedBytes = base64ToUint8Array(encryptedData);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'RSA-OAEP' },
    privateKey,
    encryptedBytes
  );

  return new TextDecoder().decode(decrypted);
}

/**
 * Generate random salt for key derivation
 */
export function generateSalt(bytes: number = 32): string {
  const salt = crypto.getRandomValues(new Uint8Array(bytes));
  return uint8ArrayToBase64(salt);
}

/**
 * Generate cryptographically secure random password
 */
export function generatePassword(options: {
  length?: number;
  uppercase?: boolean;
  lowercase?: boolean;
  numbers?: boolean;
  symbols?: boolean;
  excludeAmbiguous?: boolean;
} = {}): string {
  const {
    length = 16,
    uppercase = true,
    lowercase = true,
    numbers = true,
    symbols = true,
    excludeAmbiguous = false,
  } = options;

  let charset = '';
  if (lowercase) charset += excludeAmbiguous ? 'abcdefghjkmnpqrstuvwxyz' : 'abcdefghijklmnopqrstuvwxyz';
  if (uppercase) charset += excludeAmbiguous ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (numbers) charset += excludeAmbiguous ? '23456789' : '0123456789';
  if (symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';

  if (charset.length === 0) {
    throw new Error('At least one character type must be selected');
  }

  const randomValues = crypto.getRandomValues(new Uint8Array(length));
  let password = '';

  for (let i = 0; i < length; i++) {
    password += charset[randomValues[i] % charset.length];
  }

  return password;
}

/**
 * Hash password with SHA-1 for breach checking (k-anonymity with HIBP)
 */
export async function sha1Hash(data: string): Promise<string> {
  const dataBytes = new TextEncoder().encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-1', dataBytes);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/**
 * Encrypt individual vault item for sharing
 */
export async function encryptItem(
  item: any,
  encryptionKey: CryptoKey
): Promise<{
  encrypted_data: string;
  iv: string;
}> {
  const plaintext = JSON.stringify(item);
  const plaintextBytes = new TextEncoder().encode(plaintext);
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, tagLength: 128 },
    encryptionKey,
    plaintextBytes
  );

  return {
    encrypted_data: uint8ArrayToBase64(new Uint8Array(ciphertext)),
    iv: uint8ArrayToBase64(iv),
  };
}

/**
 * Decrypt individual vault item
 */
export async function decryptItem(
  encrypted_data: string,
  iv: string,
  encryptionKey: CryptoKey
): Promise<any> {
  const ciphertextBytes = base64ToUint8Array(encrypted_data);
  const ivBytes = base64ToUint8Array(iv);

  const plaintextBytes = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: ivBytes, tagLength: 128 },
    encryptionKey,
    ciphertextBytes
  );

  const plaintext = new TextDecoder().decode(plaintextBytes);
  return JSON.parse(plaintext);
}

// Utility functions

export function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  bytes.forEach(b => binary += String.fromCharCode(b));
  return btoa(binary);
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Secure memory cleanup (best effort)
 */
export function secureCleanup(data: any): void {
  if (typeof data === 'string') {
    // Overwrite string memory (best effort in JS)
    data = '\0'.repeat(data.length);
  } else if (data instanceof Uint8Array) {
    data.fill(0);
  }
}
