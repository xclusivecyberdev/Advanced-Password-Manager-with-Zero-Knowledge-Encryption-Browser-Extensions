-- ZeroVault Database Schema
-- PostgreSQL 14+

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Users table
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    email_verified BOOLEAN DEFAULT FALSE,

    -- Authentication (Argon2id hash of master password)
    -- Used ONLY for authentication, NOT for vault decryption
    password_hash TEXT NOT NULL,

    -- Client-side encryption parameters
    -- These are sent to client for key derivation
    kdf_salt TEXT NOT NULL, -- Base64 encoded salt for Argon2id
    kdf_iterations INTEGER DEFAULT 3,
    kdf_memory INTEGER DEFAULT 65536,
    kdf_parallelism INTEGER DEFAULT 4,

    -- Master password hint (never the actual password!)
    password_hint TEXT,

    -- Public key for sharing (RSA-4096)
    public_key TEXT NOT NULL,

    -- Account metadata
    account_revision INTEGER DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_login_at TIMESTAMP,

    -- Security settings
    mfa_enabled BOOLEAN DEFAULT FALSE,
    mfa_method VARCHAR(20), -- 'totp', 'email', 'sms'
    totp_secret TEXT, -- Encrypted with server key
    backup_codes TEXT[], -- Array of hashed backup codes

    -- Account status
    locked_until TIMESTAMP,
    failed_login_attempts INTEGER DEFAULT 0,
    status VARCHAR(20) DEFAULT 'active', -- 'active', 'suspended', 'deleted'

    -- Privacy
    anonymous_telemetry BOOLEAN DEFAULT TRUE,

    CONSTRAINT check_email_format CHECK (email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}$')
);

-- Create index on email for faster lookups
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_status ON users(status);

-- Vaults table (stores encrypted vault data)
CREATE TABLE vaults (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Encrypted vault data (JSON blob)
    -- Contains all passwords, notes, cards, etc. - encrypted client-side
    encrypted_data TEXT NOT NULL,

    -- Encryption metadata (sent to client)
    encryption_method VARCHAR(20) DEFAULT 'AES-256-GCM',
    iv TEXT NOT NULL, -- Initialization vector (base64)

    -- Data integrity (HMAC-SHA256 of encrypted data)
    -- Computed client-side with auth key
    data_hash TEXT NOT NULL,

    -- Versioning
    version INTEGER DEFAULT 1,

    -- Sync metadata
    last_synced_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    sync_token TEXT, -- For conflict resolution

    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_vault_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_vaults_user_id ON vaults(user_id);
CREATE INDEX idx_vaults_updated_at ON vaults(updated_at);

-- Vault history (for versioning and rollback)
CREATE TABLE vault_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    vault_id UUID NOT NULL REFERENCES vaults(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Historical encrypted data
    encrypted_data TEXT NOT NULL,
    iv TEXT NOT NULL,
    data_hash TEXT NOT NULL,

    -- Version info
    version INTEGER NOT NULL,
    change_description TEXT,

    -- Metadata
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_by_device_id UUID,

    CONSTRAINT fk_vault_history_vault FOREIGN KEY (vault_id) REFERENCES vaults(id),
    CONSTRAINT fk_vault_history_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_vault_history_vault_id ON vault_history(vault_id);
CREATE INDEX idx_vault_history_created_at ON vault_history(created_at);

-- Devices table (for multi-device sync)
CREATE TABLE devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Device information
    device_name VARCHAR(255) NOT NULL,
    device_type VARCHAR(50) NOT NULL, -- 'web', 'extension', 'mobile', 'desktop'
    browser VARCHAR(100), -- 'Chrome', 'Firefox', 'Safari', etc.
    os VARCHAR(100),

    -- Device fingerprint (for detection)
    fingerprint TEXT NOT NULL,

    -- Security
    public_key TEXT, -- Device-specific public key
    last_ip VARCHAR(45), -- IPv4 or IPv6
    last_location TEXT, -- City, Country

    -- Status
    trusted BOOLEAN DEFAULT FALSE,
    active BOOLEAN DEFAULT TRUE,

    -- Timestamps
    first_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_synced_at TIMESTAMP,

    CONSTRAINT fk_device_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_devices_user_id ON devices(user_id);
CREATE INDEX idx_devices_active ON devices(active);

-- Sessions table
CREATE TABLE sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id UUID REFERENCES devices(id) ON DELETE CASCADE,

    -- Session data
    session_token TEXT UNIQUE NOT NULL,
    refresh_token TEXT UNIQUE,

    -- Security
    ip_address VARCHAR(45),
    user_agent TEXT,

    -- Expiry
    expires_at TIMESTAMP NOT NULL,
    refresh_expires_at TIMESTAMP,

    -- Status
    active BOOLEAN DEFAULT TRUE,
    revoked BOOLEAN DEFAULT FALSE,
    revoked_at TIMESTAMP,

    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    last_activity_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_session_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT fk_session_device FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE INDEX idx_sessions_user_id ON sessions(user_id);
CREATE INDEX idx_sessions_session_token ON sessions(session_token);
CREATE INDEX idx_sessions_expires_at ON sessions(expires_at);
CREATE INDEX idx_sessions_active ON sessions(active);

-- Sharing table (for sharing vault items)
CREATE TABLE shares (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

    -- Owner and recipient
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    recipient_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- Shared item reference (stored in vault as item ID)
    item_id UUID NOT NULL, -- Reference to item in vault JSON

    -- Encrypted symmetric key (encrypted with recipient's public key)
    -- The symmetric key is used to encrypt the shared item
    encrypted_key TEXT NOT NULL,

    -- Permissions
    can_view BOOLEAN DEFAULT TRUE,
    can_edit BOOLEAN DEFAULT FALSE,
    can_reshare BOOLEAN DEFAULT FALSE,

    -- Status
    status VARCHAR(20) DEFAULT 'pending', -- 'pending', 'accepted', 'rejected', 'revoked'
    accepted_at TIMESTAMP,
    revoked_at TIMESTAMP,

    -- Expiry (optional)
    expires_at TIMESTAMP,

    -- Timestamps
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_share_owner FOREIGN KEY (owner_id) REFERENCES users(id),
    CONSTRAINT fk_share_recipient FOREIGN KEY (recipient_id) REFERENCES users(id),
    CONSTRAINT check_different_users CHECK (owner_id != recipient_id)
);

CREATE INDEX idx_shares_owner_id ON shares(owner_id);
CREATE INDEX idx_shares_recipient_id ON shares(recipient_id);
CREATE INDEX idx_shares_status ON shares(status);

-- Audit log (for security events)
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    device_id UUID REFERENCES devices(id) ON DELETE SET NULL,

    -- Event details
    event_type VARCHAR(50) NOT NULL, -- 'login', 'logout', 'vault_update', 'share_create', etc.
    event_status VARCHAR(20) NOT NULL, -- 'success', 'failure'
    event_details JSONB,

    -- Security context
    ip_address VARCHAR(45),
    user_agent TEXT,
    location TEXT,

    -- Timestamp
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id),
    CONSTRAINT fk_audit_device FOREIGN KEY (device_id) REFERENCES devices(id)
);

CREATE INDEX idx_audit_logs_user_id ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_event_type ON audit_logs(event_type);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at);

