import 'fake-indexeddb/auto'
import { db } from './schema'

/** Limpa o banco entre testes. */
export async function resetDb() {
  await db.delete()
  await db.open()
}
