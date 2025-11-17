# ZeroVault - Zero-Knowledge Password Manager

A production-ready, open-source password manager with zero-knowledge encryption architecture, ensuring that the server can never decrypt or access your stored passwords.

## Features

### Security & Encryption
- **Zero-Knowledge Architecture**: All encryption/decryption happens client-side
- **Argon2id Key Derivation**: Industry-leading password hashing
- **AES-256-GCM Encryption**: Military-grade vault encryption
- **HMAC Integrity**: Tamper detection for all vault data
- **Asymmetric Sharing**: RSA-4096 for secure vault entry sharing
- **Multi-Factor Authentication**: TOTP, Email, and SMS support
- **Breach Monitoring**: Integration with HaveIBeenPwned (k-anonymity)

### Vault Features
- **Multiple Entry Types**: Passwords, Secure Notes, Credit Cards, Documents
- **Smart Organization**: Folders, tags, favorites, and full-text search
- **Password Generator**: Customizable with strength analysis
- **Password Health**: Weak/reused/compromised password detection
- **Entry Versioning**: Complete history with rollback capability
- **Secure Sharing**: Share entries with other users
- **Offline Access**: Full functionality without internet

### Browser Extensions
- **Universal Support**: Chrome, Firefox, and Edge
- **Auto-Fill**: Intelligent form detection and filling
- **Auto-Save**: Automatic password capture
- **Clipboard Protection**: Auto-clear sensitive data
- **Biometric Unlock**: Windows Hello, Touch ID, Face ID
- **Session Timeouts**: Configurable auto-lock

### Sync & Multi-Device
- **Real-Time Sync**: Instant synchronization across devices
- **Conflict Resolution**: Smart merging of concurrent edits
- **Device Management**: View and revoke device access
- **Login Alerts**: Notifications for new device logins

## Architecture

### Zero-Knowledge Design

```
┌─────────────┐                    ┌─────────────┐
│   Client    │                    │   Server    │
│             │                    │             │
│ Master Key  │                    │  Encrypted  │
│    (local)  │◄──────────────────►│    Vault    │
│             │                    │  (opaque)   │
│ AES-256-GCM │                    │             │
└─────────────┘                    └─────────────┘
```

**Key Principles:**
1. Master password never leaves the client
2. Encryption keys derived locally using Argon2id
3. Server stores only encrypted blobs
4. Server cannot decrypt any vault data
5. All crypto operations use Web Crypto API

### Tech Stack

**Backend:**
- Node.js 20+ with TypeScript
- Express.js for REST API
- PostgreSQL for data storage
- Redis for sessions and caching
- Bull for job queues

**Frontend:**
- React 18+ with TypeScript
- Redux Toolkit for state management
- Material-UI components
- Web Crypto API for encryption

**Extensions:**
- WebExtension API (cross-browser)
- Shared TypeScript codebase
- IndexedDB for offline storage

## Quick Start

### Using Docker (Recommended)

```bash
# Clone the repository
git clone https://github.com/yourusername/zerovault.git
cd zerovault

# Start all services
docker-compose up -d

# Access the dashboard
open http://localhost:3000
```

### Manual Setup

**Backend:**
```bash
cd backend
npm install
cp .env.example .env
# Configure your .env file
npm run migrate
npm run dev
```

**Frontend:**
```bash
cd frontend
npm install
cp .env.example .env
npm start
```

**Extensions:**
```bash
cd extensions
npm install
npm run build:chrome
# Load unpacked extension from extensions/chrome/dist
```

## Security

### Cryptographic Operations

**Master Key Derivation:**
```
Master Password + Salt (32 bytes)
         ↓
    Argon2id (t=3, m=65536, p=4)
         ↓
Master Key (256 bits)
         ↓
    HKDF-SHA256
         ↓
    ┌─────────┴──────────┐
    ↓                    ↓
Encryption Key      Auth Key
 (AES-256)         (HMAC-SHA256)
```

**Vault Encryption:**
```
Plaintext Vault JSON
         ↓
AES-256-GCM (IV: 12 bytes)
         ↓
Encrypted Vault + Auth Tag
         ↓
HMAC-SHA256 (with Auth Key)
         ↓
Server Storage
```

### Threat Model

**Protected Against:**
- Server compromise (zero-knowledge)
- Network eavesdropping (TLS + E2EE)
- Brute force attacks (Argon2id)
- Timing attacks (constant-time ops)
- XSS attacks (CSP + sanitization)
- CSRF attacks (SameSite cookies)

**Not Protected Against:**
- Client-side malware/keyloggers
- Compromised browser/OS
- Physical device access
- Weak master passwords

See [SECURITY.md](docs/SECURITY.md) for full threat model.

## Documentation

- [Architecture Overview](docs/ARCHITECTURE.md)
- [Cryptographic Design](docs/CRYPTO.md)
- [API Documentation](docs/API.md)
- [Extension Development](docs/EXTENSIONS.md)
- [Deployment Guide](docs/DEPLOYMENT.md)
- [Security & Threat Model](docs/SECURITY.md)
- [Penetration Testing Guide](docs/PENTESTING.md)

## Development

### Project Structure

```
zerovault/
├── backend/           # Node.js API server
├── frontend/          # React web dashboard
├── extensions/        # Browser extensions
│   ├── chrome/       # Chrome-specific
│   ├── firefox/      # Firefox-specific
│   ├── edge/         # Edge-specific
│   └── shared/       # Shared code
├── docs/             # Documentation
├── docker/           # Docker configurations
└── scripts/          # Utility scripts
```

### Running Tests

```bash
# Backend tests
cd backend
npm test
npm run test:security

# Frontend tests
cd frontend
npm test

# E2E tests
npm run test:e2e
```

### Security Testing

```bash
# Run security audit
npm audit

# Check dependencies
npm run check:deps

# SAST scanning
npm run scan:sast
```

## Contributing

We welcome contributions! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for guidelines.

### Security Issues

**DO NOT** open public issues for security vulnerabilities. Please email security@zerovault.com instead.

## License

MIT License - see [LICENSE](LICENSE) for details.

## Acknowledgments

Inspired by excellent projects like:
- [Bitwarden](https://bitwarden.com/)
- [1Password](https://1password.com/)
- [KeePass](https://keepass.info/)

## Support

- Documentation: https://docs.zerovault.com
- Issues: https://github.com/yourusername/zerovault/issues
- Discord: https://discord.gg/zerovault
