// t('key', 'a', 'b') fills {0}, {1} in the message. {0|tab|tabs} becomes "tab" when argument 0 is 1, else "tabs".
export function t(key, ...args) {
  // A message added after the extension was loaded is missing until Chrome reloads it.
  // Show nothing rather than the key; the heading falls back to the extension's name.
  const msg = chrome.i18n.getMessage(key) || (key === 'brand' ? chrome.i18n.getMessage('extName') : '');
  return msg
    .replace(/\{(\d)\|([^{}|]*)\|([^{}|]*)\}/g, (_, i, one, many) => (Number(args[i]) === 1 ? one : many))
    .replace(/\{(\d)\}/g, (_, i) => (args[i] ?? ''));
}

// Fill every element that has data-i18n (text) or data-i18n-title / data-i18n-placeholder.
export function applyI18n(root = document) {
  document.documentElement.lang = chrome.i18n.getUILanguage();
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of root.querySelectorAll('[data-i18n-title]')) el.title = t(el.dataset.i18nTitle);
  for (const el of root.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder);
}
