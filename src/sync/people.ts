/**
 * Pessoas com acesso à planilha (vem do script a cada sincronização).
 * Guardada no aparelho para mostrar "quem lançou" mesmo offline.
 */
import { useSyncExternalStore } from 'react'
import type { Person } from './api'

const STORAGE_KEY = 'cg.people'
const listeners = new Set<() => void>()
let cache: Person[] | null = null

function read(): Person[] {
  if (cache) return cache
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]') as unknown
    cache = Array.isArray(parsed)
      ? parsed.filter((p): p is Person => !!p && typeof p.id === 'string' && typeof p.name === 'string')
      : []
  } catch {
    cache = []
  }
  return cache
}

export function loadPeople(): Person[] {
  return read()
}

export function savePeople(people: Person[] | undefined | null): void {
  const next = Array.isArray(people) ? people : []
  if (JSON.stringify(next) === JSON.stringify(read())) return
  cache = next
  try {
    if (next.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore */
  }
  for (const l of [...listeners]) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Todas as pessoas (inclusive removidas, para não perder o nome nos lançamentos antigos). */
export function usePeople(): Person[] {
  return useSyncExternalStore(subscribe, read, read)
}

/** Primeiro nome, para chips e etiquetas curtas. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? name
}

/** Iniciais para o avatar ("Ana Clara" → "AC", "Gustavo" → "G"). */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = [...parts[0]][0] ?? ''
  const last = parts.length > 1 ? ([...parts[parts.length - 1]][0] ?? '') : ''
  return (first + last).toLocaleUpperCase('pt-BR')
}

/** Há mais de uma pessoa ativa? (Só então vale mostrar autor e filtro.) */
export function isShared(people: Person[]): boolean {
  return people.filter((p) => !p.removed).length > 1
}

/** Para testes. */
export function __resetPeople() {
  cache = null
}
