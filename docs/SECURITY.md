# ZeroVault Security & Threat Model

## Security Architecture

ZeroVault implements a **zero-knowledge** architecture where:
- Server never has access to unencrypted vault data
- Server never has access to encryption keys
- All encryption/decryption happens client-side
- Server can only store and sync encrypted blobs

## Trust Model

### What We Trust

✅ **Client Device**: We trust the user's device is not compromised
✅ **Browser/Extension**: We trust the browser runtime and Web Crypto API
✅ **User's Master Password**: We trust the user keeps their master password secure
✅ **Cryptographic Primitives**: We trust Argon2id, AES-256-GCM, HMAC-SHA256

### What We DON'T Trust

❌ **Server**: Server is untrusted - assumed to be compromised
❌ **Network**: Network is untrusted - assumed to be monitored
❌ **Database**: Database is untrusted - assumed to be breached
❌ **Administrators**: Admins are untrusted - cannot access user data
❌ **Cloud Provider**: Infrastructure provider is untrusted

## Threat Model

### Threat Actors

1. **External Attackers**
   - Goal: Steal passwords, user data
   - Capabilities: Network access, phishing, malware
   - Sophistication: Low to High

2. **Server Compromise**
   - Goal: Access all user vaults
   - Capabilities: Full database access, server control
   - Sophistication: High

3. **Insider Threats**
   - Goal: Access specific user data
   - Capabilities: Database access, logs, admin tools
   - Sophistication: Medium to High

4. **Nation-State Actors**
   - Goal: Mass surveillance, targeted attacks
   - Capabilities: Advanced persistent threats, zero-days
   - Sophistication: Very High

5. **Malicious Users**
   - Goal: Abuse service, steal from other users
   - Capabilities: Account creation, API access
   - Sophistication: Low to Medium

## Attack Scenarios & Defenses

### 1. Server Compromise

**Scenario**: Attacker gains full access to server and database

**Attacker Can**:
- ✅ Access encrypted vault blobs
- ✅ Read user metadata (emails, last login, etc.)
- ✅ See vault sync timestamps
- ✅ View device information

**Attacker CANNOT**:
- ❌ Decrypt any vault data (no encryption keys)
- ❌ Recover master passwords (Argon2id hashed)
- ❌ Forge HMAC signatures (no auth keys)
- ❌ Decrypt shared items (no private keys)

**Defense**:
- Zero-knowledge architecture
- Client-side encryption
- Argon2id password hashing
- No keys stored on server

**Impact**: HIGH (privacy preserved, but metadata exposed)

### 2. Database Breach

**Scenario**: Attacker dumps entire database

**Attacker Can**:
- ✅ Enumerate all users
- ✅ Identify active users
- ✅ See encrypted vaults

**Attacker CANNOT**:
- ❌ Decrypt vaults
- ❌ Brute force master passwords (Argon2id too expensive)
- ❌ Use rainbow tables (unique salts per user)

**Defense**:
- Encryption at rest
- Unique salts per user
- Argon2id parameters prevent brute force
- Separate infrastructure for sensitive operations

**Impact**: MEDIUM (privacy preserved, but user enumeration possible)

### 3. Man-in-the-Middle (MITM)

**Scenario**: Attacker intercepts network traffic

**Attacker Can**:
- ✅ See encrypted vault blobs in transit
- ✅ See API endpoints being called

**Attacker CANNOT**:
- ❌ Decrypt TLS traffic (assuming no cert compromise)
- ❌ Decrypt vault data (encrypted end-to-end)
- ❌ Modify data without detection (HMAC verification)

**Defense**:
- TLS 1.3 required
- Certificate pinning (optional)
- End-to-end encryption
- HMAC integrity checks

**Impact**: LOW (with proper TLS)

### 4. Phishing Attack

**Scenario**: Attacker tricks user into entering master password on fake site

**Attacker Can**:
- ✅ Capture master password
- ✅ Log into user's account
- ✅ Access vault data

**Defense**:
- Browser extension validates domain
- Visual indicators in extension
- User education
- Security keys/biometric unlock
- Monitor for suspicious logins

**Impact**: CRITICAL (if successful)

**Mitigation**:
- Cannot be fully prevented
- User training critical
- Extension provides domain verification
- Multi-factor authentication helps

### 5. Client-Side Malware

**Scenario**: Keylogger or screen capture malware on user's device

**Attacker Can**:
- ✅ Capture master password as typed
- ✅ Capture decrypted vault contents
- ✅ Steal session tokens

