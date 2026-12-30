import React, { useState } from 'react';
import { MessageSquareText, X } from 'lucide-react';
import { MunshiView, type MunshiViewProps } from './MunshiView';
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
  const [open, setOpen] = useState(false);

  if (hidden || !viewProps.isVerifiedOwner || !isOwnerEmail(viewProps.userEmail)) {
    return null;
  }

  return (
    <>
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Munshi AI quick assistant"
          data-testid="munshi-fab"
          className={`fixed z-40 end-4 ${lifted ? 'bottom-[calc(env(safe-area-inset-bottom,0px)+5.75rem)] sm:bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]' : 'bottom-[calc(env(safe-area-inset-bottom,0px)+1.25rem)]'} w-13 h-13 min-w-[52px] min-h-[52px] rounded-2xl bg-[#0f2942] dark:bg-emerald-700 text-white shadow-lg border border-white/15 flex items-center justify-center cursor-pointer active:scale-95 transition-transform print:hidden`}
        >
          <MessageSquareText className="w-6 h-6" />
        </button>
      )}

      {open && (
        <div
          onClick={() => setOpen(false)}
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-end justify-end p-0 pb-[env(safe-area-inset-bottom,0px)] sm:p-4 print:hidden"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg h-[82dvh] sm:h-[78dvh] bg-[#fdfbf7] dark:bg-[#0f1115] rounded-t-3xl sm:rounded-3xl border border-[#ddd9c6] dark:border-[#2d313b] shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-end px-3 pt-2 pb-0 shrink-0">
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Munshi drawer"
                className="p-2 rounded-xl text-[#6f705c] hover:text-[#26271d] dark:text-slate-400 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-hidden">
              <MunshiView
                {...viewProps}
                compactMode={true}
                onExpandFull={() => {
                  setOpen(false);
                  onOpenFullMunshi();
                }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
};
