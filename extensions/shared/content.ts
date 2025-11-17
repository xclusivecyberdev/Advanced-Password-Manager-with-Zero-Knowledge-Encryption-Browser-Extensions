/**
 * Content script for form detection and autofill
 */

// Detect login forms on page
function detectLoginForms(): Array<{
  form: Element;
  usernameField: HTMLInputElement | null;
  passwordField: HTMLInputElement | null;
}> {
  const forms: Array<{
    form: Element;
    usernameField: HTMLInputElement | null;
    passwordField: HTMLInputElement | null;
  }> = [];

  // Find all forms
  const formElements = document.querySelectorAll('form');

  formElements.forEach(form => {
    const inputs = form.querySelectorAll('input');
    let usernameField: HTMLInputElement | null = null;
    let passwordField: HTMLInputElement | null = null;

    inputs.forEach(input => {
      const type = input.type.toLowerCase();
      const name = input.name.toLowerCase();
      const id = input.id.toLowerCase();
      const autocomplete = input.autocomplete.toLowerCase();

      // Detect password field
      if (type === 'password') {
        passwordField = input;
      }

      // Detect username/email field
      if (
        type === 'email' ||
        type === 'text' && (
          name.includes('user') ||
          name.includes('email') ||
          name.includes('login') ||
          id.includes('user') ||
          id.includes('email') ||
          id.includes('login') ||
          autocomplete.includes('username') ||
          autocomplete.includes('email')
        )
      ) {
        usernameField = input;
      }
    });

    if (passwordField) {
      forms.push({ form, usernameField, passwordField });
    }
  });

  return forms;
}

// Auto-fill credentials
function autofillCredentials(username: string, password: string) {
  const forms = detectLoginForms();

  if (forms.length === 0) {
    return false;
  }

  // Fill first form
  const { usernameField, passwordField } = forms[0];

  if (usernameField) {
    usernameField.value = username;
    usernameField.dispatchEvent(new Event('input', { bubbles: true }));
    usernameField.dispatchEvent(new Event('change', { bubbles: true }));
  }

  if (passwordField) {
    passwordField.value = password;
    passwordField.dispatchEvent(new Event('input', { bubbles: true }));
    passwordField.dispatchEvent(new Event('change', { bubbles: true }));
  }

  return true;
}

// Insert password into focused field
function insertPassword(password: string) {
  const activeElement = document.activeElement as HTMLInputElement;

  if (activeElement && (activeElement.tagName === 'INPUT' || activeElement.tagName === 'TEXTAREA')) {
    activeElement.value = password;
    activeElement.dispatchEvent(new Event('input', { bubbles: true }));
    activeElement.dispatchEvent(new Event('change', { bubbles: true }));
  }
}

// Show autofill selection UI
function showAutofillSelection(items: Array<{ id: string; name: string; username: string }>) {
  // Create overlay
  const overlay = document.createElement('div');
  overlay.id = 'zerovault-overlay';
  overlay.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background: rgba(0, 0, 0, 0.5);
    z-index: 999999;
    display: flex;
    align-items: center;
    justify-content: center;
  `;

  // Create dialog
  const dialog = document.createElement('div');
  dialog.style.cssText = `
    background: white;
    border-radius: 8px;
    padding: 20px;
    max-width: 400px;
    width: 90%;
    box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);
  `;

  dialog.innerHTML = `
    <h3 style="margin: 0 0 16px 0; font-family: sans-serif; font-size: 18px;">
      Select Account
    </h3>
    <div id="zerovault-items"></div>
    <button id="zerovault-cancel" style="
      margin-top: 16px;
      padding: 8px 16px;
      background: #f0f0f0;
      border: none;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
    ">Cancel</button>
  `;

  const itemsContainer = dialog.querySelector('#zerovault-items')!;

  items.forEach(item => {
    const itemElement = document.createElement('div');
    itemElement.style.cssText = `
      padding: 12px;
      border: 1px solid #e0e0e0;
      border-radius: 4px;
      margin-bottom: 8px;
      cursor: pointer;
      font-family: sans-serif;
      transition: background 0.2s;
    `;

    itemElement.innerHTML = `
      <div style="font-weight: 600; font-size: 14px;">${item.name}</div>
      <div style="color: #666; font-size: 12px; margin-top: 4px;">${item.username || 'No username'}</div>
    `;

    itemElement.addEventListener('mouseenter', () => {
      itemElement.style.background = '#f5f5f5';
    });

    itemElement.addEventListener('mouseleave', () => {
      itemElement.style.background = 'white';
    });

    itemElement.addEventListener('click', () => {
      chrome.runtime.sendMessage({
        type: 'AUTOFILL_ITEM',
        itemId: item.id,
      });
      overlay.remove();
    });

    itemsContainer.appendChild(itemElement);
  });

  dialog.querySelector('#zerovault-cancel')!.addEventListener('click', () => {
    overlay.remove();
  });

  overlay.appendChild(dialog);
  document.body.appendChild(overlay);
}

// Message listener
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'DETECT_LOGIN_FORMS':
      const forms = detectLoginForms();
      sendResponse(forms.map(f => ({
        hasUsername: !!f.usernameField,
        hasPassword: !!f.passwordField,
      })));
      break;

    case 'AUTOFILL_CREDENTIALS':
      const success = autofillCredentials(message.username, message.password);
      sendResponse({ success });
      break;

    case 'INSERT_PASSWORD':
      insertPassword(message.password);
      sendResponse({ success: true });
      break;

    case 'SHOW_AUTOFILL_SELECTION':
      showAutofillSelection(message.items);
      sendResponse({ success: true });
      break;

    case 'VAULT_LOCKED':
      // Clear any sensitive data from page
      sendResponse({ success: true });
      break;

    default:
      sendResponse({ success: false, error: 'Unknown message type' });
  }

  return true;
});

// Observe form submissions to offer saving credentials
document.addEventListener('submit', (event) => {
  const form = event.target as HTMLFormElement;
  if (!form || form.tagName !== 'FORM') return;

  const inputs = form.querySelectorAll('input');
  let username = '';
  let password = '';

  inputs.forEach(input => {
    const type = input.type.toLowerCase();
    if (type === 'password') {
      password = input.value;
    } else if (type === 'email' || type === 'text') {
      username = input.value;
    }
  });

  if (password) {
    // Offer to save credentials
    chrome.runtime.sendMessage({
      type: 'OFFER_SAVE',
      url: window.location.href,
      username,
      password,
    });
  }
});

export {};
