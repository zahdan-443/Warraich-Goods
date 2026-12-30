import { describe, expect, it } from 'vitest';
import {
  clearVoiceDrafts, decideVoiceRoute, loadVoiceDrafts, needsTapConfirmation,
  normalizeVoiceTranscript, parseSpokenAmount, pickTtsVoice, queueVoiceDraft,
  readBackText, recognitionLang
} from '../munshi/voice';
import { runOfflineMunshiEngine } from '../munshi/offlineEngine';
import type { BuildContextInput } from '../munshi/types';

const ctx = (over: Partial<BuildContextInput> = {}): BuildContextInput => ({
  uiLang: 'en', bilties: [], trips: [], vehicles: [], drivers: [], routes: [],
  fuelLogs: [], orders: [], tasks: [], notes: [], memories: [], ...over
});

describe('spoken amount parsing', () => {
  it('parses Roman Urdu lakh/hazar words', () => {
    expect(parseSpokenAmount('kiraya do lakh pachaas hazar')).toBe(250000);
    expect(parseSpokenAmount('advance pachaas hazar')).toBe(50000);
    expect(parseSpokenAmount('2.5 lakh')).toBe(250000);
    expect(parseSpokenAmount('85k')).toBe(85000);
  });
  it('parses Urdu words and digits', () => {
    expect(parseSpokenAmount('کرایہ پچاس ہزار')).toBe(50000);
    expect(parseSpokenAmount('کرایہ ۸۵۰۰۰')).toBe(85000);
  });
  it('ignores small non-money numbers', () => {
    expect(parseSpokenAmount('2 bori kal 3 baje')).toBe(0);
  });
});

describe('transcript normalisation', () => {
  it('fixes known spellings, keeps exact Urdu place names', () => {
    expect(normalizeVoiceTranscript('samundari se faislabad shahzor')).toContain('Samundri');
    expect(normalizeVoiceTranscript('مرید والا کھدر والا')).toBe('مرید والا کھدر والا');
  });
  it('maps language choice to recognition locale', () => {
    expect(recognitionLang('ur')).toBe('ur-PK');
    expect(recognitionLang('roman_ur')).toBe('ur-PK');
    expect(recognitionLang('en')).toBe('en-PK');
  });
});

describe('credit routing', () => {
  it('offline confident command never uses Gemini', () => {
    const d = decideVoiceRoute({ isOnline: true, routingMode: 'offline_first', offlineConfident: true, wantsOnlineFeature: false });
    expect(d.route).toBe('offline'); expect(d.usesGeminiCredit).toBe(false);
  });
  it('complex online request is labelled Gemini credit', () => {
    const d = decideVoiceRoute({ isOnline: true, routingMode: 'offline_first', offlineConfident: false, wantsOnlineFeature: false });
    expect(d.route).toBe('gemini');
    expect(d.usesGeminiCredit).toBe(true);
    expect(d.label).toContain('Online AI');
  });
  it('no network queues an offline draft, no credit', () => {
    const d = decideVoiceRoute({ isOnline: false, routingMode: 'offline_first', offlineConfident: false, wantsOnlineFeature: true });
    expect(d.route).toBe('offline_draft'); expect(d.usesGeminiCredit).toBe(false);
  });
  it('stays strictly offline when explicitOnline is false', () => {
    const d = decideVoiceRoute({ isOnline: true, routingMode: 'offline_first', offlineConfident: false, wantsOnlineFeature: false, explicitOnline: false });
    expect(d.route).toBe('offline');
    expect(d.usesGeminiCredit).toBe(false);
  });
});

describe('confirmation safety', () => {
  it('money/bilty/message need tap confirmation with read-back', () => {
    expect(needsTapConfirmation('bilty banao kiraya do lakh')).toBe(true);
    expect(needsTapConfirmation('whatsapp message bhejo party ko')).toBe(true);
    expect(readBackText('kiraya do lakh advance pachaas hazar', 'roman_ur')).toContain('PKR 250,000');
    expect(readBackText('kiraya do lakh', 'roman_ur')).toContain('Tap the card');
  });
});

describe('offline draft queue', () => {
  it('queues, loads and clears drafts', () => {
    const store = new Map<string, string>();
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } };
    queueVoiceDraft(storage, 'complex sawal', 'roman_ur');
    expect(loadVoiceDrafts(storage)).toHaveLength(1);
    clearVoiceDrafts(storage);
    expect(loadVoiceDrafts(storage)).toHaveLength(0);
  });
});

describe('TTS voice fallback', () => {
  it('prefers local ur-PK, falls back to any ur, then undefined', () => {
    const voices = [
      { lang: 'en-US', name: 'EN' },
      { lang: 'ur-PK', name: 'Urdu online' },
      { lang: 'ur-PK', name: 'Urdu local', localService: true }
    ];
    expect(pickTtsVoice(voices, 'ur')?.name).toBe('Urdu local');
    expect(pickTtsVoice([{ lang: 'en-US', name: 'EN' }], 'ur')).toBeUndefined();
  });
});

describe('offline voice commands', () => {
  it('lists open orders/tasks and road cache confidently offline', () => {
    expect(runOfflineMunshiEngine('open orders batao', ctx()).confident).toBe(true);
    expect(runOfflineMunshiEngine('tasks batao', ctx()).reply).toContain('Koi open task');
    const road = runOfflineMunshiEngine('M-3 road status batao', ctx({ roadStatusText: 'Reported (not official): M-3 closed.' }));
    expect(road.reply).toContain('NHMP 130');
    expect(runOfflineMunshiEngine('motorway band hai batao', ctx()).reply).toContain('130');
  });
  it('spoken lakh amount reaches order proposal', () => {
    const res = runOfflineMunshiEngine('order banao Samundri se Lahore kiraya do lakh', ctx());
    expect(res.confident).toBe(true);
    expect(JSON.stringify(res.proposals)).toContain('200000');
  });
});
