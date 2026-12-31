import { useEffect, type RefObject } from 'react';
import { applyDoubleSpaceToNewline } from '../miniMazda/keyboardShortcuts';

const EDITABLE_SELECTOR = [
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="color"]):not([type="range"])',
  'select',
  'textarea'
].join(', ');

const NON_DOUBLE_SPACE_INPUT_TYPES = new Set([
  'number',
  'date',
  'datetime-local',
  'time',
  'month',
  'week',
  'password',
  'search'
]);

export interface DoubleSpaceAdvanceResult {
  value: string;
  caretPos: number | null;
  triggered: boolean;
}

/**
 * Detects two consecutive spaces typed in a single-line input and removes them
 * so callers can treat double-space as Enter / "Next field" on mobile keyboards.
 * Safely ignores IME composition, paste, and backspace.
 */
export function consumeDoubleSpaceAsAdvance(
  rawNext: string,
  prevValue: string,
  selectionStart: number | null,
  options?: { isComposing?: boolean }
): DoubleSpaceAdvanceResult {
  if (options?.isComposing) {
    return { value: rawNext, caretPos: selectionStart, triggered: false };
  }
  if (rawNext.length !== prevValue.length + 1) {
    return { value: rawNext, caretPos: selectionStart, triggered: false };
  }

  const caret =
    typeof selectionStart === 'number' && selectionStart >= 2
      ? selectionStart
      : rawNext.length;

  if (caret >= 2 && rawNext.slice(caret - 2, caret) === '  ') {
    const before = rawNext.slice(0, caret - 2);
    const after = rawNext.slice(caret);
    return {
      value: `${before}${after}`,
      caretPos: before.length,
      triggered: true
    };
  }

  return { value: rawNext, caretPos: selectionStart, triggered: false };
}

function isEditableEligible(el: HTMLElement): boolean {
  if (el.getAttribute('data-kb-skip') === 'true') return false;
  if (el.getAttribute('tabindex') === '-1') return false;
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    if (el.disabled) return false;
    if ('readOnly' in el && el.readOnly) return false;
  }
  if (typeof window !== 'undefined') {
    const rects = el.getClientRects();
    if (rects.length === 0 && el.offsetParent === null) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return false;
  }
  return true;
}

function resolveScope(currentEl: HTMLElement, fallbackContainer: HTMLElement): HTMLElement {
  const form = currentEl.closest('form');
  if (form && fallbackContainer.contains(form)) return form;
  const dialog = currentEl.closest('[role="dialog"]');
  if (dialog instanceof HTMLElement && fallbackContainer.contains(dialog)) return dialog;
  return fallbackContainer;
}

function getOrderedEditableFields(scope: HTMLElement): HTMLElement[] {
  return Array.from(scope.querySelectorAll<HTMLElement>(EDITABLE_SELECTOR)).filter(
    isEditableEligible
  );
}

/**
 * Sets enterKeyHint="next" on intermediate inputs/selects and "done" on the
 * final editable field inside the container.
 */
export function syncEnterKeyHints(container: HTMLElement): void {
  const groups = new Set<HTMLElement>([container]);
  container.querySelectorAll('form, [role="dialog"]').forEach((node) => {
    if (node instanceof HTMLElement) groups.add(node);
  });

  groups.forEach((scope) => {
    const fields = getOrderedEditableFields(scope);
    fields.forEach((field, idx) => {
      if (field instanceof HTMLTextAreaElement) {
        field.setAttribute('enterkeyhint', 'enter');
        return;
      }
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) {
        const isLast = idx === fields.length - 1;
        field.setAttribute('enterkeyhint', isLast ? 'done' : 'next');
      }
    });
  });
}

/**
 * Advances focus to the next eligible editable field in the same form/dialog/container.
 * On the final field, submits the enclosing form or clicks [data-kb-submit="true"] if present.
 */
export function focusNextEditableField(
  currentEl: HTMLElement,
  fallbackContainer: HTMLElement
): boolean {
  const scope = resolveScope(currentEl, fallbackContainer);
  const fields = getOrderedEditableFields(scope);
  const idx = fields.indexOf(currentEl);

  if (idx >= 0 && idx < fields.length - 1) {
    const next = fields[idx + 1];
    next.focus();
    try {
      next.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } catch {
      // ignore on older WebViews
    }
    return true;
  }

  // Last field in scope: trigger form submit or explicit submit button
  const form = currentEl.closest('form');
  if (form && fallbackContainer.contains(form)) {
    if (typeof form.requestSubmit === 'function') {
      form.requestSubmit();
      return false;
    }
    const submitBtn = form.querySelector<HTMLButtonElement>('button[type="submit"]:not(:disabled)');
    if (submitBtn) {
      submitBtn.click();
      return false;
    }
  }

  const explicitSubmit = scope.querySelector<HTMLButtonElement>(
    'button[data-kb-submit="true"]:not(:disabled)'
  );
  if (explicitSubmit) {
    explicitSubmit.click();
  }
  return false;
}

