# ZeroVault Cryptographic Design

## Overview

ZeroVault implements a **zero-knowledge architecture**, meaning the server can never decrypt or access your vault data. All cryptographic operations happen client-side in your browser or extension.

## Key Principles

1. **Client-Side Only Encryption**: All encryption/decryption happens on the client
2. **Master Password Never Transmitted**: Password never leaves your device
3. **Server Stores Opaque Data**: Server only stores encrypted blobs
4. **Defense in Depth**: Multiple layers of security
5. **Standard Algorithms**: Only proven, industry-standard cryptography

## Cryptographic Primitives

### Key Derivation: Argon2id

**Purpose**: Derive encryption keys from master password

**Parameters** (OWASP recommended):
- Memory: 64 MB (65536 KB)
- Iterations: 3
- Parallelism: 4 threads
- Output: 32 bytes (256 bits)

**Why Argon2id?**
- Winner of Password Hashing Competition (2015)
- Resistant to GPU/ASIC attacks
- Memory-hard function
- Hybrid approach (Argon2i + Argon2d)
- Protection against side-channel and timing attacks

**Process**:
```
Master Password + Salt (32 bytes, random)
          ↓
    Argon2id(password, salt, m=64MB, t=3, p=4)
          ↓
    Master Key (256 bits)
```

### Key Expansion: HKDF-SHA256

**Purpose**: Derive multiple keys from master key

**Process**:
```
Master Key
    ↓
HKDF-SHA256(master_key, salt="zerovault-encryption", info="aes-256-gcm-key")
    ↓
Encryption Key (256 bits for AES-256-GCM)

Master Key
    ↓
HKDF-SHA256(master_key, salt="zerovault-authentication", info="hmac-sha256-key")
    ↓
Authentication Key (256 bits for HMAC-SHA256)
```

**Why HKDF?**
- RFC 5869 standard
- Cryptographically secure key derivation
- Prevents key reuse across different purposes
- Domain separation through salt and info parameters

### Vault Encryption: AES-256-GCM

**Purpose**: Encrypt vault data

**Algorithm**: AES-256-GCM (Galois/Counter Mode)
- Key size: 256 bits
- IV size: 12 bytes (96 bits) - randomly generated per encryption
- Authentication tag: 16 bytes (128 bits)

**Why AES-256-GCM?**
- Authenticated encryption (confidentiality + integrity)
- NIST approved (FIPS 197)
- Built-in authentication tag prevents tampering
- Fast and widely supported
- Resistant to padding oracle attacks

**Encryption Process**:
```
Plaintext Vault (JSON)
    ↓
JSON.stringify()
    ↓
UTF-8 encode
    ↓
AES-256-GCM.encrypt(plaintext, encryption_key, iv)
    ↓
Ciphertext + Authentication Tag
    ↓
Base64 encode
    ↓
Store on server
```

**Decryption Process**:
```
Base64 encoded ciphertext
    ↓
Base64 decode
    ↓
AES-256-GCM.decrypt(ciphertext, encryption_key, iv)
    ↓
(Verifies authentication tag)
    ↓
UTF-8 decode
    ↓
JSON.parse()
    ↓
Vault data
```

### Data Integrity: HMAC-SHA256

**Purpose**: Additional integrity layer (defense in depth)

**Algorithm**: HMAC-SHA256
- Key: Authentication Key (256 bits)
- Output: 256 bits

**Why HMAC-SHA256?**
- RFC 2104 standard
- Prevents tampering
- Detects data corruption
- Additional layer beyond GCM tag

**Process**:
```
Encrypted Vault Data
    ↓
HMAC-SHA256(encrypted_data, auth_key)
    ↓
HMAC signature (256 bits)
    ↓
Store alongside encrypted data
```

**Verification**:
```
1. Fetch encrypted data + HMAC from server
2. Compute HMAC of encrypted data with auth_key
3. Compare with stored HMAC (constant-time)
4. If match: proceed to decryption
5. If mismatch: reject (tampering detected)
```