**Defense**:
- Cannot fully prevent (outside our control)
- Auto-lock on inactivity
- Clipboard clearing
- Session timeouts
- Biometric unlock (reduces typing)

**Impact**: CRITICAL (if device compromised)

**Out of Scope**: Client-side malware protection is the OS/antivirus responsibility

### 6. Brute Force Attack

**Scenario**: Attacker attempts to guess passwords

**Attacker Can**:
- ✅ Try password combinations

**Attacker CANNOT**:
- ❌ Efficiently brute force (Argon2id parameters)
- ❌ Parallelize easily (memory-hard)
- ❌ Use rainbow tables (unique salts)

**Defense**:
- Argon2id with 64 MB memory, 3 iterations
- Rate limiting on login endpoint (5 attempts per 15 min)
- Account lockout after failures
- Captcha on repeated failures

**Cost Estimate** (with 64 MB, 3 iterations):
- 8 characters: ~1 year with GPU cluster
- 12 characters: ~10,000 years
- 16 characters: ~10^15 years

**Impact**: LOW (for strong passwords)

### 7. Social Engineering

**Scenario**: Attacker tricks support or user into revealing information

**Attacker Can**:
- ✅ Potentially reset account
- ✅ Gain access to metadata

**Attacker CANNOT**:
- ❌ Recover vault data (support doesn't have keys)
- ❌ Reset master password without user action

**Defense**:
- No master password recovery (by design)
- Support cannot access vaults
- Account recovery requires emergency kit
- Security questions avoided (weak security)

**Impact**: MEDIUM

### 8. XSS (Cross-Site Scripting)

**Scenario**: Attacker injects malicious script into web app

**Attacker Can**:
- ✅ Steal session tokens
- ✅ Access decrypted vault (if unlocked)
- ✅ Exfiltrate data

**Defense**:
- Content Security Policy (CSP)
- Input sanitization (DOMPurify)
- HTTPOnly cookies
- Vault auto-locks
- No inline scripts
- No eval() or dangerous APIs

**Impact**: HIGH (if unlocked), LOW (if locked)

### 9. CSRF (Cross-Site Request Forgery)

**Scenario**: Attacker tricks user's browser into making requests

**Attacker Can**:
- ✅ Potentially trigger actions

**Attacker CANNOT**:
- ❌ Bypass SameSite cookies
- ❌ Access vault data (no response to attacker)

**Defense**:
- SameSite=Strict cookies
- CSRF tokens
- Origin validation
- Token-based authentication

**Impact**: LOW

### 10. Password Reuse

**Scenario**: User reuses master password on other sites, one gets breached

**Attacker Can**:
- ✅ Try credentials on ZeroVault

**Defense**:
- Rate limiting prevents rapid attempts
- Account lockout
- Breach monitoring warns users
- MFA adds second factor

**Impact**: MEDIUM

**Mitigation**:
- User education critical
- Encourage unique master password
- MFA strongly recommended

### 11. Backup/Recovery Vulnerability

**Scenario**: Attacker gains access to user's backup

**Attacker Can**:
- ✅ Access encrypted export

**Attacker CANNOT**:
- ❌ Decrypt without master password

**Defense**:
- Exports are encrypted
- Require master password to decrypt
- Emergency kits should be stored securely

**Impact**: LOW (with strong master password)

### 12. Shared Item Attack

**Scenario**: Malicious user shares compromised item

**Attacker Can**:
- ✅ Share item with recipient

**Attacker CANNOT**:
- ❌ Access recipient's full vault
- ❌ Modify other items
- ❌ Persist access after revocation

**Defense**:
- Sharing uses asymmetric encryption
- Per-item encryption keys
- Revocation immediately blocks access
- Audit logs track shares

**Impact**: LOW

### 13. Timing Attack

**Scenario**: Attacker uses timing differences to infer secrets

**Attacker Can**:
- ✅ Measure response times

**Attacker CANNOT**:
- ❌ Extract useful information (constant-time comparisons)

**Defense**:
- Constant-time HMAC verification
- Argon2id resistant to side-channels
- No early returns in crypto code

**Impact**: VERY LOW

### 14. Memory Dump Attack

**Scenario**: Attacker dumps browser/extension memory

**Attacker Can**:
- ✅ Extract decrypted vault (if unlocked)
- ✅ Steal encryption keys

**Defense**:
- Auto-lock on inactivity
- Memory cleared on lock
- Keys marked as non-extractable (where possible)

**Impact**: HIGH (if unlocked), VERY LOW (if locked)

## Security Boundaries

### What We Protect

✅ **Confidentiality**: Vault contents hidden from server and attackers
✅ **Integrity**: Tampering detected via HMAC
✅ **Authentication**: User identity verified
✅ **Availability**: Sync and backup preserve access

### What We DON'T Protect

❌ **Metadata**: Server knows user exists, when they sync, device count
❌ **Traffic Analysis**: Server sees when vault is accessed
❌ **Client Security**: Cannot prevent keyloggers, screen capture
❌ **Physical Access**: Cannot prevent attacks on unlocked device

## Security Best Practices for Users

1. **Strong Master Password**
   - Minimum 12 characters
   - Mix of upper, lower, numbers, symbols
   - Unique (not used elsewhere)
   - Use passphrase (5+ random words)

2. **Enable MFA**
   - TOTP authenticator app (best)
   - Email/SMS as backup
   - Store backup codes securely

3. **Device Security**
   - Keep OS and browser updated
   - Use antivirus software
   - Don't save master password in browser
   - Lock device when away

4. **Network Security**
   - Avoid public WiFi for login
   - Use VPN on untrusted networks
   - Verify HTTPS certificate

5. **Backup & Recovery**
   - Create emergency recovery kit
   - Store offline in secure location
   - Test recovery process
   - Don't email or cloud-store unencrypted

6. **Hygiene**
   - Logout when done
   - Enable auto-lock
   - Review device list regularly
   - Monitor login alerts

## Compliance & Auditing

### Recommended Security Measures

1. **Code Audits**
   - Annual third-party security audit
   - Cryptographic review
   - Penetration testing
   - Bug bounty program

2. **Operational Security**
   - Security training for team
   - Incident response plan
   - Regular vulnerability scanning
   - Dependency updates

3. **Monitoring**
   - Failed login attempts
   - Unusual access patterns
   - API abuse
   - Account anomalies

4. **Transparency**
   - Public security documentation
   - Audit reports published
   - Open source code
   - Security advisory process

### Compliance Standards

- ✅ OWASP Top 10 mitigation
- ✅ NIST Cybersecurity Framework
- ✅ GDPR Article 32 (Security of Processing)
- ✅ CCPA data protection
- ✅ SOC 2 Type II ready

## Incident Response

### In Case of Server Breach

1. **Immediate Actions**:
   - Revoke all sessions
   - Force password resets (users choose)
   - Notify all users
   - Engage security team

2. **Investigation**:
   - Forensic analysis
   - Identify scope
   - Document findings
   - Report to authorities if required

3. **Remediation**:
   - Patch vulnerabilities
   - Rotate secrets
   - Enhanced monitoring
   - Post-mortem report

4. **Communication**:
   - Transparent disclosure
   - Timeline of events
   - Impact assessment
   - Remediation steps

### User Data Protection

Even in worst-case server breach:
- ✅ Vault contents remain encrypted
- ✅ Passwords remain secure
- ✅ Attacker cannot decrypt data
- ❌ Metadata may be exposed (emails, sync times)

## Responsible Disclosure

**Security Contact**: security@zerovault.com

**Process**:
1. Report vulnerability privately
2. We acknowledge within 48 hours
3. We provide timeline for fix
4. Coordinated public disclosure
5. Credit to researcher (if desired)

**Bug Bounty**: Available for verified security issues

**Scope**:
- Authentication bypass
- Encryption weaknesses
- Injection vulnerabilities
- Authorization flaws
- Cryptographic issues

**Out of Scope**:
- Social engineering
- Physical attacks
- DoS attacks
- Brute force (rate-limited)

## Conclusion

ZeroVault's zero-knowledge architecture ensures that even complete server compromise cannot reveal user vault data. The primary security responsibilities are:

1. **Our Responsibility**:
   - Secure infrastructure
   - Proper cryptography implementation
   - Protection against online attacks
   - Timely security updates

2. **User Responsibility**:
   - Strong master password
   - Device security
   - MFA enabled
   - Phishing awareness

By following cryptographic best practices and maintaining a strong security posture, ZeroVault provides industry-leading password security.

## References

- [OWASP Top 10](https://owasp.org/www-project-top-ten/)
- [NIST Cybersecurity Framework](https://www.nist.gov/cyberframework)
- [Web Crypto API](https://www.w3.org/TR/WebCryptoAPI/)
- [Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)
