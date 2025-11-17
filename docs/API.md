# ZeroVault API Documentation

## Base URL

```
Production: https://api.zerovault.com
Development: http://localhost:5000/api
```

## Authentication

All protected endpoints require a JWT token in the Authorization header:

```http
Authorization: Bearer <access_token>
```

Tokens expire after 7 days. Use the refresh token to get a new access token.

## Response Format

All API responses follow this format:

```json
{
  "success": true,
  "data": { ... },
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

Error responses:

```json
{
  "success": false,
  "error": {
    "code": "ERROR_CODE",
    "message": "Human readable error message"
  },
  "timestamp": "2024-01-15T10:30:00.000Z"
}
```

## Rate Limiting

- General endpoints: 100 requests per 15 minutes
- Authentication endpoints: 5 requests per 15 minutes
- Headers returned:
  - `X-RateLimit-Limit`: Maximum requests
  - `X-RateLimit-Remaining`: Remaining requests
  - `X-RateLimit-Reset`: Time when limit resets

## Endpoints

### Authentication

#### Register

Create a new user account.

```http
POST /auth/register
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password_hash": "argon2id$v=19$m=65536,t=3,p=4$...",
  "kdf_salt": "base64_encoded_salt",
  "kdf_iterations": 3,
  "kdf_memory": 65536,
  "kdf_parallelism": 4,
  "password_hint": "Optional hint (not the password!)",
  "public_key": "RSA public key in PEM format",
  "device_info": {
    "device_name": "Chrome on Windows",
    "device_type": "web",
    "browser": "Chrome",
    "os": "Windows 10",
    "fingerprint": "unique_device_fingerprint"
  }
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "created_at": "2024-01-15T10:30:00.000Z"
    },
    "tokens": {
      "access_token": "jwt_token",
      "refresh_token": "jwt_refresh_token",
      "expires_in": 604800
    },
    "kdf_params": {
      "kdf_salt": "base64_encoded_salt",
      "kdf_iterations": 3,
      "kdf_memory": 65536,
      "kdf_parallelism": 4
    }
  }
}
```

#### Login

Authenticate user and get tokens.

```http
POST /auth/login
```

**Request Body:**
```json
{
  "email": "user@example.com",
  "password_hash": "argon2id$v=19$m=65536,t=3,p=4$...",
  "device_info": {
    "device_name": "Chrome on Windows",
    "device_type": "web",
    "browser": "Chrome",
    "os": "Windows 10",
    "fingerprint": "unique_device_fingerprint"
  },
  "mfa_code": "123456"
}
```

**Response (without MFA):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "email_verified": true,
      "mfa_enabled": false
    },
    "tokens": {
      "access_token": "jwt_token",
      "refresh_token": "jwt_refresh_token",
      "expires_in": 604800
    },
    "kdf_params": {
      "kdf_salt": "base64_encoded_salt",
      "kdf_iterations": 3,
      "kdf_memory": 65536,
      "kdf_parallelism": 4
    }
  }
}
```

**Response (MFA required):**
```json
{
  "success": true,
  "data": {
    "mfa_required": true,
    "mfa_method": "totp"
  }
}
```

#### Logout

Revoke current session.

```http
POST /auth/logout
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "message": "Logged out successfully"
  }
}
```

#### Refresh Token

Get new access token using refresh token.

```http
POST /auth/refresh
```

**Request Body:**
```json
{
  "refresh_token": "jwt_refresh_token"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "tokens": {
      "access_token": "new_jwt_token",
      "refresh_token": "new_refresh_token",
      "expires_in": 604800
    }
  }
}
```

### Vault Operations

#### Get Vault

Retrieve encrypted vault data.

```http
GET /vault
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "vault_id": "uuid",
    "encrypted_data": "base64_encoded_encrypted_blob",
    "iv": "base64_encoded_iv",
    "data_hash": "hmac_sha256_hash",
    "encryption_method": "AES-256-GCM",
    "version": 42,
    "sync_token": "uuid",
    "last_synced_at": "2024-01-15T10:30:00.000Z"
  }
}
```

#### Update Vault

Save encrypted vault changes.

```http
PUT /vault
```

**Headers:** `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "encrypted_data": "base64_encoded_encrypted_blob",
  "iv": "base64_encoded_iv",
  "data_hash": "hmac_sha256_hash",
  "sync_token": "uuid_for_conflict_detection"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "vault_id": "uuid",
    "version": 43,
    "sync_token": "new_uuid",
    "last_synced_at": "2024-01-15T10:35:00.000Z"
  }
}
```

**Error (Sync Conflict):**
```json
{
  "success": false,
  "error": {
    "code": "SYNC_CONFLICT",
    "message": "Vault was modified by another device",
    "details": {
      "server_version": 45,
      "server_sync_token": "server_uuid"
    }
  }
}
```

#### Get Vault History

Retrieve vault version history.

```http
GET /vault/history?limit=50
```

**Headers:** `Authorization: Bearer <token>`

**Query Parameters:**
- `limit` (optional): Number of versions to return (default: 50)

**Response:**
```json
{
  "success": true,
  "data": {
    "history": [
      {
        "version": 42,
        "encrypted_data": "base64_encoded_blob",
        "iv": "base64_encoded_iv",
        "data_hash": "hmac_hash",
        "created_at": "2024-01-15T10:30:00.000Z",
        "change_description": "Updated password for example.com"
      }
    ]
  }
}
```

#### Rollback Vault

Restore vault to previous version.

```http
POST /vault/rollback
```

**Headers:** `Authorization: Bearer <token>`

**Request Body:**
```json
{
  "version": 40
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "vault_id": "uuid",
    "version": 43,
    "sync_token": "new_uuid",
    "message": "Rolled back to version 40"
  }
}
```

