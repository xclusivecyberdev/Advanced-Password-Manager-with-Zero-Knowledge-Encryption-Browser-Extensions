/**
 * Background service worker for ZeroVault extension
 * Handles vault sync, autofill, and security features
 */

// Types
interface VaultItem {
  id: string;
  type: 'password' | 'note' | 'card' | 'identity' | 'document';
  name: string;
  url?: string;
  username?: string;
  password?: string;
  [key: string]: any;
}

interface EncryptedVault {
  encrypted_data: string;
  iv: string;
  data_hash: string;
  version: number;
  sync_token: string;
}

// State management
let decryptedVault: VaultItem[] | null = null;
let encryptionKey: CryptoKey | null = null;
let authKey: CryptoKey | null = null;
let sessionTimeout: number | null = null;
let isLocked = true;

const SESSION_TIMEOUT_MS = 15 * 60 * 1000; // 15 minutes
const API_URL = 'http://localhost:5000/api';

// Initialize extension
chrome.runtime.onInstalled.addListener(() => {
  console.log('ZeroVault extension installed');

  // Create context menu
  chrome.contextMenus.create({
    id: 'zerovault-autofill',
    title: 'Auto-fill with ZeroVault',
    contexts: ['editable'],
  });

  chrome.contextMenus.create({
    id: 'zerovault-generate',
    title: 'Generate Password',
    contexts: ['editable'],
  });

  chrome.contextMenus.create({
    id: 'zerovault-save',
    title: 'Save to ZeroVault',
    contexts: ['editable'],
  });
});

// Context menu handler
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!tab?.id) return;

  switch (info.menuItemId) {
    case 'zerovault-autofill':
      await handleAutofill(tab.id, info.frameId || 0);
      break;
    case 'zerovault-generate':
      await handleGeneratePassword(tab.id, info.frameId || 0);
      break;
    case 'zerovault-save':
      await handleSavePassword(tab.id);
      break;
  }
});

// Command handler (keyboard shortcuts)
chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  switch (command) {
    case 'autofill':
      await handleAutofill(tab.id, 0);
      break;
    case 'generate_password':
      await handleGeneratePassword(tab.id, 0);
      break;
  }
});

// Message handler
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender)
    .then(sendResponse)
    .catch(error => {
      console.error('Message handler error:', error);
      sendResponse({ success: false, error: error.message });
    });
  return true; // Keep channel open for async response
});

async function handleMessage(message: any, sender: chrome.runtime.MessageSender) {
  switch (message.type) {
    case 'UNLOCK_VAULT':
      return await unlockVault(message.masterPassword, message.kdfSalt);

    case 'LOCK_VAULT':
      lockVault();
      return { success: true };

    case 'IS_LOCKED':
      return { isLocked };

    case 'GET_ITEMS_FOR_URL':
      return await getItemsForUrl(message.url);

    case 'SAVE_ITEM':
      return await saveItem(message.item);

    case 'SYNC_VAULT':
      return await syncVault();

    case 'DETECT_FORMS':
      return await detectForms(sender.tab?.id!);

    default:
      throw new Error('Unknown message type');
  }
}

/**
 * Unlock vault with master password
 */
async function unlockVault(masterPassword: string, kdfSalt: string) {
  try {
    // Import crypto functions (assuming they're available)
    const { deriveMasterKey, decryptVault } = await import('./crypto');

    // Derive keys
    const keys = await deriveMasterKey(masterPassword, kdfSalt);
    encryptionKey = keys.encryptionKey;
    authKey = keys.authKey;

    // Fetch encrypted vault from server
    const accessToken = await chrome.storage.local.get('access_token');
    const response = await fetch(`${API_URL}/vault`, {
      headers: {
        'Authorization': `Bearer ${accessToken.access_token}`,
      },
    });

    if (!response.ok) {
      throw new Error('Failed to fetch vault');
    }

    const data = await response.json();
    const encryptedVault = data.data;

    // Decrypt vault
    const vaultData = await decryptVault(
      encryptedVault.encrypted_data,
      encryptedVault.iv,
      encryptionKey
    );

    decryptedVault = vaultData.items;
    isLocked = false;

    // Set auto-lock timer
    resetSessionTimeout();

    return { success: true };
  } catch (error: any) {
    console.error('Unlock error:', error);
    return { success: false, error: error.message };
  }
}

/**
 * Lock vault and clear sensitive data
 */
function lockVault() {
  decryptedVault = null;
  encryptionKey = null;
  authKey = null;
  isLocked = true;

  if (sessionTimeout) {
    clearTimeout(sessionTimeout);
    sessionTimeout = null;
  }

  // Notify all tabs
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach(tab => {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, { type: 'VAULT_LOCKED' });
      }
    });
  });
}

/**
 * Reset session timeout
 */
function resetSessionTimeout() {
  if (sessionTimeout) {
    clearTimeout(sessionTimeout);
  }

  sessionTimeout = window.setTimeout(() => {
    lockVault();
    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'ZeroVault Locked',
      message: 'Your vault has been locked due to inactivity.',
    });
  }, SESSION_TIMEOUT_MS);
}

/**
 * Get vault items matching current URL
 */
