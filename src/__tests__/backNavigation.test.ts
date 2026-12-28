import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DOUBLE_BACK_EXIT_WINDOW_MS,
  HOME_RETURN_COOLDOWN_MS,
  evaluateDoubleBackExit,
  popTabHistory,
  pushTabHistory
} from '../utils/backNavigation';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  popWorkspaceRoute,
  pushWorkspaceRoute,
  replaceTopWorkspaceRoute,
  ROOT_WORKSPACE_ROUTE,
  WorkspaceRoute
} from '../miniMazda/navigation';
import { HomeView } from '../components/views/HomeView';
import { DEFAULT_HEAD_OFFICE_BRANCH, DEFAULT_WARRAICH_MINI_MAZDA_BRANCH } from '../utils/branchContext';
import { FULL_OWNER_PERMISSIONS } from '../utils/authUtils';

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Back Navigation State Machine & Multi-Screen Invariants', () => {
  it('traces visited tab stack step-by-step (home -> addaPanel -> bilty -> addaPanel -> home)', () => {
    let stack = pushTabHistory(['home'], 'addaPanel');
    expect(stack).toEqual(['home', 'addaPanel']);

    stack = pushTabHistory(stack, 'bilty');
    expect(stack).toEqual(['home', 'addaPanel', 'bilty']);

    // Consecutive duplicate tabs must not bloat stack
    stack = pushTabHistory(stack, 'bilty');
    expect(stack).toEqual(['home', 'addaPanel', 'bilty']);

    // Step 1 back from bilty -> addaPanel
    const back1 = popTabHistory(stack, 'bilty');
    expect(back1.didStepBack).toBe(true);
    expect(back1.nextTab).toBe('addaPanel');
    expect(back1.nextStack).toEqual(['home', 'addaPanel']);

    // Step 2 back from addaPanel -> home
    const back2 = popTabHistory(back1.nextStack, back1.nextTab);
    expect(back2.didStepBack).toBe(true);
    expect(back2.nextTab).toBe('home');
    expect(back2.nextStack).toEqual(['home']);

    // Step 3 back when already on home -> does not pop further
    const back3 = popTabHistory(back2.nextStack, back2.nextTab);
    expect(back3.didStepBack).toBe(false);
    expect(back3.nextTab).toBe('home');
  });

  it('resets tab stack cleanly when navigating directly back to home', () => {
    const stack = pushTabHistory(['home', 'addaPanel', 'ledger'], 'home');
    expect(stack).toEqual(['home']);
  });

  it('enforces double-back exit ONLY after settling on Dashboard (home) within 2000ms window', () => {
    // Non-home tabs (including Adda Counter / addaPanel) must NEVER trigger exit even with recent timestamp
    const nonHomePress = evaluateDoubleBackExit({
      activeTab: 'addaPanel',
      lastPressTs: 1000,
      now: 1200
    });
    expect(nonHomePress).toEqual({
      shouldExit: false,
      showToast: false,
      nextLastPressTs: 0
    });

    // Rapid second press of a double-back started on Adda Counter (within HOME_RETURN_COOLDOWN_MS)
    // must NEVER exit and must NOT arm the exit toast yet
    const returnedAt = 5000;
    const quickFollowUpAfterAdda = evaluateDoubleBackExit({
      activeTab: 'home',
      lastPressTs: 0,
      now: returnedAt + 250,
      returnedToHomeAt: returnedAt
    });
    expect(quickFollowUpAfterAdda).toEqual({
      shouldExit: false,
      showToast: false,
      nextLastPressTs: 0
    });

    // Even a rapid 3rd tap within cooldown still must not exit
    const rapidThirdTap = evaluateDoubleBackExit({
      activeTab: 'home',
      lastPressTs: quickFollowUpAfterAdda.nextLastPressTs,
      now: returnedAt + HOME_RETURN_COOLDOWN_MS - 1,
      returnedToHomeAt: returnedAt
    });
    expect(rapidThirdTap).toEqual({
      shouldExit: false,
      showToast: false,
      nextLastPressTs: 0
    });

    // Once settled on Main Dashboard (>= HOME_RETURN_COOLDOWN_MS), 1st press shows exit toast
    const firstHomePressAfterReturn = evaluateDoubleBackExit({
      activeTab: 'home',
      lastPressTs: 0,
      now: returnedAt + HOME_RETURN_COOLDOWN_MS,
      returnedToHomeAt: returnedAt
    });
    expect(firstHomePressAfterReturn).toEqual({
      shouldExit: false,
      showToast: true,
      nextLastPressTs: returnedAt + HOME_RETURN_COOLDOWN_MS
    });

    // 2nd press on Main Dashboard within 2000ms exits
    const secondHomePressAfterReturn = evaluateDoubleBackExit({
      activeTab: 'home',
      lastPressTs: firstHomePressAfterReturn.nextLastPressTs,
      now: returnedAt + HOME_RETURN_COOLDOWN_MS + 350,
      returnedToHomeAt: returnedAt
    });
    expect(secondHomePressAfterReturn).toEqual({
      shouldExit: true,
      showToast: false,
      nextLastPressTs: 0
    });

    // Expired timestamp (>= 2000ms) does NOT exit; re-arms toast instead
    const expiredPress = evaluateDoubleBackExit({
      activeTab: 'home',
      lastPressTs: 5000,
      now: 5000 + DOUBLE_BACK_EXIT_WINDOW_MS
    });
    expect(expiredPress).toEqual({
      shouldExit: false,
      showToast: true,
      nextLastPressTs: 5000 + DOUBLE_BACK_EXIT_WINDOW_MS
    });
  });

  it('traces Mini Mazda workspace history step-by-step and handles replace on wizard save', () => {
    let stack: WorkspaceRoute[] = [ROOT_WORKSPACE_ROUTE];
    stack = pushWorkspaceRoute(stack, { tab: 'drivers', subView: 'list' });
    stack = pushWorkspaceRoute(stack, { tab: 'orders', subView: 'list' });
    stack = pushWorkspaceRoute(stack, { tab: 'bilty', subView: 'list' });
    stack = pushWorkspaceRoute(stack, { tab: 'bilty', subView: 'wizard' });
    // Consecutive duplicate is ignored
    stack = pushWorkspaceRoute(stack, { tab: 'bilty', subView: 'wizard' });

    // Saving a Bilty replaces wizard -> preview so Back skips wizard and returns to list
    stack = replaceTopWorkspaceRoute(stack, { tab: 'bilty', subView: 'preview' });
    expect(stack).toEqual([
      ROOT_WORKSPACE_ROUTE,
      { tab: 'drivers', subView: 'list' },
      { tab: 'orders', subView: 'list' },
      { tab: 'bilty', subView: 'list' },
      { tab: 'bilty', subView: 'preview' }
    ]);

    const step1 = popWorkspaceRoute(stack);
    expect(step1.didStepBack).toBe(true);
    expect(step1.nextRoute).toEqual({ tab: 'bilty', subView: 'list' });

    const step2 = popWorkspaceRoute(step1.nextStack);
    expect(step2.didStepBack).toBe(true);
    expect(step2.nextRoute).toEqual({ tab: 'orders', subView: 'list' });

    const step3 = popWorkspaceRoute(step2.nextStack);
    expect(step3.didStepBack).toBe(true);
    expect(step3.nextRoute).toEqual({ tab: 'drivers', subView: 'list' });

    const step4 = popWorkspaceRoute(step3.nextStack);
    expect(step4.didStepBack).toBe(true);
    expect(step4.nextRoute).toEqual(ROOT_WORKSPACE_ROUTE);

    // At Mini Mazda dashboard root -> must yield didStepBack: false so App.tsx pops to Home
    const step5 = popWorkspaceRoute(step4.nextStack);
    expect(step5.didStepBack).toBe(false);
    expect(step5.nextRoute).toEqual(ROOT_WORKSPACE_ROUTE);
  });

  it('keeps App.tsx unified history guard, home cooldown, StrictMode listener guard, and non-exiting popstate on Capacitor', () => {
    const appSrc = readProjectFile('src/App.tsx');
    const addaSrc = readProjectFile('src/components/views/AddaPanelView.tsx');
    const wmmSrc = readProjectFile('src/miniMazda/components/MiniMazdaWorkspace.tsx');

    expect(appSrc).toContain("new CustomEvent('app-back-button', { cancelable: true })");
    expect(appSrc).toContain('dispatchModalBackEvent()');
    expect(appSrc).toContain('__wgRoot: true');
    expect(appSrc).toContain('__wgGuard: true');
    expect(appSrc).toContain("syncHistoryGuard(target, target === 'home' ? 'replace' : 'push')");
    expect(appSrc).toContain('onBackToDashboard={handleUiStepBack}');
    expect(appSrc).toContain('onStepBack={handleUiStepBack}');
    expect(appSrc).toContain('returnedToHomeAtRef');
    expect(appSrc).toContain('HOME_RETURN_COOLDOWN_MS');
    expect(appSrc).toContain('userActivatedGuardCountRef');
    expect(appSrc).toContain('if (disposed)');

    const popStart = appSrc.indexOf('const handlePopState = () => {');
    const popEnd = appSrc.indexOf("window.addEventListener('popstate', handlePopState)");
    expect(popStart).toBeGreaterThan(-1);
    expect(popEnd).toBeGreaterThan(popStart);
    const popBlock = appSrc.slice(popStart, popEnd);
    expect(popBlock).not.toContain('CapApp.exitApp');
    // Critical: popstate must NEVER pushState (lacks user activation -> triggers Chromium skippable exit on Adda Panel)
    expect(popBlock).not.toContain("'push'");
    expect(popBlock).toContain("syncHistoryGuard(res.currentTab, 'replace')");

    // Critical: never pushState on mount without gesture or synchronously loop pushState in handleNavigate
    expect(appSrc).not.toContain('syncHistoryGuard(resolvedInitialTab, \'push\')');
    expect(appSrc).not.toContain('while (userActivatedGuardCountRef.current < 2)');
    expect(appSrc).toContain("document.querySelector('[data-wmm-workspace=\"true\"]')");
    expect(appSrc).toContain("document.querySelector('[data-adda-panel=\"true\"]')");
    expect(appSrc).toContain('!hasInnerWorkspaceMounted');

    expect(addaSrc).toContain('pushUserActivatedBackSlot');
    expect(addaSrc).toContain('data-adda-panel="true"');
    expect(wmmSrc).toContain('pushUserActivatedBackSlot');
  });

  it('prevents infinite recursion in MiniMazdaWorkspace app-back-button and closes overlays modal-first', () => {
    const wmmSrc = readProjectFile('src/miniMazda/components/MiniMazdaWorkspace.tsx');
    const confirmSrc = readProjectFile('src/miniMazda/components/ConfirmModal.tsx');
    const sheetSrc = readProjectFile('src/miniMazda/components/MobileBottomSheet.tsx');
    const pickerSrc = readProjectFile('src/miniMazda/components/ContactPickerFieldPanel.tsx');

    expect(wmmSrc).toContain("window.addEventListener('app-modal-back', handleModalBack)");
    expect(wmmSrc).toContain("window.addEventListener('app-back-button', handleBack)");
    expect(wmmSrc).toContain('popWorkspaceRoute');
    expect(wmmSrc).toContain('pushWorkspaceRoute');
    expect(wmmSrc).toContain('replaceTopWorkspaceRoute');

    // Critical: app-back-button handler inside MiniMazdaWorkspace must NEVER call onStepBack()
    const backListenerStart = wmmSrc.indexOf('// Android / header back button coordination inside workspace');
    const backListenerEnd = wmmSrc.indexOf('window.addEventListener(\'app-back-button\', handleBack);');
    expect(backListenerStart).toBeGreaterThan(-1);
    expect(backListenerEnd).toBeGreaterThan(backListenerStart);
    const listenerBlock = wmmSrc.slice(backListenerStart, backListenerEnd);
    expect(listenerBlock).not.toContain('onStepBack(');
    expect(listenerBlock).not.toContain('onBackToHome(');

    expect(confirmSrc).toContain("window.addEventListener('app-modal-back', handleModalBack)");
    expect(sheetSrc).toContain("window.addEventListener('app-modal-back', handleModalBack)");
    expect(pickerSrc).toContain("window.addEventListener('app-modal-back', handleModalBack)");
  });

  it('handles AddaPanelView and OwnerBranchesPanel nested step-back with defaultPrevented guard', () => {
    const addaSrc = readProjectFile('src/components/views/AddaPanelView.tsx');
    const branchesSrc = readProjectFile('src/components/OwnerBranchesPanel.tsx');

    expect(addaSrc).toContain("window.addEventListener('app-back-button', onBack)");
    expect(addaSrc).toContain('if (e.defaultPrevented) return;');
    expect(addaSrc).toContain('onStepBack');

    // Innermost modals & previews must appear inside stepBackInternal before resetting subModule to 'hub'
    const idxDelete = addaSrc.indexOf('if (pendingDeleteItem)');
    const idxPayment = addaSrc.indexOf('if (paymentModalBillId)');
    const idxPreview = addaSrc.indexOf("if (subModule === 'bill' && previewBill)");
    const idxParty = addaSrc.indexOf("if (subModule === 'bill' && selectedPartyKey)");
    const idxSubModule = addaSrc.indexOf("if (subModule !== 'hub')");
    expect(idxDelete).toBeGreaterThan(-1);
    expect(idxPayment).toBeGreaterThan(idxDelete);
    expect(idxPreview).toBeGreaterThan(idxPayment);
    expect(idxParty).toBeGreaterThan(idxPreview);
    expect(idxSubModule).toBeGreaterThan(idxParty);

    expect(branchesSrc).toContain("window.addEventListener('app-back-button', handleBack)");
    expect(branchesSrc).toContain('if (e.defaultPrevented) return;');
  });

  it('guards all overlay/view back handlers with defaultPrevented and removes unmatched history.pushState calls', () => {
    const biltySrc = readProjectFile('src/components/views/BiltyView.tsx');
    const homeSrc = readProjectFile('src/components/views/HomeView.tsx');
    const ledgerSrc = readProjectFile('src/components/views/LedgerView.tsx');
    const billsSrc = readProjectFile('src/components/views/khata/KhataBillsPanel.tsx');
    const headerSrc = readProjectFile('src/components/Header.tsx');

    expect(biltySrc).toContain("window.addEventListener('app-back-button', handleBack)");
    expect(biltySrc).not.toContain('window.history.pushState');
    expect(homeSrc).not.toContain('window.history.pushState');
    expect(homeSrc).toContain('if (e.defaultPrevented) return;');
    expect(ledgerSrc).toContain('if (e.defaultPrevented) return;');
    expect(billsSrc).toContain("window.addEventListener('app-modal-back', handleModalBack)");
    expect(headerSrc).toContain("window.addEventListener('app-modal-back', handleHardwareBack)");
  });

  it('leaves AndroidManifest.xml untouched against baseline SHA-256', () => {
    const manifestPath = path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml');
    if (fs.existsSync(manifestPath)) {
      const sha256 = crypto.createHash('sha256').update(fs.readFileSync(manifestPath)).digest('hex');
      expect(sha256).toBe('eb265574e07cf003dd8ed2ac83d94c9521a2e64418236b0d48d2a2e400adb944');
    }
  });

  it('renders HomeView Owner/Adda card with business name strictly once and person greeting on a single line', () => {
    const miniHtml = renderToStaticMarkup(
      React.createElement(HomeView, {
        lang: 'en',
        trips: [],
        vehicles: [],
        drivers: [],
        bilties: [],
        userEmail: 'warraichgoods43@gmail.com',
        isVerifiedOwner: true,
        userDisplayName: 'Zahdan Nasar Warraich',
        isBiltyAuthorized: true,
        onNavigate: () => {},
        activeBranch: DEFAULT_WARRAICH_MINI_MAZDA_BRANCH,
        branchPermissions: FULL_OWNER_PERMISSIONS,
        canManageBranchStaff: true
      })
    );

    expect(miniHtml.match(/Warraich Mini Mazda Goods \(Samundri\)/g)?.length).toBe(1);
    expect(miniHtml).toContain('data-testid="home-business-name"');
    expect(miniHtml).toContain('whitespace-nowrap truncate');
    expect(miniHtml).toContain('Welcome Mr ZAHDAN NASAR WARRAICH');

    const headHtml = renderToStaticMarkup(
      React.createElement(HomeView, {
        lang: 'en',
        trips: [],
        vehicles: [],
        drivers: [],
        bilties: [],
        userEmail: 'warraichgoods43@gmail.com',
        isVerifiedOwner: true,
        userDisplayName: 'Zahdan Nasar Warraich',
        isBiltyAuthorized: true,
        onNavigate: () => {},
        activeBranch: DEFAULT_HEAD_OFFICE_BRANCH,
        branchPermissions: FULL_OWNER_PERMISSIONS,
        canManageBranchStaff: true
      })
    );

    expect(headHtml.match(/WARRAICH GOODS TRANSPORT COMPANY/g)?.length).toBe(1);
    expect(headHtml).not.toContain('Samundri (Head Office)');
  });
});
