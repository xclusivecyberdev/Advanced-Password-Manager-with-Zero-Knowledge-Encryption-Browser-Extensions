/**
 * Type definitions for ZeroVault backend
 */

// User types
export interface User {
  id: string;
  email: string;
  email_verified: boolean;
  password_hash: string;
  kdf_salt: string;
  kdf_iterations: number;
  kdf_memory: number;
  kdf_parallelism: number;
  password_hint?: string;
  public_key: string;
  account_revision: number;
  created_at: Date;
  updated_at: Date;
  last_login_at?: Date;
  mfa_enabled: boolean;
  mfa_method?: 'totp' | 'email' | 'sms';
  totp_secret?: string;
  backup_codes?: string[];
  locked_until?: Date;
  failed_login_attempts: number;
  status: 'active' | 'suspended' | 'deleted';
  anonymous_telemetry: boolean;
}

export interface UserPublic {
  id: string;
  email: string;
  email_verified: boolean;
  mfa_enabled: boolean;
  account_revision: number;
  created_at: Date;
  last_login_at?: Date;
}

// Vault types
export interface Vault {
  id: string;
  user_id: string;
  encrypted_data: string;
  encryption_method: string;
  iv: string;
  data_hash: string;
  version: number;
  last_synced_at: Date;
  sync_token?: string;
  created_at: Date;
  updated_at: Date;
}

export interface VaultHistory {
  id: string;
  vault_id: string;
  user_id: string;
  encrypted_data: string;
  iv: string;
  data_hash: string;
  version: number;
  change_description?: string;
  created_at: Date;
  created_by_device_id?: string;
}

// Client-side vault structure (decrypted)
export interface VaultData {
  items: VaultItem[];
  folders: VaultFolder[];
  settings: VaultSettings;
}

export interface VaultItem {
  id: string;
  type: 'password' | 'note' | 'card' | 'identity' | 'document';
  name: string;
  favorite: boolean;
  folder_id?: string;
  tags: string[];
  data: PasswordData | NoteData | CardData | IdentityData | DocumentData;
  metadata: ItemMetadata;
}

export interface ItemMetadata {
  created_at: Date;
  updated_at: Date;
  last_used_at?: Date;
  use_count: number;
  version: number;
}

export interface PasswordData {
  username?: string;
  password: string;
  url?: string;
  notes?: string;
  totp_secret?: string;
  custom_fields?: CustomField[];
  password_history?: PasswordHistoryEntry[];
}

export interface PasswordHistoryEntry {
  password: string;
  changed_at: Date;
}

export interface NoteData {
  content: string;
}

export interface CardData {
  cardholder_name: string;
  card_number: string;
  expiry_month: string;
  expiry_year: string;
  cvv: string;
  pin?: string;
  billing_address?: Address;
}

export interface IdentityData {
  title?: string;
  first_name: string;
  middle_name?: string;
  last_name: string;
  username?: string;
  company?: string;
  email?: string;
  phone?: string;
  address?: Address;
  ssn?: string;
  passport?: string;
  license?: string;
  date_of_birth?: string;
}

export interface DocumentData {
  file_name: string;
  file_type: string;
  file_size: number;
  encrypted_content: string; // Base64 encoded encrypted file
  iv: string;
}

export interface Address {
  street: string;
  city: string;
  state: string;
  postal_code: string;
  country: string;
}

export interface CustomField {
  name: string;
  value: string;
  type: 'text' | 'password' | 'email' | 'url';
}

export interface VaultFolder {
  id: string;
  name: string;
  parent_id?: string;
  created_at: Date;
}

export interface VaultSettings {
  auto_lock_timeout: number; // minutes
  clear_clipboard_timeout: number; // seconds
  password_generator_settings: PasswordGeneratorSettings;
  breach_monitoring_enabled: boolean;
  biometric_unlock_enabled: boolean;
}

export interface PasswordGeneratorSettings {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
  exclude_ambiguous: boolean;
  min_numbers: number;
  min_symbols: number;
}