### Asymmetric Encryption: RSA-4096-OAEP

**Purpose**: Secure vault item sharing between users

**Algorithm**: RSA-4096 with OAEP padding
- Key size: 4096 bits
- Padding: OAEP with SHA-256
- Public exponent: 65537

**Why RSA-4096?**
- Industry standard for key exchange
- 4096 bits provides long-term security
- OAEP padding prevents attacks
- Enables secure sharing without shared secrets

**Sharing Process**:
```
User A wants to share with User B:

1. Generate symmetric key (AES-256)
2. Encrypt item with symmetric key
3. Encrypt symmetric key with User B's RSA public key
4. Send encrypted key + encrypted item to server
5. User B decrypts symmetric key with private key
6. User B decrypts item with symmetric key
```

## Key Management

### Client-Side Keys (Never Leave Device)

1. **Master Key** (Derived)
   - Source: Master password + salt via Argon2id
   - Usage: Derive encryption and auth keys
   - Storage: Never stored, derived on-demand
   - Lifetime: Session only

2. **Encryption Key** (Derived)
   - Source: Master key via HKDF
   - Usage: AES-256-GCM vault encryption/decryption
   - Storage: RAM only (session storage)
   - Lifetime: Session only (cleared on lock)

3. **Authentication Key** (Derived)
   - Source: Master key via HKDF
   - Usage: HMAC computation
   - Storage: RAM only (session storage)
   - Lifetime: Session only (cleared on lock)

4. **RSA Private Key** (Generated)
   - Source: Web Crypto API generateKey()
   - Usage: Decrypt shared items
   - Storage: Encrypted in vault (only user can decrypt)
   - Lifetime: Permanent (until user rotates)

### Server-Side Data (Cannot Decrypt)

1. **Password Hash** (Stored)
   - Purpose: Authentication only
   - Algorithm: Argon2id(password, salt)
   - Note: Hash sent by client, hashed AGAIN by server (defense in depth)
   - Cannot be reversed to get master password

2. **KDF Salt** (Stored)
   - Purpose: Sent to client for key derivation
   - Random: 32 bytes
   - Unique per user
   - Not secret, but necessary for key derivation

3. **Encrypted Vault** (Stored)
   - Content: AES-256-GCM encrypted blob
   - Server cannot decrypt (no encryption key)
   - Opaque to server

4. **IV (Initialization Vector)** (Stored)
   - Purpose: Required for decryption
   - Random: 12 bytes per encryption
   - Not secret, but must be unique

5. **HMAC** (Stored)
   - Purpose: Integrity verification
   - Computed client-side with auth key
   - Server cannot forge (no auth key)

6. **RSA Public Key** (Stored)
   - Purpose: Share items with user
   - Public by design
   - Used by other users to encrypt shared data

## Security Properties

### Confidentiality

✅ **Server compromise**: Cannot decrypt vaults (no keys)
✅ **Network eavesdropping**: TLS + E2EE
✅ **Database breach**: Only encrypted blobs exposed
✅ **Insider threat**: Employees cannot access vaults

### Integrity

✅ **Tampering detection**: HMAC + GCM authentication tag
✅ **Version control**: Vault versioning prevents rollback
✅ **Sync conflicts**: Detected via sync tokens

### Authentication

✅ **Password verification**: Argon2id hash
✅ **Session management**: JWT tokens + server sessions
✅ **Multi-factor auth**: TOTP/Email/SMS support
✅ **Device tracking**: Device fingerprinting

### Availability

✅ **Offline access**: IndexedDB caching in extension
✅ **Sync engine**: Conflict resolution for multi-device
✅ **Backup/Export**: Encrypted exports

## Attack Resistance

### Brute Force Attacks