function setNativeValueAndDispatch(
  el: HTMLInputElement | HTMLTextAreaElement,
  nextValue: string,
  caretPos: number | null,
  syntheticGuard: Set<HTMLElement>
): void {
  const proto =
    el instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  syntheticGuard.add(el);
  try {
    if (setter) {
      setter.call(el, nextValue);
    } else {
      el.value = nextValue;
    }
    if (caretPos !== null) {
      try {
        el.setSelectionRange(caretPos, caretPos);
      } catch {
        // ignore for input types that do not support selection range (email/tel/number)
      }
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  } finally {
    syntheticGuard.delete(el);
  }
}

/**
 * Attaches delegated mobile keyboard navigation to a container element:
 * - Mobile keyboard Enter key acts as "Next" across inputs/selects (and submits on the last field).
 * - Double space ('  ') in single-line inputs acts as Enter ("Next" / submit), stripping the extra spaces.
 * - Double space ('  ') in textareas inserts a newline ('\n') unless the textarea handles it inline.
 */
export function attachMobileKeyboardFlow(container: HTMLElement): () => void {
  const prevValues = new WeakMap<HTMLElement, string>();
  const composingEls = new WeakSet<HTMLElement>();
  const syntheticGuard = new Set<HTMLElement>();

  const recordPrevValue = (target: EventTarget | null) => {
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
      prevValues.set(target, target.value);
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    recordPrevValue(e.target);
    syncEnterKeyHints(container);
  };

  const handleCompositionStart = (e: CompositionEvent) => {
    if (e.target instanceof HTMLElement) {
      composingEls.add(e.target);
    }
  };

  const handleCompositionEnd = (e: CompositionEvent) => {
    if (e.target instanceof HTMLElement) {
      composingEls.delete(e.target);
      recordPrevValue(e.target);
    }
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLSelectElement)) return;
    if (target.getAttribute('data-kb-skip') === 'true') return;
    if (e.isComposing || composingEls.has(target) || e.keyCode === 229) return;
    if (e.key !== 'Enter' || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return;

    e.preventDefault();
    focusNextEditableField(target, container);
  };

  const handleInput = (e: Event) => {
    const target = e.target;
    if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
    if (syntheticGuard.has(target)) return;

    const prevValue = prevValues.get(target) ?? '';
    const rawNext = target.value;
    const isComposing =
      composingEls.has(target) || Boolean((e as InputEvent).isComposing);

    if (target instanceof HTMLTextAreaElement) {
      if (target.getAttribute('data-kb-handles-double-space') === 'true') {
        prevValues.set(target, rawNext);
        return;
      }
      const res = applyDoubleSpaceToNewline(rawNext, prevValue, target.selectionStart, {
        isComposing
      });
      if (res.transformed) {
        prevValues.set(target, res.value);
        setNativeValueAndDispatch(target, res.value, res.caretPos, syntheticGuard);
        return;
      }
      prevValues.set(target, rawNext);
      return;
    }

    // Single-line input: double space reacts as Enter ("Next" field)
    const inputType = (target.type || 'text').toLowerCase();
    if (
      NON_DOUBLE_SPACE_INPUT_TYPES.has(inputType) ||
      target.getAttribute('data-kb-skip') === 'true' ||
      target.getAttribute('data-kb-no-double-space') === 'true'
    ) {
      prevValues.set(target, rawNext);
      return;
    }

    const res = consumeDoubleSpaceAsAdvance(rawNext, prevValue, target.selectionStart, {
      isComposing
    });
    if (res.triggered) {
      prevValues.set(target, res.value);
      setNativeValueAndDispatch(target, res.value, res.caretPos, syntheticGuard);
      focusNextEditableField(target, container);
      return;
    }

    prevValues.set(target, rawNext);
  };

  syncEnterKeyHints(container);

  container.addEventListener('focusin', handleFocusIn);
  container.addEventListener('compositionstart', handleCompositionStart);
  container.addEventListener('compositionend', handleCompositionEnd);
  container.addEventListener('keydown', handleKeyDown);
  container.addEventListener('input', handleInput);

  let rafId = 0;
  const observer =
    typeof MutationObserver !== 'undefined'
      ? new MutationObserver(() => {
          if (rafId) return;
          rafId = requestAnimationFrame(() => {
            rafId = 0;
            syncEnterKeyHints(container);
          });
        })
      : null;

  observer?.observe(container, { childList: true, subtree: true });

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    observer?.disconnect();
    container.removeEventListener('focusin', handleFocusIn);
    container.removeEventListener('compositionstart', handleCompositionStart);
    container.removeEventListener('compositionend', handleCompositionEnd);
    container.removeEventListener('keydown', handleKeyDown);
    container.removeEventListener('input', handleInput);
  };
}

/**
 * React hook that attaches mobile keyboard Enter-as-Next & double-space-as-Enter
 * behavior to every editable entry field inside the referenced panel/register.
 */
export function useMobileKeyboardFlow<T extends HTMLElement>(
  ref: RefObject<T | null>,
  enabled = true
): void {
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    return attachMobileKeyboardFlow(el);
  }, [ref, enabled]);
}
