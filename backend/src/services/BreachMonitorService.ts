/**
 * Breach monitoring service using HaveIBeenPwned API
 * Uses k-anonymity to protect passwords
 */

import axios from 'axios';
import crypto from 'crypto';

const HIBP_API_URL = 'https://api.pwnedpasswords.com/range';
const HIBP_BREACH_API_URL = 'https://haveibeenpwned.com/api/v3';

export class BreachMonitorService {
  /**
   * Check if password has been breached using k-anonymity
   * Only sends first 5 characters of SHA-1 hash to HIBP
   */
  static async checkPassword(password: string): Promise<{
    is_breached: boolean;
    breach_count: number;
  }> {
    try {
      // Generate SHA-1 hash of password
      const hash = crypto
        .createHash('sha1')
        .update(password)
        .digest('hex')
        .toUpperCase();

      // Split hash into prefix (first 5 chars) and suffix
      const prefix = hash.substring(0, 5);
      const suffix = hash.substring(5);

      // Query HIBP API with prefix only (k-anonymity)
      const response = await axios.get(`${HIBP_API_URL}/${prefix}`, {
        headers: {
          'User-Agent': 'ZeroVault-Password-Manager',
        },
      });

      // Parse response to find our suffix
      const hashes = response.data.split('\n');
      for (const line of hashes) {
        const [hashSuffix, count] = line.split(':');
        if (hashSuffix === suffix) {
          return {
            is_breached: true,
            breach_count: parseInt(count.trim()),
          };
        }
      }

      return {
        is_breached: false,
        breach_count: 0,
      };
    } catch (error) {
      console.error('Password breach check error:', error);
      // Don't fail on API errors
      return {
        is_breached: false,
        breach_count: 0,
      };
    }
  }

  /**
   * Check if email has been in a breach
   * Requires HIBP API key for this endpoint
   */
  static async checkEmail(
    email: string,
    apiKey?: string
  ): Promise<Array<{
    name: string;
    title: string;
    domain: string;
    breach_date: Date;
    pwn_count: number;
    description: string;
    data_classes: string[];
  }>> {
    try {
      if (!apiKey) {
        console.warn('HIBP API key not configured for email breach checks');
        return [];
      }

      const response = await axios.get(
        `${HIBP_BREACH_API_URL}/breachedaccount/${encodeURIComponent(email)}`,
        {
          headers: {
            'hibp-api-key': apiKey,
            'User-Agent': 'ZeroVault-Password-Manager',
          },
        }
      );

      return response.data.map((breach: any) => ({
        name: breach.Name,
        title: breach.Title,
        domain: breach.Domain,
        breach_date: new Date(breach.BreachDate),
        pwn_count: breach.PwnCount,
        description: breach.Description,
        data_classes: breach.DataClasses,
      }));
    } catch (error: any) {
      if (error.response?.status === 404) {
        // No breaches found - this is good!
        return [];
      }
      console.error('Email breach check error:', error);
      return [];
    }
  }

  /**
   * Analyze password strength
   */
  static analyzePasswordStrength(password: string): {
    score: number; // 0-4
    feedback: string[];
    entropy: number;
    crack_time_seconds: number;
    crack_time_display: string;
  } {
    let score = 0;
    const feedback: string[] = [];

    // Calculate entropy
    let charsetSize = 0;
    if (/[a-z]/.test(password)) charsetSize += 26;
    if (/[A-Z]/.test(password)) charsetSize += 26;
    if (/[0-9]/.test(password)) charsetSize += 10;
    if (/[^a-zA-Z0-9]/.test(password)) charsetSize += 32;

    const entropy = password.length * Math.log2(charsetSize);

    // Length check
    if (password.length < 8) {
      feedback.push('Password is too short (minimum 8 characters)');
    } else if (password.length < 12) {
      feedback.push('Password could be longer (recommended 12+ characters)');
      score += 1;
    } else if (password.length >= 16) {
      score += 2;
    } else {
      score += 1;
    }

    // Complexity checks
    if (!/[a-z]/.test(password)) {
      feedback.push('Add lowercase letters');
    } else {
      score += 0.5;
    }

    if (!/[A-Z]/.test(password)) {
      feedback.push('Add uppercase letters');
    } else {
      score += 0.5;
    }

    if (!/[0-9]/.test(password)) {
      feedback.push('Add numbers');
    } else {
      score += 0.5;
    }

    if (!/[^a-zA-Z0-9]/.test(password)) {
      feedback.push('Add symbols');
    } else {
      score += 0.5;
    }

    // Common patterns
    if (/(.)\1{2,}/.test(password)) {
      feedback.push('Avoid repeated characters');
      score -= 1;
    }

    if (/^[0-9]+$/.test(password)) {
      feedback.push('Avoid using only numbers');
      score -= 1;
    }

    if (/123|abc|password|qwerty/i.test(password)) {
      feedback.push('Avoid common patterns');
      score -= 1;
    }

    // Normalize score to 0-4
    score = Math.max(0, Math.min(4, Math.floor(score)));

    // Estimate crack time (assuming 10 billion guesses per second)
    const guessesPerSecond = 10_000_000_000;
    const possibleCombinations = Math.pow(charsetSize, password.length);
    const crackTimeSeconds = possibleCombinations / (2 * guessesPerSecond);

    let crackTimeDisplay: string;
    if (crackTimeSeconds < 1) {
      crackTimeDisplay = 'Instant';
    } else if (crackTimeSeconds < 60) {
      crackTimeDisplay = `${Math.ceil(crackTimeSeconds)} seconds`;
    } else if (crackTimeSeconds < 3600) {
      crackTimeDisplay = `${Math.ceil(crackTimeSeconds / 60)} minutes`;
    } else if (crackTimeSeconds < 86400) {
      crackTimeDisplay = `${Math.ceil(crackTimeSeconds / 3600)} hours`;
    } else if (crackTimeSeconds < 31536000) {
      crackTimeDisplay = `${Math.ceil(crackTimeSeconds / 86400)} days`;
    } else if (crackTimeSeconds < 31536000 * 100) {
      crackTimeDisplay = `${Math.ceil(crackTimeSeconds / 31536000)} years`;
    } else {
      crackTimeDisplay = 'Centuries';
    }

    if (feedback.length === 0) {
      feedback.push('Strong password!');
    }

    return {
      score,
      feedback,
      entropy,
      crack_time_seconds: crackTimeSeconds,
      crack_time_display: crackTimeDisplay,
    };
  }

  /**
   * Generate secure password
   */
  static generatePassword(options: {
    length?: number;
    uppercase?: boolean;
    lowercase?: boolean;
    numbers?: boolean;
    symbols?: boolean;
    exclude_ambiguous?: boolean;
  } = {}): string {
    const {
      length = 16,
      uppercase = true,
      lowercase = true,
      numbers = true,
      symbols = true,
      exclude_ambiguous = false,
    } = options;

    let charset = '';
    if (lowercase) charset += exclude_ambiguous ? 'abcdefghjkmnpqrstuvwxyz' : 'abcdefghijklmnopqrstuvwxyz';
    if (uppercase) charset += exclude_ambiguous ? 'ABCDEFGHJKLMNPQRSTUVWXYZ' : 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (numbers) charset += exclude_ambiguous ? '23456789' : '0123456789';
    if (symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';

    if (charset.length === 0) {
      throw new Error('At least one character type must be selected');
    }

    // Use crypto.randomBytes for cryptographic randomness
    const randomBytes = crypto.randomBytes(length);
    let password = '';

    for (let i = 0; i < length; i++) {
      password += charset[randomBytes[i] % charset.length];
    }

    return password;
  }
}
