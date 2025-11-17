/**
 * API client for ZeroVault backend
 */

import axios, { AxiosInstance } from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:5000/api';

class APIClient {
  private client: AxiosInstance;
  private accessToken: string | null = null;

  constructor() {
    this.client = axios.create({
      baseURL: API_URL,
      headers: {
        'Content-Type': 'application/json',
      },
    });

    // Request interceptor to add auth token
    this.client.interceptors.request.use((config) => {
      if (this.accessToken) {
        config.headers.Authorization = `Bearer ${this.accessToken}`;
      }
      return config;
    });

    // Response interceptor for error handling
    this.client.interceptors.response.use(
      (response) => response,
      async (error) => {
        if (error.response?.status === 401) {
          // Token expired, try to refresh
          const refreshed = await this.refreshToken();
          if (refreshed) {
            // Retry original request
            return this.client(error.config);
          } else {
            // Logout user
            this.logout();
          }
        }
        return Promise.reject(error);
      }
    );
  }

  setAccessToken(token: string): void {
    this.accessToken = token;
    localStorage.setItem('access_token', token);
  }

  getAccessToken(): string | null {
    return this.accessToken || localStorage.getItem('access_token');
  }

  // Authentication
  async register(data: {
    email: string;
    password_hash: string;
    kdf_salt: string;
    kdf_iterations: number;
    kdf_memory: number;
    kdf_parallelism: number;
    password_hint?: string;
    public_key: string;
    device_info: any;
  }) {
    const response = await this.client.post('/auth/register', data);
    if (response.data.success) {
      this.setAccessToken(response.data.data.tokens.access_token);
      localStorage.setItem('refresh_token', response.data.data.tokens.refresh_token);
    }
    return response.data;
  }

  async login(data: {
    email: string;
    password_hash: string;
    device_info: any;
    mfa_code?: string;
  }) {
    const response = await this.client.post('/auth/login', data);
    if (response.data.success && response.data.data.tokens) {
      this.setAccessToken(response.data.data.tokens.access_token);
      localStorage.setItem('refresh_token', response.data.data.tokens.refresh_token);
    }
    return response.data;
  }

  async logout() {
    try {
      await this.client.post('/auth/logout');
    } catch (error) {
      console.error('Logout error:', error);
    }
    this.accessToken = null;
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    sessionStorage.clear();
  }

  async refreshToken() {
    try {
      const refreshToken = localStorage.getItem('refresh_token');
      if (!refreshToken) return false;

      const response = await this.client.post('/auth/refresh', {
        refresh_token: refreshToken,
      });

      if (response.data.success) {
        this.setAccessToken(response.data.data.tokens.access_token);
        localStorage.setItem('refresh_token', response.data.data.tokens.refresh_token);
        return true;
      }
    } catch (error) {
      return false;
    }
    return false;
  }

  // Vault operations
  async getVault() {
    const response = await this.client.get('/vault');
    return response.data;
  }

  async updateVault(data: {
    encrypted_data: string;
    iv: string;
    data_hash: string;
    sync_token?: string;
  }) {
    const response = await this.client.put('/vault', data);
    return response.data;
  }

  async getVaultHistory(limit: number = 50) {
    const response = await this.client.get(`/vault/history?limit=${limit}`);
    return response.data;
  }

  async rollbackVault(version: number) {
    const response = await this.client.post('/vault/rollback', { version });
    return response.data;
  }

  async getSyncInfo() {
    const response = await this.client.get('/vault/sync-info');
    return response.data;
  }

  async exportVault() {
    const response = await this.client.get('/vault/export');
    return response.data;
  }

  // Password utilities
  async checkPasswordBreach(password: string) {
    const response = await this.client.post('/password/check-breach', { password });
    return response.data;
  }

  async analyzePassword(password: string) {
    const response = await this.client.post('/password/analyze', { password });
    return response.data;
  }

  async generatePassword(options: any) {
    const response = await this.client.post('/password/generate', options);
    return response.data;
  }

  // User profile
  async getProfile() {
    const response = await this.client.get('/user/profile');
    return response.data;
  }

  // Devices
  async getDevices() {
    const response = await this.client.get('/devices');
    return response.data;
  }

  async removeDevice(deviceId: string) {
    const response = await this.client.delete(`/devices/${deviceId}`);
    return response.data;
  }
}

export const api = new APIClient();
export default api;