#### Get Sync Info

Get vault sync metadata (for conflict detection).

```http
GET /vault/sync-info
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "version": 42,
    "sync_token": "uuid",
    "last_synced_at": "2024-01-15T10:30:00.000Z"
  }
}
```

#### Export Vault

Export encrypted vault for backup.

```http
GET /vault/export
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "export_date": "2024-01-15T10:30:00.000Z",
    "vault_version": 42,
    "encrypted_data": "base64_encoded_blob",
    "iv": "base64_encoded_iv",
    "data_hash": "hmac_hash",
    "encryption_method": "AES-256-GCM"
  }
}
```

### Password Utilities

#### Check Password Breach

Check if password appears in breach databases (using k-anonymity).

```http
POST /password/check-breach
```

**Request Body:**
```json
{
  "password": "password_to_check"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "is_breached": true,
    "breach_count": 12345
  }
}
```

#### Analyze Password Strength

Analyze password strength and provide feedback.

```http
POST /password/analyze
```

**Request Body:**
```json
{
  "password": "password_to_analyze"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "score": 3,
    "feedback": ["Strong password!"],
    "entropy": 68.5,
    "crack_time_seconds": 1.2e15,
    "crack_time_display": "Centuries"
  }
}
```

#### Generate Password

Generate a secure random password.

```http
POST /password/generate
```

**Request Body:**
```json
{
  "length": 16,
  "uppercase": true,
  "lowercase": true,
  "numbers": true,
  "symbols": true,
  "exclude_ambiguous": false
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "password": "Kq8#mP2vL9@xN5wR"
  }
}
```

### User Profile

#### Get Profile

Get user profile information.

```http
GET /user/profile
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "email_verified": true,
    "mfa_enabled": false,
    "created_at": "2024-01-15T10:30:00.000Z",
    "last_login_at": "2024-01-15T10:30:00.000Z"
  }
}
```

### Device Management

#### Get Devices

List all registered devices.

```http
GET /devices
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "devices": [
      {
        "id": "uuid",
        "device_name": "Chrome on Windows",
        "device_type": "web",
        "browser": "Chrome",
        "os": "Windows 10",
        "last_seen_at": "2024-01-15T10:30:00.000Z",
        "trusted": true,
        "active": true
      }
    ]
  }
}
```

#### Remove Device

Revoke device access and invalidate sessions.

```http
DELETE /devices/:deviceId
```

**Headers:** `Authorization: Bearer <token>`

**Response:**
```json
{
  "success": true,
  "data": {
    "message": "Device removed successfully"
  }
}
```

## Error Codes

| Code | Description |
|------|-------------|
| `MISSING_FIELDS` | Required fields are missing |
| `INVALID_CREDENTIALS` | Invalid email or password |
| `EMAIL_EXISTS` | Email already registered |
| `NOT_AUTHENTICATED` | Authentication required |
| `INVALID_TOKEN` | JWT token is invalid |
| `SESSION_EXPIRED` | Session has expired |
| `ACCOUNT_LOCKED` | Account temporarily locked |
| `EMAIL_NOT_VERIFIED` | Email verification required |
| `INVALID_MFA` | Invalid MFA code |
| `VAULT_NOT_FOUND` | Vault not found |
| `SYNC_CONFLICT` | Vault modified by another device |
| `RATE_LIMIT_EXCEEDED` | Too many requests |
| `INTERNAL_ERROR` | Server error |

## Status Codes

- `200 OK`: Successful request
- `201 Created`: Resource created successfully
- `400 Bad Request`: Invalid request data
- `401 Unauthorized`: Authentication required or failed
- `403 Forbidden`: Insufficient permissions
- `404 Not Found`: Resource not found
- `409 Conflict`: Resource conflict (e.g., email exists, sync conflict)
- `423 Locked`: Account locked
- `429 Too Many Requests`: Rate limit exceeded
- `500 Internal Server Error`: Server error

## WebSocket Events (Future)

Real-time sync notifications will be available via WebSocket:

```javascript
const ws = new WebSocket('wss://api.zerovault.com/sync');

ws.on('vault_updated', (data) => {
  console.log('Vault updated on another device:', data);
});
```

## SDKs and Libraries

Official SDKs:
- JavaScript/TypeScript: `@zerovault/js-sdk`
- Python: `zerovault-python`
- Go: `github.com/zerovault/go-sdk`

## Best Practices

1. **Always use HTTPS** in production
2. **Store tokens securely** (HttpOnly cookies or secure storage)
3. **Implement token refresh** before expiration
4. **Handle rate limits** gracefully with exponential backoff
5. **Validate all input** client-side before sending
6. **Never log sensitive data** (passwords, tokens, vault data)
7. **Implement proper error handling**
8. **Use sync tokens** to prevent data loss from conflicts

## Examples

### Client-Side Encryption Flow

```typescript
import { deriveMasterKey, encryptVault } from './crypto';
import api from './api';

async function saveVault(masterPassword: string, vaultData: any) {
  // 1. Get KDF parameters from server
  const profile = await api.getProfile();

  // 2. Derive encryption keys
  const keys = await deriveMasterKey(
    masterPassword,
    profile.kdf_salt
  );

  // 3. Encrypt vault client-side
  const { encrypted_data, iv } = await encryptVault(
    vaultData,
    keys.encryptionKey
  );

  // 4. Compute HMAC
  const data_hash = await computeHMAC(
    encrypted_data,
    keys.authKey
  );

  // 5. Send to server
  await api.updateVault({
    encrypted_data,
    iv,
    data_hash,
  });
}
```

## Support

- Documentation: https://docs.zerovault.com
- API Status: https://status.zerovault.com
- GitHub: https://github.com/yourusername/zerovault
- Email: api@zerovault.com