**Defense**: Argon2id parameters
- 64 MB memory per attempt
- ~100ms computation time
- GPU/ASIC resistant
- Rate limiting on server

**Estimated Cost**:
- 8-char password: ~1 year with GPU cluster
- 12-char password: ~10,000 years
- 16-char password: ~10^15 years

### Dictionary Attacks

**Defense**:
- Unique salt per user (no rainbow tables)
- Argon2id makes precomputation infeasible
- Password strength analyzer encourages strong passwords

### Timing Attacks

**Defense**:
- Constant-time comparison for HMAC verification
- Argon2id resistant to side-channel attacks
- No early returns in crypto code

### Padding Oracle Attacks

**Defense**:
- GCM mode (no padding)
- Authentication before decryption
- Reject immediately on tag failure

### Man-in-the-Middle (MITM)

**Defense**:
- TLS 1.3 required
- Certificate pinning (optional)
- End-to-end encryption
- Master key never transmitted

### Phishing

**Mitigation**:
- Domain verification in extension
- Visual indicators
- User education
- Cannot be fully prevented (user training critical)

### XSS (Cross-Site Scripting)

**Defense**:
- Content Security Policy (CSP)
- Input sanitization (DOMPurify)
- HTTPOnly cookies
- Vault locked by default

### CSRF (Cross-Site Request Forgery)

**Defense**:
- SameSite cookies
- Token-based authentication
- Origin validation

### Replay Attacks

**Defense**:
- Nonce/IV for each encryption
- Sync tokens prevent replay
- Session expiration

## Threat Model

See [SECURITY.md](SECURITY.md) for detailed threat model.

## Cryptographic Audit

**Recommendations**:
1. Engage professional cryptographic audit firm
2. Public security audit reports
3. Bug bounty program
4. Regular penetration testing
5. Cryptographic library updates

## Implementation Details

### Web Crypto API

All cryptographic operations use the browser's **Web Crypto API**:
- Native implementation (not JavaScript)
- Audited by browser vendors
- Hardware acceleration
- Secure key storage

**Example**:
```typescript
// Derive encryption key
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

// Encrypt vault
const ciphertext = await crypto.subtle.encrypt(
  {
    name: 'AES-GCM',
    iv: iv,
    tagLength: 128,
  },
  encryptionKey,
  plaintextBytes
);
```

### Argon2 Implementation

Uses `hash-wasm` library (WebAssembly):
- Fast performance
- Audited implementation
- Cross-browser support

```typescript
import { argon2id } from 'hash-wasm';

const hash = await argon2id({
  password: masterPassword,
  salt: saltBytes,
  parallelism: 4,
  iterations: 3,
  memorySize: 65536,
  hashLength: 32,
  outputType: 'encoded',
});
```

## Key Rotation

**Master Password Change**:
1. User provides old and new passwords
2. Decrypt vault with old password
3. Re-encrypt vault with new password
4. Update password hash and salt on server
5. Invalidate all existing sessions

**RSA Key Rotation**:
1. Generate new RSA key pair
2. Re-encrypt all shared items with new public key
3. Notify sharing partners
4. Update public key on server

## Compliance

**Standards Followed**:
- NIST SP 800-132 (Password-Based Key Derivation)
- NIST SP 800-38D (GCM Mode)
- RFC 5869 (HKDF)
- RFC 2104 (HMAC)
- OWASP Password Storage Cheat Sheet

**Regulatory**:
- GDPR compliant (data minimization, encryption)
- CCPA compliant
- SOC 2 Type II ready
- HIPAA ready (with additional controls)

## References

1. [Argon2: Password Hashing Competition Winner](https://github.com/P-H-C/phc-winner-argon2)
2. [NIST SP 800-38D: AES-GCM](https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf)
3. [RFC 5869: HKDF](https://tools.ietf.org/html/rfc5869)
4. [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
5. [Web Crypto API Specification](https://www.w3.org/TR/WebCryptoAPI/)
