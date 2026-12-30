import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('APK UI/UX, Android WebView CSS & Dark Mode Regression Audit', () => {
  it('configures single root scroller, xs breakpoint, dark-mode contrast & light-paper print protection in index.css', () => {
    const css = readProjectFile('src/index.css');

    // Tailwind v4 custom xs breakpoint must be declared so xs:block / xs:inline work
    expect(css).toContain('--breakpoint-xs: 23.75rem;');

    // Single root scroller so sticky headers never detach in Android WebView
    expect(css).toContain('overflow-x: clip;');
    expect(css).not.toMatch(/html\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).not.toMatch(/body\s*\{[^}]*overflow-y:\s*auto/);
    expect(css).toContain('touch-action: manipulation;');

    // Expanded Dark Mode contrast & subtle surface protection
    for (const selector of [
      '.text-slate-600',
      '.text-gray-600',
      '.text-blue-900',
      '.text-indigo-900',
      '.bg-sky-50',
      '.bg-indigo-50',
      '.bg-orange-50',
      '.bg-slate-50\\/50',
    ]) {
      expect(css).toContain(selector);
    }

    // Light-paper protection for printable bilty & adda bill sheets in Dark Mode
    expect(css).toContain('#printable-adda-bill-dom');
    expect(css).toContain('#wmm-printable-bilty');
    expect(css).toContain('#printable-bilty-dom');
    expect(css).toContain('html.dark #printable-adda-bill-dom .border-slate-200');
    expect(css).toContain('html.dark #wmm-printable-bilty .border-slate-300');
  });

  it('provides full Tailwind palette RGB fallbacks & nested shadow/ring compat in transform-css-compat.js', () => {
    const compatScript = readProjectFile('scripts/transform-css-compat.js');

    for (const colorKey of [
      "'sky-50':",
      "'orange-50':",
      "'indigo-50':",
      "'teal-500':",
      "'purple-900':",
      "'slate-950':",
      "'blue-950':",
    ]) {
      expect(compatScript).toContain(colorKey);
    }

    expect(compatScript).toContain('(--tw-(?:shadow|ring)-color)');
    expect(compatScript).toContain('currentcolor');
    expect(compatScript).toContain('/gi,');
  });

  it('uses RTL-logical drawer styles, responsive splash, safe-area modals & non-clipping text across main shell', () => {
    const header = readProjectFile('src/components/Header.tsx');
    expect(header).toContain('-end-1');
    expect(header).toContain('border-e ');
    expect(header).toContain('ltr:slide-in-from-left rtl:slide-in-from-right');
    // Theme selector buttons should wrap naturally on narrow phones instead of whitespace-nowrap clipping
    expect(header).toContain('break-words');

    const splash = readProjectFile('src/components/SplashScreen.tsx');
    expect(splash).toContain('h-[100dvh]');
    expect(splash).toContain('max-h-[100dvh]');
    expect(splash).toContain('object-contain');
    expect(splash).toContain('env(safe-area-inset-top,0px)');
    expect(splash).toContain('env(safe-area-inset-bottom,0px)');

    const langModal = readProjectFile('src/components/LanguageSelectionModal.tsx');
    expect(langModal).toContain('max-h-[92dvh] overflow-y-auto');

    const home = readProjectFile('src/components/views/HomeView.tsx');
    expect(home).toContain('showTermsModal');
    expect(home).toContain("onNavigate('privacy')");
    expect(home).toContain('whitespace-nowrap truncate leading-relaxed');

    const appTsx = readProjectFile('src/App.tsx');
    // Single Back: sticky ViewHeader only, no duplicate floating Back overlay.
    expect(appTsx).not.toContain('top-[68px] start-3 sm:start-5');
    expect(appTsx).not.toContain('showFloatingBack');
    expect(appTsx).toContain('bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))]');

    const ledger = readProjectFile('src/components/views/LedgerView.tsx');
    expect(ledger).toContain('bottom-[calc(1.25rem+env(safe-area-inset-bottom,0px))]');
    expect(ledger).toContain('bottom-[calc(5rem+env(safe-area-inset-bottom,0px))]');
  });

  it('prevents bottom border & Nastaliq clipping in OfficialBiltySheet and omits mobile bottom footer nav in MiniMazdaWorkspace', () => {
    const sheet = readProjectFile('src/miniMazda/components/OfficialBiltySheet.tsx');
    expect(sheet).toContain('Math.ceil(SHEET_HEIGHT * activeScale) + (zoomed ? 0 : 2)');
    expect(sheet).toContain('leading-[1.45] text-slate-900');

    const workspace = readProjectFile('src/miniMazda/components/MiniMazdaWorkspace.tsx');
    expect(workspace).not.toContain('aria-label="Mobile Navigation"');
    expect(workspace).not.toContain('hideMobileBottomNav');
    expect(workspace).toContain('ltr:slide-in-from-left rtl:slide-in-from-right');
  });
});
