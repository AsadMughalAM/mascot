/** Tiny persisted store for useSyncExternalStore. */
export function createStore<T extends object>(key: string, initial: T) {
  let state: T | null = null;
  const listeners = new Set<() => void>();
  const get = (): T => {
    if (state) return state;
    try {
      state = { ...initial, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
    } catch {
      state = initial;
    }
    return state as T;
  };
  return {
    get,
    initial: () => initial,
    set(change: Partial<T>) {
      state = { ...get(), ...change };
      try {
        localStorage.setItem(key, JSON.stringify(state));
      } catch {
        // Private browsing: keep the choice for this visit only.
      }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
