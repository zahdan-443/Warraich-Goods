import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Pencil,
  SkipForward,
  X,
} from 'lucide-react';
import { TRANSLATIONS } from '../i18n';
import {
  applyDoubleSpaceToNewline,
  isEndAdvanceKey,
} from '../keyboardShortcuts';
import { Language } from '../types';
import { consumeDoubleSpaceAsAdvance } from '../../utils/mobileKeyboardNav';

export interface WizardOption {
  value: string;
  label: string;
}

export interface WizardStepConfig {
  key: string;
  label: string;
  type: 'text' | 'tel' | 'number' | 'date' | 'select' | 'textarea';
  multiline?: boolean;
  placeholder?: string;
  presets?: WizardOption[];
  selectOptions?: WizardOption[];
  helperText?: string;
  renderExtra?: (
    values: Record<string, string>,
    setValues: React.Dispatch<React.SetStateAction<Record<string, string>>>
  ) => React.ReactNode;
  formatInput?: (value: string, prevValue: string) => string;
  formatReviewValue?: (val: string, values: Record<string, string>) => string;
}

interface StepEntryWizardProps {
  title: string;
  steps: WizardStepConfig[];
  initialValues: Record<string, string>;
  lang: Language;
  saveButtonLabel?: string;
  startInReview?: boolean;
  onCancel: () => void;
  onSave: (values: Record<string, string>) => void;
}

