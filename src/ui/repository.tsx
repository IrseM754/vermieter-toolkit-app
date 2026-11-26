/**
 * Gives React components access to the repository (local IndexedDB only, CLAUDE.md §6).
 * One database per browser profile; tests get a fresh profile each.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { VermieterDb } from '../storage/db';
import { createRepository, type Repository } from '../storage/repository';

const RepositoryContext = createContext<Repository | null>(null);

let defaultRepository: Repository | undefined;
function getDefaultRepository(): Repository {
  defaultRepository ??= createRepository(new VermieterDb());
  return defaultRepository;
}

export function RepositoryProvider({ children }: { children: ReactNode }) {
  return (
    <RepositoryContext.Provider value={getDefaultRepository()}>
      {children}
    </RepositoryContext.Provider>
  );
}

export function useRepository(): Repository {
  const repository = useContext(RepositoryContext);
  if (!repository) throw new Error('useRepository must be used inside <RepositoryProvider>');
  return repository;
}

export type Loadable<T> =
  { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T };

/**
 * Load data once per `key`; errors become a German message instead of a crash. The result is
 * stored together with its key, so a new key shows "loading" without resetting state in the effect.
 */
export function useLoad<T>(load: () => Promise<T>, key: string): Loadable<T> {
  const [stored, setStored] = useState<{ key: string; value: Loadable<T> }>();
  useEffect(() => {
    let active = true;
    load().then(
      (data) => {
        if (active) setStored({ key, value: { state: 'ready', data } });
      },
      (error: unknown) => {
        if (active) setStored({ key, value: { state: 'error', message: errorMessage(error) } });
      },
    );
    return () => {
      active = false;
    };
    // `load` is recreated on every render; `key` says when the data really needs reloading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return stored?.key === key ? stored.value : { state: 'loading' };
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Unbekannter Fehler';
}
