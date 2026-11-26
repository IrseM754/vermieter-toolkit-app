import { useEffect, useRef } from 'react';

/**
 * Error box at the top of a form (T-49.17, review L3). It takes the focus each time a save fails
 * (`focusKey` is the errors state object, new on every failed save; `message` covers save errors), so keyboard and screen reader users learn about the problem at once.
 */
export function FormErrorSummary({ message, focusKey }: { message: string; focusKey: unknown }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
  }, [focusKey, message]);
  return (
    <div ref={ref} tabIndex={-1} role="alert" className="error-box">
      {message}
    </div>
  );
}
