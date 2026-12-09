/**
 * Mescla registros vindos da planilha com o banco local.
 * Regra única (last-write-wins): vence o `updatedAt` mais recente.
 */
import { db, outboxKey } from '@/db/schema'
import type { SyncFields, TableName, TableRecordMap } from '@/domain/types'
import { monotonicMs } from '@/lib/id'

export type MergeDecision = 'take-remote' | 'keep-local' | 'same'

export function decide(local: SyncFields | undefined, remote: SyncFields): MergeDecision {
  if (!local) return 'take-remote'
  const l = Date.parse(local.updatedAt)
  const r = Date.parse(remote.updatedAt)
  if (r > l) return 'take-remote'
  if (r < l) return 'keep-local'
  return 'same'
}

export interface MergeStats {
  received: number
  applied: number
  keptLocal: number
}

/** Aplica registros remotos numa tabela local (atômico). */
export async function applyRemote<T extends TableName>(table: T, remote: TableRecordMap[T][]): Promise<MergeStats> {
  const stats: MergeStats = { received: remote.length, applied: 0, keptLocal: 0 }
  if (remote.length === 0) return stats
  const target = db.tableOf(table)
  await db.transaction('rw', db.table(table), db.outbox, async () => {
    const locals = await target.bulkGet(remote.map((r) => r.id))
    const toPut: TableRecordMap[T][] = []
    const outboxDrop: string[] = []
    const outboxAdd: string[] = []
    remote.forEach((rec, i) => {
      const decision = decide(locals[i], rec)
      if (decision === 'take-remote') {
        toPut.push(rec)
        // Se havia uma edição local pendente mais antiga, ela perdeu: sai da fila.
        outboxDrop.push(outboxKey(table, rec.id))
      } else if (decision === 'keep-local') {
        // O local é mais novo: garante que ele está na fila para subir.
        outboxAdd.push(rec.id)
        stats.keptLocal++
      }
    })
    if (toPut.length) await target.bulkPut(toPut)
    if (outboxDrop.length) await db.outbox.bulkDelete(outboxDrop)
    if (outboxAdd.length) {
      await db.outbox.bulkPut(outboxAdd.map((id) => ({ key: outboxKey(table, id), table, id, queuedAt: monotonicMs() })))
    }
    stats.applied = toPut.length
  })
  return stats
}
