/** Pub/sub mínimo. Usado para avisar o motor de sync que algo mudou localmente. */
export function createEmitter<T = void>() {
  const listeners = new Set<(payload: T) => void>()
  return {
    on(listener: (payload: T) => void) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    emit(payload: T) {
      for (const l of [...listeners]) l(payload)
    },
  }
}

/** Disparado depois de qualquer gravação local que precisa ir para a planilha. */
export const localChanges = createEmitter()