-- Breach monitoring (compromised passwords)
CREATE TABLE breached_credentials (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

    -- We store SHA-1 hash of password (k-anonymity with HIBP)
    password_hash_prefix VARCHAR(5) NOT NULL, -- First 5 chars of SHA-1

    -- Item reference
    item_id UUID NOT NULL, -- Reference to vault item

    -- Breach info
    breach_detected BOOLEAN DEFAULT FALSE,
    breach_name TEXT,
    breach_date DATE,

    -- Status
    user_notified BOOLEAN DEFAULT FALSE,
    user_acknowledged BOOLEAN DEFAULT FALSE,
    password_changed BOOLEAN DEFAULT FALSE,

    -- Timestamps
    last_checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    detected_at TIMESTAMP,
    notified_at TIMESTAMP,

    CONSTRAINT fk_breach_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_breached_credentials_user_id ON breached_credentials(user_id);
CREATE INDEX idx_breached_credentials_detected ON breached_credentials(breach_detected);

-- Email verification tokens
CREATE TABLE email_verification_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_email_verification_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_email_verification_token ON email_verification_tokens(token);
CREATE INDEX idx_email_verification_expires ON email_verification_tokens(expires_at);

-- Password reset tokens
CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    used BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_password_reset_user FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX idx_password_reset_token ON password_reset_tokens(token);
CREATE INDEX idx_password_reset_expires ON password_reset_tokens(expires_at);

-- Triggers for updating timestamps
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ language 'plpgsql';

CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_vaults_updated_at BEFORE UPDATE ON vaults
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_shares_updated_at BEFORE UPDATE ON shares
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Function to clean up expired sessions
CREATE OR REPLACE FUNCTION cleanup_expired_sessions()
RETURNS void AS $$
BEGIN
    UPDATE sessions
    SET active = FALSE, revoked = TRUE, revoked_at = CURRENT_TIMESTAMP
    WHERE expires_at < CURRENT_TIMESTAMP AND active = TRUE;
END;
$$ LANGUAGE plpgsql;

-- Function to increment vault version
CREATE OR REPLACE FUNCTION increment_vault_version()
RETURNS TRIGGER AS $$
BEGIN
    NEW.version = OLD.version + 1;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_vault_version BEFORE UPDATE ON vaults
    FOR EACH ROW EXECUTE FUNCTION increment_vault_version();

-- Views for common queries
CREATE VIEW active_sessions AS
SELECT
    s.*,
    u.email,
    d.device_name,
    d.device_type
FROM sessions s
JOIN users u ON s.user_id = u.id
LEFT JOIN devices d ON s.device_id = d.id
WHERE s.active = TRUE
  AND s.expires_at > CURRENT_TIMESTAMP
  AND s.revoked = FALSE;

CREATE VIEW user_security_overview AS
SELECT
    u.id,
    u.email,
    u.mfa_enabled,
    u.last_login_at,
    COUNT(DISTINCT d.id) as device_count,
    COUNT(DISTINCT s.id) as active_session_count,
    COUNT(DISTINCT bc.id) FILTER (WHERE bc.breach_detected = TRUE) as breached_password_count
FROM users u
LEFT JOIN devices d ON u.id = d.user_id AND d.active = TRUE
LEFT JOIN sessions s ON u.id = s.user_id AND s.active = TRUE
LEFT JOIN breached_credentials bc ON u.id = bc.user_id
WHERE u.status = 'active'
GROUP BY u.id, u.email, u.mfa_enabled, u.last_login_at;

-- Sample data for development (REMOVE IN PRODUCTION!)
-- This is just for testing purposes
COMMENT ON TABLE users IS 'User accounts with authentication and encryption metadata';
COMMENT ON TABLE vaults IS 'Encrypted vault data - server cannot decrypt';
COMMENT ON TABLE devices IS 'Registered devices for multi-device sync';
COMMENT ON TABLE sessions IS 'Active user sessions with JWT tokens';
COMMENT ON TABLE shares IS 'Shared vault items between users';
COMMENT ON TABLE audit_logs IS 'Security audit trail';
COMMENT ON TABLE breached_credentials IS 'Password breach monitoring';
