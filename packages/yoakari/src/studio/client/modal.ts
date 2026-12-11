// The studio's dialogs are native modal <dialog>s, shown while their component is mounted: the page behind can't
// be focused or clicked, and focus goes back to where it was (the 提交 button, the editor…) once the dialog goes.
// Esc and a click on the dimmed page around the box ask `dismiss`, which may refuse (a commit under way, or the
// "open in another tab" notice, which has no way out but its button). `outside: false` keeps a long form (the
// wizard) open on a stray click beside it.
import type { Attachment } from 'svelte/attachments';

export function modal(dismiss?: () => void, { outside = true } = {}): Attachment<HTMLDialogElement> {
  return (dialog) => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    let leaving = false;
    dialog.showModal();
    const onCancel = (e: Event) => {
      e.preventDefault();
      dismiss?.();
    };
    // the dialog covers the window; a press on it outside the box is a press on the dimmed page
    const onClick = (e: MouseEvent) => {
      if (outside && e.target === dialog) dismiss?.();
    };
    // Chrome closes a dialog outright on a second Esc that `cancel` refused: one that must stay comes back
    const onClose = () => {
      if (leaving) return;
      dismiss?.();
      queueMicrotask(() => {
        if (!leaving && dialog.isConnected && !dialog.open) dialog.showModal();
      });
    };
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('click', onClick);
    dialog.addEventListener('close', onClose);
    return () => {
      leaving = true;
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('click', onClick);
      dialog.removeEventListener('close', onClose);
      if (dialog.open) dialog.close();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  };
}
