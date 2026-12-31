import React from 'react';
import { Sparkles } from 'lucide-react';
import type { MunshiViewProps } from './MunshiView';
import { isOwnerEmail } from '../../utils/authUtils';

interface MunshiFloatingDrawerProps extends Omit<MunshiViewProps, 'compactMode' | 'onExpandFull'> {
  hidden?: boolean;
  /** Lift above another screen's own FAB (e.g. Ledger) so they never overlap. */
  lifted?: boolean;
  onOpenFullMunshi: () => void;
}

export const MunshiFloatingDrawer: React.FC<MunshiFloatingDrawerProps> = ({
  hidden = false,
  lifted = false,
  onOpenFullMunshi,
  ...viewProps
}) => {
  if (hidden || !viewProps.isVerifiedOwner || !isOwnerEmail(viewProps.userEmail)) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={onOpenFullMunshi}
      aria-label="Open Munshi assistant"
      data-testid="munshi-fab"
      className={`fixed z-40 end-4 ${lifted ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+5.75rem)] sm:bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]' : 'bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]'} w-13 h-13 min-w-[52px] min-h-[52px] rounded-full bg-[#1a73e8] hover:bg-[#1557b0] dark:bg-[#8ab4f8] dark:hover:bg-[#aecbfa] text-white dark:text-[#0d1117] shadow-lg flex items-center justify-center cursor-pointer active:scale-95 transition-transform print:hidden`}
    >
      <Sparkles className="w-6 h-6" />
    </button>
  );
};
