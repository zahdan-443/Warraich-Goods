import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('Gemini-style full-height Munshi redesign', () => {
  it('opens full-height Munshi directly from the floating button without a partial drawer sheet', () => {
    const drawer = read('src/components/munshi/MunshiFloatingDrawer.tsx');
    expect(drawer).toContain('onClick={onOpenFullMunshi}');
    expect(drawer).not.toContain('h-[82dvh]');
    expect(drawer).not.toContain('Open full Munshi workspace');
    expect(drawer).toContain('env(safe-area-inset-bottom,0px)+5.75rem');
  });

  it('keeps the app top header visible on Munshi without duplicate ViewHeader or excess bottom padding', () => {
    const app = read('src/App.tsx');
    expect(app).toContain("(!activeTab || activeTab === 'home' || activeTab === 'munshi')");
    expect(app).toContain("activeTab !== 'munshi'");
    expect(app).toContain("activeTab === 'munshi' ? 'h-[100dvh] overflow-hidden' : 'min-h-[100dvh]'");
    expect(app).toContain("isMiniMazdaScreenActive || activeTab === 'munshi' ? ''");
    expect(app).toContain("onBackToHome={() => handleNavigate('home')}");
  });

  it('uses neutral Gemini white, slate, and blue palette with only +, Mic, and Send on the composer', () => {
    const munshi = read('src/components/munshi/MunshiView.tsx');
    expect(munshi).toContain('bg-[#f0f4f9] dark:bg-[#1e1f20]');
    expect(munshi).toContain('bg-[#1a73e8]');
    expect(munshi).toContain('data-testid="munshi-attach-btn"');
    expect(munshi).toContain('data-testid="munshi-mic-btn"');
    expect(munshi).toContain('data-testid="munshi-send-btn"');
    expect(munshi).toContain('data-testid="munshi-stop-btn"');
    // Old composer clutter removed
    expect(munshi).not.toContain('aria-label="Select Munshi Gem persona"');
    expect(munshi).not.toContain('aria-label="Voice language"');
    expect(munshi).not.toContain('Switch Offline-First / Offline Only / Online AI');
  });

  it('moves Online Mode toggle and language Settings into the sidebar and removes Canvas & Ask Online AI from answers', () => {
    const munshi = read('src/components/munshi/MunshiView.tsx');
    expect(munshi).toContain('data-testid="munshi-online-mode-toggle"');
    expect(munshi).toContain('data-testid="munshi-settings-panel"');
    expect(munshi).toContain('Voice & Reply Language');
    // Removed from answer footer and top bar
    expect(munshi).not.toContain('Open in Canvas');
    expect(munshi).not.toContain('Ask Online AI');
    expect(munshi).not.toContain('Toggle Canvas Editor');
  });
});
