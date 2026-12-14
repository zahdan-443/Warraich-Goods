import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const REMOVED_PALM_HOST = 'palmplaystore.com';

describe('Splash Boot Reliability, Sitemap & Removal of App Share Links', () => {
  it('publishes identical updated sitemaps at repository root and public/ with all 5 public pages', () => {
    const rootSitemapPath = path.join(ROOT, 'sitemap.xml');
    const publicSitemapPath = path.join(ROOT, 'public/sitemap.xml');

    expect(fs.existsSync(rootSitemapPath)).toBe(true);
    expect(fs.existsSync(publicSitemapPath)).toBe(true);

    const rootXml = fs.readFileSync(rootSitemapPath, 'utf8');
    const publicXml = fs.readFileSync(publicSitemapPath, 'utf8');
    expect(rootXml).toBe(publicXml);

    const expectedLocs = [
      'https://zahdan-443.github.io/Warraich-Goods/',
      'https://zahdan-443.github.io/Warraich-Goods/index.html',
      'https://zahdan-443.github.io/Warraich-Goods/privacy.html',
      'https://zahdan-443.github.io/Warraich-Goods/terms.html',
      'https://zahdan-443.github.io/Warraich-Goods/delete-account.html',
    ];
    for (const loc of expectedLocs) {
      expect(publicXml).toContain(`<loc>${loc}</loc>`);
    }
    expect(publicXml).toContain('<lastmod>2026-11-26</lastmod>');
  });

  it('removes all app share links and Palm Store URLs from index.html, externalLinks, MapView, Header, and HomeView', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).not.toContain(REMOVED_PALM_HOST);
    expect(html).not.toContain('Download Driver Dost on Palm Store');
    expect(html).not.toContain('"@type": "MobileApplication"');
    expect(html.toLowerCase()).not.toContain('click here');

    const externalLinksSrc = fs.readFileSync(path.join(ROOT, 'src/utils/externalLinks.ts'), 'utf8');
    expect(externalLinksSrc).not.toContain('PALM_STORE_URL');
    expect(externalLinksSrc).not.toContain('PUBLIC_APP_SHARE_URL');
    expect(externalLinksSrc).not.toContain('resolvePublicAppShareUrl');
    expect(externalLinksSrc).not.toContain(REMOVED_PALM_HOST);
    expect(externalLinksSrc).not.toContain('https://zahdan-443.github.io/Warraich-Goods/');

    const mapViewSrc = fs.readFileSync(path.join(ROOT, 'src/components/views/MapView.tsx'), 'utf8');
    expect(mapViewSrc).not.toContain('Driver Dost Live App:');
    expect(mapViewSrc).not.toContain('ڈرائیور دوست لائیو ایپ:');
    expect(mapViewSrc).not.toContain('https://zahdan-443.github.io/Warraich-Goods/');

    const headerSrc = fs.readFileSync(path.join(ROOT, 'src/components/Header.tsx'), 'utf8');
    expect(headerSrc).not.toContain('PALM_STORE_URL');
    expect(headerSrc).not.toContain(REMOVED_PALM_HOST);
    expect(headerSrc).not.toContain('Share Driver Dost App');
    expect(headerSrc).not.toContain('Share App Link (Palm Store)');
    expect(headerSrc).not.toContain('Download Driver Dost on Palm Store');

    const homeSrc = fs.readFileSync(path.join(ROOT, 'src/components/views/HomeView.tsx'), 'utf8');
    expect(homeSrc).not.toContain('PALM_STORE_URL');
    expect(homeSrc).not.toContain(REMOVED_PALM_HOST);
    expect(homeSrc).not.toContain('Download Driver Dost on Palm Store');
    expect(homeSrc).not.toContain('پام اسٹور سے ڈرائیور دوست ڈاؤن لوڈ کریں');
  });

  it('includes instant pre-React splash watchdog inside #root and reliable SplashScreen dismissal without freezing', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const rootStart = html.indexOf('<div id="root"');
    const noscriptStart = html.indexOf('<noscript>');
    expect(rootStart).toBeGreaterThan(-1);
    expect(noscriptStart).toBeGreaterThan(rootStart);

    const rootMarkup = html.slice(rootStart, noscriptStart);
    expect(rootMarkup).toContain('id="app-initial-loader"');
    expect(rootMarkup).toContain('./splash.png');
    expect(rootMarkup).not.toContain('<a');

    expect(html).toContain('__wg_app_mounted');
    expect(html).toContain('__wg_hide_initial_loader');
    expect(html).toContain('wg_boot_sw_recovered');

    const splashSrc = fs.readFileSync(path.join(ROOT, 'src/components/SplashScreen.tsx'), 'utf8');
    expect(splashSrc).toContain('MIN_SPLASH_DURATION_MS = 900');
    expect(splashSrc).toContain('MAX_SPLASH_DURATION_MS = 2200');
    expect(splashSrc).toContain('mountTimeRef');
    expect(splashSrc).toContain('visibilitychange');
    expect(splashSrc).toContain('finishDismiss');

    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('hardSplashSafetyTimer');
    expect(appSrc).toContain('handleDismissSplash');
    expect(appSrc).toContain('__wg_app_mounted = true');
  });
});
