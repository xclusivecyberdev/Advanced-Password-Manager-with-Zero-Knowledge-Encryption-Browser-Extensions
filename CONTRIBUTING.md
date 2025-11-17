# Contributing to ZeroVault

Thank you for your interest in contributing to ZeroVault! This document provides guidelines and instructions for contributing.

## Code of Conduct

- Be respectful and inclusive
- Welcome newcomers
- Focus on constructive feedback
- Respect differing viewpoints
- Accept responsibility for mistakes

## How to Contribute

### Reporting Bugs

**Before submitting a bug report:**
- Check existing issues to avoid duplicates
- Collect information about the bug
- Try to reproduce the issue

**Bug report should include:**
- Clear, descriptive title
- Steps to reproduce
- Expected behavior
- Actual behavior
- Screenshots (if applicable)
- Environment (OS, browser, version)
- Error messages or logs

### Suggesting Features

**Feature requests should include:**
- Clear description of the feature
- Use cases and benefits
- Potential implementation approach
- Mockups or examples (if applicable)

### Security Vulnerabilities

**DO NOT** open public issues for security vulnerabilities.

Instead:
- Email security@zerovault.com
- Include detailed description
- Provide proof of concept (if safe)
- Allow time for fix before disclosure

## Development Setup

### Prerequisites

- Node.js 20+
- PostgreSQL 14+
- Redis 7+
- Git
- Docker & Docker Compose (optional)

### Getting Started

1. **Fork the repository**

2. **Clone your fork**
```bash
git clone https://github.com/YOUR_USERNAME/zerovault.git
cd zerovault
```

3. **Set up environment**
```bash
cp .env.example .env
# Edit .env with your configuration
```

4. **Install dependencies**
```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install

# Extensions
cd ../extensions
npm install
```

5. **Start database**
```bash
docker-compose up -d postgres redis
```

6. **Initialize database**
```bash
cd backend
psql -U postgres -f src/models/database.sql
```

7. **Start development servers**
```bash
# Terminal 1: Backend
cd backend
npm run dev

# Terminal 2: Frontend
cd frontend
npm start

# Terminal 3: Extension (watch mode)
cd extensions
npm run watch:chrome
```

## Development Guidelines

### Code Style

**TypeScript/JavaScript:**
- Use TypeScript for all new code
- Follow ESLint configuration
- Use Prettier for formatting
- Meaningful variable names
- Add JSDoc comments for functions
- Avoid `any` type when possible

**Example:**
```typescript
/**
 * Encrypts vault data using AES-256-GCM
 * @param vaultData - Plaintext vault data
 * @param encryptionKey - AES-256 encryption key
 * @returns Encrypted data and IV
 */
export async function encryptVault(
  vaultData: VaultData,
  encryptionKey: CryptoKey
): Promise<EncryptedVault> {
  // Implementation
}
```

### Commit Messages

Follow [Conventional Commits](https://www.conventionalcommits.org/):

```
<type>(<scope>): <subject>

<body>

<footer>
```

**Types:**
- `feat`: New feature
- `fix`: Bug fix
- `docs`: Documentation
- `style`: Formatting, no code change
- `refactor`: Code change that neither fixes a bug nor adds a feature
- `test`: Adding tests
- `chore`: Build process or auxiliary tool changes

**Example:**
```
feat(crypto): add support for ChaCha20-Poly1305

Implement ChaCha20-Poly1305 as alternative to AES-GCM for
vault encryption. This provides better performance on devices
without AES hardware acceleration.

Closes #123
```

### Branch Naming

- `feature/description` - New features
- `fix/description` - Bug fixes
- `docs/description` - Documentation
- `refactor/description` - Code refactoring
- `test/description` - Test additions

### Pull Request Process

1. **Create a branch**
```bash
git checkout -b feature/your-feature-name
```

2. **Make your changes**
- Write clear, maintainable code
- Add tests for new functionality
- Update documentation

3. **Test your changes**
```bash
# Backend tests
cd backend
npm test

# Frontend tests
cd frontend
npm test

# Lint
npm run lint
```

4. **Commit your changes**
```bash
git add .
git commit -m "feat: add new feature"
```

5. **Push to your fork**
```bash
git push origin feature/your-feature-name
```

6. **Open Pull Request**
- Use a clear, descriptive title
- Reference related issues
- Describe changes in detail
- Include screenshots for UI changes
- Request review from maintainers

### Pull Request Checklist

- [ ] Code follows style guidelines
- [ ] Self-review completed
- [ ] Comments added for complex code
- [ ] Documentation updated
- [ ] No new warnings generated
- [ ] Tests added/updated
- [ ] All tests pass
- [ ] No breaking changes (or documented)
- [ ] Commit messages follow convention

## Testing

### Unit Tests

```bash
# Backend
cd backend
npm test

# Frontend
cd frontend
npm test

# Watch mode
npm run test:watch
```

### Integration Tests

```bash
npm run test:integration
```

### Security Tests

```bash
# Dependency audit
npm audit

# Security scan
npm run scan:security
```

### Manual Testing

- Test in multiple browsers (Chrome, Firefox, Edge)
- Test responsive design
- Test error scenarios
- Test with disabled JavaScript (where applicable)
- Test offline functionality

## Cryptography Changes

⚠️ **Special care required for cryptography code!**

**Before modifying crypto code:**
1. Discuss in an issue first
2. Reference cryptographic standards
3. Include test vectors
4. Get security review from maintainers
5. Add comprehensive tests

**Prohibited:**
- ❌ Implementing custom crypto algorithms
- ❌ Rolling your own crypto
- ❌ Using weak or deprecated algorithms
- ❌ Storing keys in plaintext
- ❌ Using non-cryptographic PRNGs

**Required:**
- ✅ Use standard libraries (Web Crypto API, node crypto)
- ✅ Follow OWASP guidelines
- ✅ Include references to RFCs/standards
- ✅ Add test vectors from official sources
- ✅ Document security assumptions

## Documentation

### Code Documentation

- Add JSDoc comments to all exported functions
- Document parameters, return values, and throws
- Include usage examples for complex functions
- Explain non-obvious logic

### User Documentation

Update documentation for user-facing changes:
- `README.md` - Overview and quick start
- `docs/API.md` - API documentation
- `docs/CRYPTO.md` - Cryptographic design
- `docs/SECURITY.md` - Security & threat model
- `docs/DEPLOYMENT.md` - Deployment guide

## Review Process

1. **Automated checks** must pass:
   - CI/CD pipeline
   - Tests
   - Linting
   - Security scans

2. **Code review** by maintainers:
   - Code quality
   - Test coverage
   - Documentation
   - Security implications

3. **Security review** for sensitive changes:
   - Cryptography changes
   - Authentication/authorization
   - API security

4. **Final approval** and merge

## Community

- **GitHub Discussions**: Ask questions, share ideas
- **Discord**: https://discord.gg/zerovault
- **Twitter**: [@zerovault](https://twitter.com/zerovault)
- **Blog**: https://blog.zerovault.com

## Recognition

Contributors will be:
- Listed in CONTRIBUTORS.md
- Credited in release notes
- Invited to contributor Discord channel
- Featured on website (with permission)

## License

By contributing, you agree that your contributions will be licensed under the MIT License.

## Questions?

- Open a GitHub Discussion
- Email: dev@zerovault.com
- Join our Discord

Thank you for contributing to ZeroVault! 🔒
