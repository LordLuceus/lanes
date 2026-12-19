// The app's own "are you sure?" dialog, in place of the browser's confirm(): it matches the
// other dialogs, says what will happen, and names its buttons after the action.
import { Dialog } from '@kobalte/core/dialog';
import { createContext, createSignal, useContext, type ParentProps } from 'solid-js';

export interface Question {
  /** The question itself: "Delete the column Backlog?" */
  title: string;
  /** What happens if they go ahead. */
  consequence: string;
  /** The name of the button that goes ahead: "Delete column". */
  action: string;
}
type Ask = (question: Question) => Promise<boolean>;

const ConfirmContext = createContext<Ask>();
/** Returns a function that asks a question and resolves to true only if the user goes ahead. */
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider(props: ParentProps) {
  // The last question stays in place while the dialog closes, so its text doesn't vanish mid-animation.
  const [question, setQuestion] = createSignal<Question>({ title: '', consequence: '', action: '' });
  const [open, setOpen] = createSignal(false);
  let settle: ((answer: boolean) => void) | undefined;
  let asker: Element | null = null;
  const ask: Ask = (q) =>
    new Promise((resolve) => {
      settle?.(false);
      settle = resolve;
      asker = document.activeElement;
      setQuestion(q);
      setOpen(true);
    });
  const close = (answer: boolean) => {
    setOpen(false);
    settle?.(answer);
    settle = undefined;
  };
  return (
    <ConfirmContext value={ask}>
      {props.children}
      {/* Closing by Escape or a click outside is a "no". Focus opens on Cancel, the first button. */}
      <Dialog open={open()} onOpenChange={(isOpen) => !isOpen && close(false)}>
        <Dialog.Portal>
          <Dialog.Overlay class="dialog-overlay" />
          <Dialog.Content
            class="dialog"
            onCloseAutoFocus={(e: Event) => {
              // The dialog has no trigger of its own, so put focus back on whatever asked.
              e.preventDefault();
              if (asker instanceof HTMLElement && asker.isConnected) asker.focus();
            }}
          >
            <Dialog.Title class="text-lg font-semibold break-words">{question().title}</Dialog.Title>
            <Dialog.Description class="mt-1 text-sm text-muted">{question().consequence}</Dialog.Description>
            <div class="mt-4 flex justify-end gap-2">
              <button type="button" class="btn" onClick={() => close(false)}>
                Cancel
              </button>
              <button type="button" class="btn btn-danger" onClick={() => close(true)}>
                {question().action}
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog>
    </ConfirmContext>
  );
}
