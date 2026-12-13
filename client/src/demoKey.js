const storageKey = 'route.googleDemoKey';

export function readDemoKey() {
  try {
    return localStorage.getItem(storageKey)?.trim() || '';
  } catch {
    return '';
  }
}

export function storeDemoKey(key) {
  try {
    if (key) localStorage.setItem(storageKey, key);
    else localStorage.removeItem(storageKey);
  } catch {
    // The entered key can still be used in the current tab.
  }
}
