// A button that opens a form in a dialog: "New label", "New account". The button sits beside its
// section's heading, so adding something never means scrolling past the whole list first.
import { Dialog } from '@kobalte/core/dialog';
import { Show, createSignal, type ParentProps } from 'solid-js';

/** The children are the fields. Kobalte focuses the first one when the dialog opens. */
export function FormDialog(
  props: ParentProps<{
    /** The name of the button and the title of the dialog. */
    title: string;
    description?: string;
    /** The name of the button that submits. */
    submit: string;
    /** Does the work. Returns the reason if it was refused, or null when done: the dialog then closes. */
    onSubmit: (form: FormData) => Promise<string | null>;
  }>,
) {
  const [open, setOpen] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [busy, setBusy] = createSignal(false);
  const submit = async (e: SubmitEvent) => {
    e.preventDefault();
    setBusy(true);
    const problem = await props.onSubmit(new FormData(e.currentTarget as HTMLFormElement));
    setBusy(false);
    setError(problem);
    // Focus goes back to the button that opened the dialog.
    if (!problem) setOpen(false);
  };
  return (
    <Dialog
      open={open()}
      onOpenChange={(isOpen) => {
        setOpen(isOpen);
        if (isOpen) setError(null);
      }}
    >
      <Dialog.Trigger class="btn btn-primary">{props.title}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay class="dialog-overlay" />
        <Dialog.Content class="dialog max-h-[90dvh] overflow-y-auto">
          <Dialog.Title class="text-lg font-semibold">{props.title}</Dialog.Title>
          <Show when={props.description}>
            <Dialog.Description class="mt-1 text-sm text-muted">{props.description}</Dialog.Description>
          </Show>
          <form class="mt-4 flex flex-col gap-3" onSubmit={submit}>
            {props.children}
            <Show when={error()}>
              <p role="alert" class="text-sm text-danger">
                {error()}
              </p>
            </Show>
            <div class="flex justify-end gap-2">
              <button type="button" class="btn" onClick={() => setOpen(false)}>
                Cancel
              </button>
              <button class="btn btn-primary" type="submit" disabled={busy()}>
                {props.submit}
              </button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}
