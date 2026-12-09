import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Auto-cleanup only self-registers when vitest globals are enabled, and they are
// not. Without this, a hook rendered in one test stays mounted — with its timers
// and effects live — for the rest of the file.
afterEach(cleanup);

// jsdom ships no `matchMedia`, and components that pick a layout from the
// viewport call it during render. Report the desktop breakpoint, which is the
// layout the sidebar row tests assert on.
if (typeof window.matchMedia !== 'function') {
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}


// The upstream suite asserts the English copy: it was written against the
// English UI. This app is Chinese by design (an English UI triggers browser
// translation extensions, and those rewrite the DOM and crash React), so the
// suite runs against the English locale and the Chinese UI is covered by its
// own dedicated test.
//
// The language is seeded in the preferences mirror HERE, at setup time, and
// not with i18n.changeLanguage(): changing it later fires the languageChanged
// handler, which writes the preference back and clobbers the preferences that
// other tests seed for themselves.
try {
  const raw = localStorage.getItem('user-preferences');
  const parsed = raw ? JSON.parse(raw) : {};
  localStorage.setItem('user-preferences', JSON.stringify({ ...parsed, userLanguage: 'en' }));
} catch {
  localStorage.setItem('user-preferences', JSON.stringify({ userLanguage: 'en' }));
}