async function getItemsForUrl(url: string) {
  if (isLocked || !decryptedVault) {
    return { success: false, error: 'Vault is locked' };
  }

  resetSessionTimeout();

  try {
    const urlObj = new URL(url);
    const domain = urlObj.hostname;

    // Find matching items
    const matches = decryptedVault.filter(item => {
      if (item.type !== 'password') return false;
      if (!item.url) return false;

      try {
        const itemUrl = new URL(item.url);
        return itemUrl.hostname === domain;
      } catch {
        return false;
      }
    });

    return { success: true, items: matches };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Handle autofill
 */
async function handleAutofill(tabId: number, frameId: number) {
  try {
    // Get current tab URL
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url) return;

    // Get matching items
    const result = await getItemsForUrl(tab.url);
    if (!result.success || !result.items || result.items.length === 0) {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: 'No Matches',
        message: 'No credentials found for this site.',
      });
      return;
    }

    // If multiple matches, show selection dialog
    if (result.items.length > 1) {
      // Send message to content script to show selection UI
      await chrome.tabs.sendMessage(tabId, {
        type: 'SHOW_AUTOFILL_SELECTION',
        items: result.items.map(item => ({
          id: item.id,
          name: item.name,
          username: item.username,
        })),
      }, { frameId });
    } else {
      // Auto-fill immediately
      const item = result.items[0];
      await chrome.tabs.sendMessage(tabId, {
        type: 'AUTOFILL_CREDENTIALS',
        username: item.username,
        password: item.password,
      }, { frameId });
    }
  } catch (error) {
    console.error('Autofill error:', error);
  }
}

/**
 * Handle password generation
 */
async function handleGeneratePassword(tabId: number, frameId: number) {
  try {
    // Generate password
    const password = generateSecurePassword({
      length: 16,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });

    // Send to content script
    await chrome.tabs.sendMessage(tabId, {
      type: 'INSERT_PASSWORD',
      password,
    }, { frameId });

    // Copy to clipboard
    await navigator.clipboard.writeText(password);

    chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icons/icon48.png',
      title: 'Password Generated',
      message: 'Password copied to clipboard (will auto-clear in 30s)',
    });

    // Clear clipboard after 30 seconds
    setTimeout(() => {
      navigator.clipboard.writeText('');
    }, 30000);
  } catch (error) {
    console.error('Generate password error:', error);
  }
}

/**
 * Handle saving new password
 */
async function handleSavePassword(tabId: number) {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url) return;

    // Detect forms on page
    const forms = await chrome.tabs.sendMessage(tabId, {
      type: 'DETECT_LOGIN_FORMS',
    });

    if (!forms || forms.length === 0) {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: 'icons/icon48.png',
        title: 'No Forms Found',
        message: 'No login forms detected on this page.',
      });
      return;
    }

    // Open save dialog
    await chrome.tabs.sendMessage(tabId, {
      type: 'SHOW_SAVE_DIALOG',
      url: tab.url,
      forms,
    });
  } catch (error) {
    console.error('Save password error:', error);
  }
}

/**
 * Save vault item
 */
async function saveItem(item: VaultItem) {
  if (isLocked || !decryptedVault || !encryptionKey || !authKey) {
    return { success: false, error: 'Vault is locked' };
  }

  try {
    // Add item to vault
    decryptedVault.push(item);

    // Sync to server
    await syncVault();

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Sync vault to server
 */
async function syncVault() {
  if (!encryptionKey || !authKey || !decryptedVault) {
    return { success: false, error: 'Vault not unlocked' };
  }

  try {
    const { encryptVault, computeHMAC } = await import('./crypto');

    // Encrypt vault
    const encrypted = await encryptVault({ items: decryptedVault }, encryptionKey);

    // Compute HMAC
    const hmac = await computeHMAC(encrypted.encrypted_data, authKey);

    // Send to server
    const accessToken = await chrome.storage.local.get('access_token');
    const response = await fetch(`${API_URL}/vault`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken.access_token}`,
      },
      body: JSON.stringify({
        encrypted_data: encrypted.encrypted_data,
        iv: encrypted.iv,
        data_hash: hmac,
      }),
    });

    if (!response.ok) {
      throw new Error('Failed to sync vault');
    }

    return { success: true };
  } catch (error: any) {
    return { success: false, error: error.message };
  }
}

/**
 * Detect forms on page
 */
async function detectForms(tabId: number) {
  const result = await chrome.tabs.sendMessage(tabId, {
    type: 'DETECT_LOGIN_FORMS',
  });
  return { success: true, forms: result };
}

/**
 * Generate secure password
 */
function generateSecurePassword(options: {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}): string {
  let charset = '';
  if (options.lowercase) charset += 'abcdefghijklmnopqrstuvwxyz';
  if (options.uppercase) charset += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  if (options.numbers) charset += '0123456789';
  if (options.symbols) charset += '!@#$%^&*()_+-=[]{}|;:,.<>?';

  const randomValues = new Uint8Array(options.length);
  crypto.getRandomValues(randomValues);

  let password = '';
  for (let i = 0; i < options.length; i++) {
    password += charset[randomValues[i] % charset.length];
  }

  return password;
}

export {};
