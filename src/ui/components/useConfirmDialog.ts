import { useEffect, useRef, useState } from 'react';

/**
 * Open/closed state of an inline confirm dialog (T-49.21). When the dialog closes without leaving
 * the page, the focus goes back to the button that opened it, so keyboard users keep their place.
 */
export function useConfirmDialog() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) triggerRef.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return [open, setOpen, triggerRef] as const;
}