// Device types
export interface Device {
  id: string;
  user_id: string;
  device_name: string;
  device_type: 'web' | 'extension' | 'mobile' | 'desktop';
  browser?: string;
  os?: string;
  fingerprint: string;
  public_key?: string;
  last_ip?: string;
  last_location?: string;
  trusted: boolean;
  active: boolean;
  first_seen_at: Date;
  last_seen_at: Date;
  last_synced_at?: Date;
}

// Session types
export interface Session {
  id: string;
  user_id: string;
  device_id?: string;
  session_token: string;
  refresh_token?: string;
  ip_address?: string;
  user_agent?: string;
  expires_at: Date;
  refresh_expires_at?: Date;
  active: boolean;
  revoked: boolean;
  revoked_at?: Date;
  created_at: Date;
  last_activity_at: Date;
}

// Share types
export interface Share {
  id: string;
  owner_id: string;
  recipient_id: string;
  item_id: string;
  encrypted_key: string;
  can_view: boolean;
  can_edit: boolean;
  can_reshare: boolean;
  status: 'pending' | 'accepted' | 'rejected' | 'revoked';
  accepted_at?: Date;
  revoked_at?: Date;
  expires_at?: Date;
  created_at: Date;
  updated_at: Date;
}

// Audit log types
export interface AuditLog {
  id: string;
  user_id?: string;
  device_id?: string;
  event_type: string;
  event_status: 'success' | 'failure';
  event_details?: Record<string, any>;
  ip_address?: string;
  user_agent?: string;
  location?: string;
  created_at: Date;
}

// Breach monitoring types
export interface BreachedCredential {
  id: string;
  user_id: string;
  password_hash_prefix: string;
  item_id: string;
  breach_detected: boolean;
  breach_name?: string;
  breach_date?: Date;
  user_notified: boolean;
  user_acknowledged: boolean;
  password_changed: boolean;
  last_checked_at: Date;
  detected_at?: Date;
  notified_at?: Date;
}

// Authentication types
export interface AuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

export interface LoginRequest {
  email: string;
  password_hash: string; // Client sends Argon2 hash
  device_info: DeviceInfo;
  mfa_code?: string;
}

export interface RegisterRequest {
  email: string;
  password_hash: string;
  kdf_salt: string;
  kdf_iterations: number;
  kdf_memory: number;
  kdf_parallelism: number;
  password_hint?: string;
  public_key: string;
  device_info: DeviceInfo;
}

export interface DeviceInfo {
  device_name: string;
  device_type: 'web' | 'extension' | 'mobile' | 'desktop';
  browser?: string;
  os?: string;
  fingerprint: string;
}

// MFA types
export interface MFASetupResponse {
  secret: string;
  qr_code: string;
  backup_codes: string[];
}

export interface MFAVerifyRequest {
  code: string;
}

// Sync types
export interface SyncRequest {
  client_version: number;
  sync_token?: string;
  changes?: VaultChange[];
}

export interface SyncResponse {
  server_version: number;
  sync_token: string;
  changes: VaultChange[];
  conflicts: VaultConflict[];
}

export interface VaultChange {
  type: 'create' | 'update' | 'delete';
  item_id: string;
  data?: any;
  timestamp: Date;
  device_id: string;
}

export interface VaultConflict {
  item_id: string;
  client_version: any;
  server_version: any;
  resolution_strategy: 'client_wins' | 'server_wins' | 'merge' | 'manual';
}

// API Response types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: ApiError;
  timestamp: Date;
}

export interface ApiError {
  code: string;
  message: string;
  details?: any;
}

// Password strength analysis
export interface PasswordStrength {
  score: number; // 0-4
  feedback: string[];
  crack_time_seconds: number;
  crack_time_display: string;
  entropy: number;
}

// Breach check response
export interface BreachCheckResult {
  is_breached: boolean;
  breach_count: number;
  breaches?: BreachInfo[];
}

export interface BreachInfo {
  name: string;
  title: string;
  domain: string;
  breach_date: Date;
  added_date: Date;
  pwn_count: number;
  description: string;
  data_classes: string[];
}

// Export control interface for vault data
export interface VaultExport {
  export_date: Date;
  vault_version: number;
  items: VaultItem[];
  folders: VaultFolder[];
}