export const StepEntryWizard: React.FC<StepEntryWizardProps> = ({
  title,
  steps,
  initialValues,
  lang,
  saveButtonLabel,
  startInReview = false,
  onCancel,
  onSave,
}) => {
  const t = TRANSLATIONS[lang];
  const [stepIndex, setStepIndex] = useState(0);
  const [values, setValues] = useState<Record<string, string>>(initialValues);
  const [inReview, setInReview] = useState(Boolean(startInReview));

  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null>(
    null
  );

  const activeStep = steps[stepIndex];
  const progressPct = inReview
    ? 100
    : Math.round(((stepIndex + 1) / Math.max(1, steps.length)) * 100);

  const isMultilineText =
    activeStep?.type === 'text' && (Boolean(activeStep.multiline) || !activeStep.formatInput);
  const currentFieldValue = activeStep ? (values[activeStep.key] ?? '') : '';

  useEffect(() => {
    if (!inReview && inputRef.current) {
      inputRef.current.focus();
    }
  }, [stepIndex, inReview]);

  useEffect(() => {
    if (!inReview && inputRef.current instanceof HTMLTextAreaElement) {
      const el = inputRef.current;
      const resize = () => {
        el.style.height = 'auto';
        const minH = activeStep?.type === 'textarea' ? 148 : 88;
        el.style.height = `${Math.max(minH, el.scrollHeight)}px`;
      };
      resize();
      const raf = requestAnimationFrame(resize);
      return () => cancelAnimationFrame(raf);
    }
  }, [stepIndex, inReview, currentFieldValue, activeStep?.type]);

  const goNext = () => {
    if (stepIndex + 1 < steps.length) {
      setStepIndex((prev) => prev + 1);
    } else {
      setInReview(true);
    }
  };

  const handleSkip = () => {
    if (!activeStep) return;
    setValues((prev) => ({ ...prev, [activeStep.key]: '' }));
    goNext();
  };

  const handleBack = () => {
    if (inReview) {
      setInReview(false);
      setStepIndex(steps.length - 1);
      return;
    }
    if (stepIndex > 0) {
      setStepIndex((prev) => prev - 1);
    }
  };

  const isComposingRef = useRef(false);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (isEndAdvanceKey(e)) {
      e.preventDefault();
      if (inReview) {
        onSave(values);
      } else {
        goNext();
      }
      return;
    }
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'Enter' && !e.shiftKey && activeStep?.type !== 'textarea' && !isMultilineText) {
      e.preventDefault();
      goNext();
    }
  };

  return (
    <div className="mx-auto w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:p-6">
      <div className="border-b border-slate-100 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-base font-bold leading-[1.9] text-slate-900 sm:text-lg">{title}</h2>
            <p className="mt-0.5 font-mono text-xs font-medium text-slate-500">
              {inReview
                ? t.wizardReviewTitle
                : t.wizardStepOf
                    .replace('{current}', String(stepIndex + 1))
                    .replace('{total}', String(steps.length))}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
            <span>{t.wizardCancel}</span>
          </button>
        </div>

        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full bg-blue-900 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {!inReview && activeStep ? (
        <div className="py-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-base font-bold leading-[1.9] text-slate-900">
              {activeStep.label}
            </label>
            <span className="text-xs font-medium text-slate-500">
              {t.wizardOptionalHint}
            </span>
          </div>

          <div className="mt-4">
            {activeStep.type === 'select' && activeStep.selectOptions ? (
              <select
                ref={(el) => {
                  inputRef.current = el;
                }}
                value={values[activeStep.key] ?? ''}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    [activeStep.key]: e.target.value,
                  }))
                }
                onKeyDown={handleKeyDown}
                className="min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base font-medium leading-[1.9] text-slate-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              >
                <option value="">—</option>
                {activeStep.selectOptions.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            ) : activeStep.type === 'textarea' || isMultilineText ? (
              <textarea
                ref={(el) => {
                  inputRef.current = el;
                }}
                rows={activeStep.type === 'textarea' ? 5 : 3}
                data-kb-handles-double-space="true"
                value={values[activeStep.key] ?? ''}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  isComposingRef.current = false;
                }}
                onChange={(e) => {
                  const target = e.target;
                  const rawNext = target.value;
                  const prevVal = values[activeStep.key] ?? '';
                  const nativeEvt = e.nativeEvent as InputEvent | undefined;
                  const transformed = applyDoubleSpaceToNewline(
                    rawNext,
                    prevVal,
                    target.selectionStart,
                    { isComposing: isComposingRef.current || Boolean(nativeEvt?.isComposing) }
                  );
                  setValues((prev) => ({
                    ...prev,
                    [activeStep.key]: transformed.value,
                  }));
                  if (transformed.transformed && transformed.caretPos !== null) {
                    const nextCaret = transformed.caretPos;
                    requestAnimationFrame(() => {
                      if (inputRef.current instanceof HTMLTextAreaElement) {
                        inputRef.current.setSelectionRange(nextCaret, nextCaret);
                      }
                    });
                  }
                }}
                onKeyDown={handleKeyDown}
                autoComplete="off"
                autoCorrect="on"
                spellCheck={false}
                placeholder={activeStep.placeholder}
                className="w-full resize-y rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base sm:text-lg font-medium leading-[1.85] text-slate-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15"
              />
            ) : (
              <input
                ref={(el) => {
                  inputRef.current = el;
                }}
                type={activeStep.type}
                enterKeyHint={stepIndex + 1 < steps.length ? 'next' : 'done'}
                step={activeStep.type === 'number' ? 'any' : undefined}
                value={values[activeStep.key] ?? ''}
                onCompositionStart={() => {
                  isComposingRef.current = true;
                }}
                onCompositionEnd={() => {
                  isComposingRef.current = false;
                }}
                onChange={(e) => {
                  const rawNext = e.target.value;
                  const canDoubleSpaceAdvance =
                    activeStep.type !== 'number' && activeStep.type !== 'date';
                  if (canDoubleSpaceAdvance) {
                    const prevVal = values[activeStep.key] ?? '';
                    const nativeEvt = e.nativeEvent as InputEvent | undefined;
                    const dsRes = consumeDoubleSpaceAsAdvance(
                      rawNext,
                      prevVal,
                      e.target.selectionStart,
                      {
                        isComposing:
                          isComposingRef.current || Boolean(nativeEvt?.isComposing),
                      }
                    );
                    if (dsRes.triggered) {
                      const nextVal = activeStep.formatInput
                        ? activeStep.formatInput(dsRes.value, prevVal)
                        : dsRes.value;
                      setValues((prev) => ({
                        ...prev,
                        [activeStep.key]: nextVal,
                      }));
                      goNext();
                      return;
                    }
                  }
                  setValues((prev) => {
                    const prevVal = prev[activeStep.key] ?? '';
                    const nextVal = activeStep.formatInput
                      ? activeStep.formatInput(rawNext, prevVal)
                      : rawNext;
                    return {
                      ...prev,
                      [activeStep.key]: nextVal,
                    };
                  });
                }}
                onKeyDown={handleKeyDown}
                placeholder={activeStep.placeholder}
                className={`min-h-[48px] w-full rounded-xl border border-slate-300 bg-white px-4 py-3.5 text-base font-medium leading-[1.9] text-slate-900 focus:border-blue-800 focus:outline-none focus:ring-2 focus:ring-blue-800/15 ${
                  activeStep.type === 'number' ||
                  activeStep.type === 'tel' ||
                  activeStep.type === 'date'
                    ? 'font-mono tabular-nums'
                    : ''
                }`}
              />
            )}
          </div>

          {activeStep.presets && activeStep.presets.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {activeStep.presets.map((preset) => (
                <button
                  key={preset.value}
                  type="button"
                  onClick={() =>
                    setValues((prev) => ({
                      ...prev,
                      [activeStep.key]: preset.value,
                    }))
                  }
                  className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    values[activeStep.key] === preset.value
                      ? 'border-blue-900 bg-blue-50 text-blue-900'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          )}

          {activeStep.helperText && (
            <p className="mt-2.5 text-xs text-slate-500">{activeStep.helperText}</p>
          )}
          <p className="mt-2 hidden text-[11px] font-medium text-slate-400 sm:block">
            {t.wizardShortcutHint}
          </p>

          {activeStep.renderExtra && (
            <div className="mt-4">{activeStep.renderExtra(values, setValues)}</div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 sm:mt-8 sm:gap-3 sm:pt-5">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={handleBack}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 sm:px-4 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              <span>{t.wizardBack}</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleSkip}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100 sm:px-4 cursor-pointer"
              >
                <SkipForward className="h-4 w-4" />
                <span>{t.wizardSkip}</span>
              </button>

              <button
                type="button"
                onClick={goNext}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-800 sm:px-5 cursor-pointer"
              >
                <span>{t.wizardNext}</span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="py-5">
          <p className="mb-4 text-xs text-slate-600">{t.wizardReviewSub}</p>
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {steps.map((step, idx) => {
              const rawVal = values[step.key] ?? '';
              const displayVal = step.formatReviewValue
                ? step.formatReviewValue(rawVal, values)
                : rawVal;
              return (
                <button
                  key={step.key}
                  type="button"
                  onClick={() => {
                    setStepIndex(idx);
                    setInReview(false);
                  }}
                  className="flex w-full items-center justify-between gap-4 px-4 py-3 text-start transition-colors hover:bg-slate-50 cursor-pointer"
                >
                  <span className="max-w-[44%] text-xs font-semibold leading-normal break-words text-slate-600">
                    {idx + 1}. {step.label}
                  </span>
                  <span className="inline-flex min-w-0 flex-1 items-center justify-end gap-2 text-end">
                    <span
                      className={`min-w-0 whitespace-pre-wrap break-words text-sm font-semibold ${
                        displayVal ? 'text-slate-900' : 'italic text-slate-400'
                      }`}
                    >
                      {displayVal || t.wizardSkippedValue}
                    </span>
                    <Pencil className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-6 flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-100 pt-5">
            <button
              type="button"
              onClick={handleBack}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
              <span>{t.wizardBack}</span>
            </button>
            <button
              type="button"
              onClick={() => onSave(values)}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 sm:px-6 cursor-pointer"
            >
              <Check className="h-4 w-4" />
              <span>{saveButtonLabel || t.wizardSaveFinal}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
