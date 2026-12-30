import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { SyncStatusBadge } from '../components/SyncStatusBadge';
import { PrivacyPolicyView } from '../components/views/PrivacyPolicyView';
import { AboutUsView } from '../components/views/AboutUsView';
import { StepEntryWizard, type WizardStepConfig } from '../miniMazda/components/StepEntryWizard';
import {
  evaluateDoubleBackExit,
  popTabHistory,
  pushTabHistory,
} from '../utils/backNavigation';
import { APP_VERSION } from '../constants/version';

function installMockBrowserGlobals() {
  const store: Record<string, string> = {};
  (globalThis as Record<string, unknown>).localStorage = {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = String(v);
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      Object.keys(store).forEach((k) => delete store[k]);
    },
    key: (i: number) => Object.keys(store)[i] || null,
    get length() {
      return Object.keys(store).length;
    },
  };
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      onLine: true,
      userAgent: 'Vitest',
    },
  });
}

describe('Header Role Sync Status, Sidebar Cleanup, Full-Page Navigation & Mini Mazda Urdu Input', () => {
  beforeEach(() => {
    installMockBrowserGlobals();
  });

  it('renders headerRole SyncStatusBadge in red Offline when signed out and green role when signed in cleanly', () => {
    const offlineEn = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'en',
        userEmail: null,
        isOwnerUser: false,
      })
    );
    expect(offlineEn).toContain('Offline');
    expect(offlineEn).toContain('bg-red-50');
    expect(offlineEn).toContain('bg-red-500');

    const offlineUr = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'ur',
        userEmail: null,
        isOwnerUser: false,
      })
    );
    expect(offlineUr).toContain('آف لائن');

    const ownerEn = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'en',
        userEmail: 'warraichgoods43@gmail.com',
        isOwnerUser: true,
      })
    );
    expect(ownerEn).toContain('Owner');
    expect(ownerEn).toContain('bg-emerald-50');
    expect(ownerEn).toContain('bg-emerald-500');

    const branchUr = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'ur',
        userEmail: 'branch@example.com',
        isOwnerUser: false,
        canManageBranchStaff: true,
      })
    );
    expect(branchUr).toContain('برانچ آنر');
    expect(branchUr).toContain('bg-emerald-50');
  });

  it('keeps headerRole SyncStatusBadge green when signed in (even offline or queued) and turns red only on online sync error or blocked items', () => {
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: false,
        userAgent: 'Vitest',
      },
    });
    const offlineSignedInHtml = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'en',
        userEmail: 'warraichgoods43@gmail.com',
        isOwnerUser: true,
      })
    );
    expect(offlineSignedInHtml).toContain('Owner');
    expect(offlineSignedInHtml).toContain('bg-emerald-50');
    expect(offlineSignedInHtml).toContain('bg-emerald-500');
    expect(offlineSignedInHtml).not.toContain('bg-red-500');

    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        onLine: true,
        userAgent: 'Vitest',
      },
    });
    localStorage.setItem(
      'ah-offline-queue-uid_owner',
      JSON.stringify([{ id: '1', type: 'trip', data: {}, timestamp: '2026-12-16T00:00:00Z' }])
    );
    const queuedSignedInHtml = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'en',
        userEmail: 'warraichgoods43@gmail.com',
        isOwnerUser: true,
      })
    );
    expect(queuedSignedInHtml).toContain('Owner');
    expect(queuedSignedInHtml).toContain('bg-emerald-50');
    expect(queuedSignedInHtml).toContain('bg-emerald-500');

    localStorage.setItem('ah-last-sync-error', 'Permission denied');
    const errorSignedInHtml = renderToStaticMarkup(
      React.createElement(SyncStatusBadge, {
        variant: 'headerRole',
        lang: 'en',
        userEmail: 'warraichgoods43@gmail.com',
        isOwnerUser: true,
      })
    );
    expect(errorSignedInHtml).toContain('Owner');
    expect(errorSignedInHtml).toContain('bg-red-50');
    expect(errorSignedInHtml).toContain('bg-red-500');
  });

  it('verifies cleaned sidebar drawer structure, bell modal controls, and two-line footer in Header.tsx', () => {
    const headerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/Header.tsx'), 'utf8');

    // Cloud Sync status card, Notifications card, Export & Privacy card, native App Version card removed from sidebar
    expect(headerSrc).not.toContain('Export & Privacy');
    expect(headerSrc).not.toContain('ExportPrivacyModal');
    expect(headerSrc).not.toContain('Official App) — Version');
    expect(headerSrc).not.toContain('Cloud Sync & Backup');
    expect(headerSrc).not.toContain('0339-5370443');

    // Header uses SyncStatusBadge headerRole button
    expect(headerSrc).toContain('variant="headerRole"');

    // Compact single-line footer sits inside scrollable container at end of sidebar menu
    expect(headerSrc).toContain('Made with ❤️ For Transporters');
    expect(headerSrc).toContain('v{APP_VERSION}');
    const scrollStartIdx = headerSrc.indexOf('flex-1 overflow-y-auto min-h-0 pb-safe');
    const footerCommentIdx = headerSrc.indexOf('Compact Single-Line Footer at End of Scrollable Sidebar Menu');
    expect(scrollStartIdx).toBeGreaterThan(-1);
    expect(footerCommentIdx).toBeGreaterThan(scrollStartIdx);

    // Bell modal has Settings Gear icon next to Close button and Clear button below header
    const notifsIdx = headerSrc.indexOf('{showNotifs && (');
    const notifsSection = headerSrc.slice(notifsIdx);
    const gearPos = notifsSection.indexOf('<Settings className="w-5 h-5" />');
    const closePos = notifsSection.indexOf('<X className="w-5 h-5" />');
    const clearPos = notifsSection.indexOf('onMarkAllRead');
    expect(gearPos).toBeGreaterThan(-1);
    expect(closePos).toBeGreaterThan(gearPos);
    expect(clearPos).toBeGreaterThan(closePos);

    // Signed-in Google Account card sits at the end of the scrollable sidebar after About Us card
    const aboutIdx = headerSrc.indexOf("onNavigate?.('about')");
    const accountIdx = headerSrc.indexOf('SIGNED-IN GOOGLE ACCOUNT SECTION AT THE END OF SIDEBAR MENU');
    expect(aboutIdx).toBeGreaterThan(-1);
    expect(accountIdx).toBeGreaterThan(aboutIdx);
    expect(footerCommentIdx).toBeGreaterThan(accountIdx);
    expect(APP_VERSION).toBe('1.3.6');

    // Mobile Saved Bilty card keeps amount cleanly separated from wrapping advance/fees row
    const biltyMakerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/miniMazda/components/BiltyMaker.tsx'),
      'utf8'
    );
    expect(biltyMakerSrc).toContain('min-w-0 flex-1 flex flex-wrap items-baseline gap-x-2');
    expect(biltyMakerSrc).toContain('flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-slate-50');
  });

  it('renders decorated PrivacyPolicyView without Clause 9 and with Contact Us navigation CTA', () => {
    const enHtml = renderToStaticMarkup(
      React.createElement(PrivacyPolicyView, {
        lang: 'en',
        onOpenContact: () => {},
      })
    );
    expect(enHtml).toContain('Privacy Policy &amp; Data Security');
    expect(enHtml).toContain('Contact Us');
    expect(enHtml).toContain('retained until deleted manually');
    expect(enHtml.toLowerCase()).toContain('bilty');
    expect(enHtml).not.toContain('9. Contact &amp; Support Details');
    expect(enHtml).not.toContain('0339-5370443');

    const urHtml = renderToStaticMarkup(
      React.createElement(PrivacyPolicyView, {
        lang: 'ur',
        onOpenContact: () => {},
      })
    );
    expect(urHtml).toContain('پرائیویسی پالیسی و ڈیٹا سیکیورٹی');
    expect(urHtml).toContain('رابطہ کریں (Contact Us)');
    expect(urHtml).not.toContain('9. رابطہ');
  });

  it('renders decorated AboutUsView with updated Samundri address, only 0300-5370443, and Play Store declaration', () => {
    const enHtml = renderToStaticMarkup(
      React.createElement(AboutUsView, {
        lang: 'en',
      })
    );
    expect(enHtml).toContain('Okara - Faisalabad Rd, near 466 Chowk, Ashrafabad, Samundri');
    expect(enHtml).toContain('0300-5370443');
    expect(enHtml).not.toContain('0339-5370443');
    expect(enHtml).toContain('warraichgoods.eu.cc');
    expect(enHtml).toContain('Non-Government Entity Declaration');
    expect(enHtml).toContain('NTN: 7779394-1');

    const urHtml = renderToStaticMarkup(
      React.createElement(AboutUsView, {
        lang: 'ur',
      })
    );
    expect(urHtml).toContain('اوکاڑہ - فیصل آباد روڈ، نزد 466 چوک، اشرف آباد، سمندری');
    expect(urHtml).toContain('0300-5370443');
    expect(urHtml).not.toContain('0339-5370443');
    expect(urHtml).toContain('سرکاری عدم الحاق کا اعلان');

    // Ensure non-AboutUs branch operational files were NOT stripped of their operational phone number
    const branchSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/utils/branchContext.ts'), 'utf8');
    expect(branchSrc).toContain('0339-5370443');
  });

  it('returns safely from Privacy and About pages to Dashboard without exiting on Back press', () => {
    let stack = pushTabHistory(['home'], 'privacy');
    stack = pushTabHistory(stack, 'about');
    expect(stack).toEqual(['home', 'privacy', 'about']);

    const step1 = popTabHistory(stack, 'about');
    expect(step1.didStepBack).toBe(true);
    expect(step1.nextTab).toBe('privacy');

    const step2 = popTabHistory(step1.nextStack, step1.nextTab);
    expect(step2.didStepBack).toBe(true);
    expect(step2.nextTab).toBe('home');

    const exitFromAbout = evaluateDoubleBackExit({
      activeTab: 'about',
      lastPressTs: Date.now() - 200,
      now: Date.now(),
    });
    expect(exitFromAbout.shouldExit).toBe(false);

    const exitFromPrivacy = evaluateDoubleBackExit({
      activeTab: 'privacy',
      lastPressTs: Date.now() - 200,
      now: Date.now(),
    });
    expect(exitFromPrivacy.shouldExit).toBe(false);
  });

  it('renders auto-expanding multiline textarea without maxLength for Urdu text entries in Mini Mazda StepEntryWizard', () => {
    const longUrduName = 'محمد عمر فاروق وڑائچ ٹرانسپورٹ اینڈ لاجسٹکس سمندری فیصل آباد';
    const steps: WizardStepConfig[] = [
      {
        key: 'customerName',
        label: 'کسٹمر کا نام',
        type: 'text',
        multiline: true,
      },
      {
        key: 'customerMobile',
        label: 'موبائل نمبر',
        type: 'tel',
      },
    ];

    const textStepHtml = renderToStaticMarkup(
      React.createElement(StepEntryWizard, {
        title: 'نیا آرڈر',
        steps,
        initialValues: { customerName: longUrduName, customerMobile: '0300-7285443' },
        lang: 'ur',
        startInReview: false,
        onCancel: () => {},
        onSave: () => {},
      })
    );

    expect(textStepHtml).toContain('<textarea');
    expect(textStepHtml).toContain(longUrduName);
    expect(textStepHtml).not.toContain('maxLength="');
    expect(textStepHtml).toContain('leading-[1.85]');

    const capTs = fs.readFileSync(path.resolve(process.cwd(), 'capacitor.config.ts'), 'utf8');
    const syncJs = fs.readFileSync(path.resolve(process.cwd(), 'scripts/sync-android-assets.js'), 'utf8');
    const capJson = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/assets/capacitor.config.json'),
      'utf8'
    );
    expect(capTs).toContain('captureInput: false');
    expect(syncJs).toContain('captureInput: false');
    expect(capJson).toContain('"captureInput": false');
  });

  it('gives Urdu Nastaleeq typography generous line-height and prevents vertical clipping across app views and Mini Mazda', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf8');
    const home = fs.readFileSync(path.resolve(process.cwd(), 'src/components/views/HomeView.tsx'), 'utf8');
    const viewHeader = fs.readFileSync(path.resolve(process.cwd(), 'src/components/ViewHeader.tsx'), 'utf8');
    const biltyMaker = fs.readFileSync(
      path.resolve(process.cwd(), 'src/miniMazda/components/BiltyMaker.tsx'),
      'utf8'
    );
    const sheet = fs.readFileSync(
      path.resolve(process.cwd(), 'src/miniMazda/components/OfficialBiltySheet.tsx'),
      'utf8'
    );

    expect(css).toContain('line-height: 2.08;');
    expect(css).toContain('padding-top: 0.18em;\n  padding-bottom: 0.22em;');
    expect(css).toContain('[data-wmm-workspace="true"]');
    expect(home).not.toContain('line-clamp-2');
    expect(viewHeader).toContain('min-h-14 sm:min-h-16 py-1.5');
    expect(biltyMaker).toContain('space-y-2 text-[13px] leading-[1.95]');
    expect(sheet).toContain('relative w-full pt-5');
  });
});
