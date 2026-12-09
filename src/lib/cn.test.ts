import { describe, expect, it } from 'vitest'
import { cn } from './cn'

describe('cn', () => {
  it('mantém cor e tamanho de texto do design system juntos', () => {
    expect(cn('text-fg', 'text-h1')).toBe('text-fg text-h1')
  })
  it('resolve conflitos de classes', () => {
    expect(cn('px-2', 'px-4')).toBe('px-4')
    expect(cn('text-small', 'text-caption')).toBe('text-caption')
  })
})
