/**
 * Shared writing & keyboard shortcuts for both Addas:
 * - Double space ('  ') typed consecutively converts into a newline ('\n')
 *   safely across desktop keyboards and mobile/Urdu IMEs.
 * - Pressing End triggers the wizard's Next Page action.
 */

export interface DoubleSpaceTransformResult {
  value: string;
  caretPos: number | null;
  transformed: boolean;
}

export function applyDoubleSpaceToNewline(
  rawNext: string,
  prevValue: string,
  selectionStart: number | null,
  options?: { isComposing?: boolean }
): DoubleSpaceTransformResult {
  if (options?.isComposing) {
    return { value: rawNext, caretPos: selectionStart, transformed: false };
  }
  // Only transform single-character forward insertions so backspace/paste never get altered.
  if (rawNext.length !== prevValue.length + 1) {
    return { value: rawNext, caretPos: selectionStart, transformed: false };
  }

  const caret =
    typeof selectionStart === 'number' && selectionStart >= 2
      ? selectionStart
      : rawNext.length;

  if (caret >= 2 && rawNext.slice(caret - 2, caret) === '  ') {
    const value = `${rawNext.slice(0, caret - 2)}\n${rawNext.slice(caret)}`;
    return { value, caretPos: caret - 1, transformed: true };
  }

  return { value: rawNext, caretPos: selectionStart, transformed: false };
}

export function isEndAdvanceKey(e: {
  key: string;
  shiftKey?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  keyCode?: number;
  nativeEvent?: { isComposing?: boolean };
}): boolean {
  if (e.nativeEvent?.isComposing || e.keyCode === 229) return false;
  return (
    e.key === 'End' &&
    !e.shiftKey &&
    !e.ctrlKey &&
    !e.altKey &&
    !e.metaKey
  );
}
