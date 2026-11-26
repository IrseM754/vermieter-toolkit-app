/**
 * Return to the wizard after editing the property or a tenancy from it (T-49.13, review M13).
 * The path travels as ?zurueck=…; only wizard paths of this app are accepted, so a crafted link
 * cannot send the user anywhere else.
 */
import { useSearchParams } from 'react-router-dom';

export const RETURN_PARAM = 'zurueck';

const WIZARD_PATH = /^\/abrechnung\/[A-Za-z0-9-]{1,100}\/[a-z]{1,30}$/;

export function safeReturnPath(raw: string | null | undefined): string | undefined {
  return raw && WIZARD_PATH.test(raw) ? raw : undefined;
}

/** `to` with the return path attached (nothing attached if the return path is not safe). */
export function withReturn(to: string, returnPath: string | undefined): string {
  const safe = safeReturnPath(returnPath);
  if (!safe) return to;
  return `${to}${to.includes('?') ? '&' : '?'}${RETURN_PARAM}=${encodeURIComponent(safe)}`;
}

export function useReturnPath(): string | undefined {
  const [params] = useSearchParams();
  return safeReturnPath(params.get(RETURN_PARAM));
}
