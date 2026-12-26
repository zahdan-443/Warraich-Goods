import type { MunshiDetectedLang } from './types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function getSpeechCtor(): (new () => SpeechRecognitionInstanceLike) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return Boolean(getSpeechCtor());
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export interface SpeechSessionHandle {
  stop: () => void;
}

export function startSpeechRecognition(options: {
  lang: MunshiDetectedLang | 'ur-PK' | 'en-PK';
  onInterim?: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (msg: string) => void;
  onEnd?: () => void;
}): SpeechSessionHandle | null {
  const Ctor = getSpeechCtor();
  if (!Ctor) {
    options.onError?.('Voice input is not supported in this browser.');
    return null;
  }

  const recognition = new Ctor();
  recognition.lang =
    options.lang === 'ur' || options.lang === 'ur-PK' ? 'ur-PK' : 'en-PK';
  recognition.interimResults = true;
  recognition.continuous = false;

  let finalTranscript = '';

  recognition.onresult = (event: SpeechRecognitionEventLike) => {
    let interim = '';
    for (let i = 0; i < event.results.length; i++) {
      const res = event.results[i];
      const transcript = res?.[0]?.transcript || '';
      if (res?.isFinal) {
        finalTranscript += transcript + ' ';
      } else {
        interim += transcript;
      }
    }
    const combined = `${finalTranscript}${interim}`.trim();
    if (combined) {
      options.onInterim?.(combined);
    }
  };

  recognition.onerror = (ev) => {
    const code = ev?.error || 'error';
    if (code === 'no-speech' || code === 'aborted') return;
    options.onError?.(
      code === 'not-allowed'
        ? 'Microphone permission denied.'
        : `Voice input error: ${code}`
    );
  };

  recognition.onend = () => {
    const clean = finalTranscript.trim();
    if (clean) {
      options.onFinal(clean);
    }
    options.onEnd?.();
  };

  try {
    recognition.start();
  } catch (err) {
    options.onError?.(err instanceof Error ? err.message : 'Unable to start voice input.');
    return null;
  }

  return {
    stop: () => {
      try {
        recognition.stop();
      } catch {
        // ignore
      }
    }
  };
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

export function speakText(text: string, lang: MunshiDetectedLang, onEnd?: () => void): void {
  if (!isSpeechSynthesisSupported()) {
    onEnd?.();
    return;
  }
  stopSpeaking();
  const clean = String(text || '')
    .replace(/[#*_`>~]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);
  if (!clean) {
    onEnd?.();
    return;
  }

  try {
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = lang === 'ur' ? 'ur-PK' : 'en-PK';
    utter.rate = lang === 'ur' ? 0.96 : 1.02;
    const voices = window.speechSynthesis.getVoices();
    const targetPrefix = lang === 'ur' ? 'ur' : 'en';
    const match =
      voices.find((v) => v.lang.toLowerCase().startsWith(`${targetPrefix}-pk`)) ||
      voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
    if (match) {
      utter.voice = match;
    }
    utter.onend = () => onEnd?.();
    utter.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utter);
  } catch {
    onEnd?.();
  }
}
