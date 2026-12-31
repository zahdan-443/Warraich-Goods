import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { consumeDoubleSpaceAsAdvance } from '../utils/mobileKeyboardNav';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

describe('consumeDoubleSpaceAsAdvance', () => {
  it('ignores single space insertion', () => {
    expect(consumeDoubleSpaceAsAdvance('Lahore ', 'Lahore', 7)).toEqual({
      value: 'Lahore ',
      caretPos: 7,
      triggered: false,
    });
  });

  it('strips double space at the end and triggers advance', () => {
    expect(consumeDoubleSpaceAsAdvance('Lahore  ', 'Lahore ', 8)).toEqual({
      value: 'Lahore',
      caretPos: 6,
      triggered: true,
    });
  });

  it('strips double space in the middle at the caret and triggers advance', () => {
    expect(consumeDoubleSpaceAsAdvance('Ali  Khan', 'Ali Khan', 5)).toEqual({
      value: 'AliKhan',
      caretPos: 3,
      triggered: true,
    });
  });

  it('ignores IME composition, paste, and backspace', () => {
    expect(
      consumeDoubleSpaceAsAdvance('Hello  ', 'Hello ', 7, { isComposing: true }).triggered
    ).toBe(false);
    expect(consumeDoubleSpaceAsAdvance('Hello  world', 'Hello', 12).triggered).toBe(false);
    expect(consumeDoubleSpaceAsAdvance('Hello ', 'Hello  ', 6).triggered).toBe(false);
  });
});

describe('Owner Panel and branch registers mobile keyboard flow wiring', () => {
  const wiredFiles = [
    'src/components/ManageBiltyAccessModal.tsx',
    'src/components/OwnerBranchesPanel.tsx',
    'src/components/BranchStaffModal.tsx',
    'src/components/views/AddaPanelView.tsx',
    'src/components/views/adda/AddaBranchRegisters.tsx',
    'src/components/views/adda/PartyContactsRegister.tsx',
    'src/miniMazda/components/MiniMazdaWorkspace.tsx',
  ];

  it.each(wiredFiles)('%s wires useMobileKeyboardFlow', (filePath) => {
    const src = read(filePath);
    expect(src).toMatch(/import\s+\{[^}]*useMobileKeyboardFlow[^}]*\}\s+from/);
    expect(src).toMatch(/useMobileKeyboardFlow\(/);
  });

  it('passes isOpen guard to modal containers', () => {
    expect(read('src/components/ManageBiltyAccessModal.tsx')).toMatch(
      /useMobileKeyboardFlow\(\s*\w+,\s*isOpen\s*\)/
    );
    expect(read('src/components/BranchStaffModal.tsx')).toMatch(
      /useMobileKeyboardFlow\(\s*\w+,\s*isOpen\s*\)/
    );
  });

  it('wires enterKeyHint and consumeDoubleSpaceAsAdvance in StepEntryWizard', () => {
    const src = read('src/miniMazda/components/StepEntryWizard.tsx');
    expect(src).toContain("enterKeyHint={stepIndex + 1 < steps.length ? 'next' : 'done'}");
    expect(src).toContain('consumeDoubleSpaceAsAdvance(');
  });

  it('marks inline double-space textareas with data-kb-handles-double-space="true"', () => {
    const inlineTextareaFiles = [
      'src/miniMazda/components/StepEntryWizard.tsx',
      'src/components/views/adda/PartyContactsRegister.tsx',
      'src/components/views/BiltyView.tsx',
    ];
    for (const filePath of inlineTextareaFiles) {
      const src = read(filePath);
      expect(src).toContain('data-kb-handles-double-space="true"');
    }
  });
});

describe('Home weather card and header mobile overflow fixes', () => {
  it('contains weather metrics pill and fuel cards cleanly on narrow viewports', () => {
    const src = read('src/components/HomeWeatherFuelCard.tsx');
    expect(src).toMatch(/overflow-hidden/);
    expect(src).toMatch(/w-full md:w-auto max-w-full min-w-0 flex flex-wrap items-center justify-between/);
    expect(src).toContain("Petrol (PMG)");
    expect(src).toContain('min-w-0');
    expect(src).toContain('whitespace-nowrap');
    expect(src).not.toMatch(/self-end text-\[11px\]/);
  });

  it('adds safe spacing and truncation to the mobile header brand title', () => {
    const header = read('src/components/Header.tsx');
    expect(header).toMatch(/flex items-center justify-between gap-2/);
    expect(header).toMatch(/Driver Dost[\s\S]{0,80}|truncate[\s\S]{0,80}Driver Dost/);
    expect(header).toContain('truncate');
  });
});
