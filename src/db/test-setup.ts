import 'fake-indexeddb/auto'
import { db } from './schema'

// localStorage em memória para o ambiente Node dos testes.
if (typeof globalThis.localStorage === 'undefined' || typeof globalThis.localStorage.getItem !== 'function') {
  const store = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() {
        return store.size
      },
    },
  })
}

/** Limpa o banco e o localStorage entre testes. */
export async function resetDb() {
  await db.delete()
  await db.open()
  localStorage.clear()
}
