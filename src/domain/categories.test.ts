import { describe, expect, it } from 'vitest'
import { categorize, defaultCategories, keywordFromDescription, learnCategory, OUTROS_ID, resolveCategory } from './categories'

const cats = defaultCategories()

describe('categorias padrão', () => {
  it('tem ids fixos e únicos, incluindo Outros', () => {
    const ids = cats.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain(OUTROS_ID)
    for (const name of ['Alimentação', 'Mercado', 'Transporte', 'Carro/Moto', 'Lazer', 'Saúde', 'Casa', 'Contas', 'Compras', 'Educação', 'Assinaturas', 'Presentes', 'Outros']) {
      expect(cats.some((c) => c.name === name)).toBe(true)
    }
  })
  it('cada chamada devolve cópias independentes', () => {
    const a = defaultCategories()
    a[0].keywords.push('x')
    expect(defaultCategories()[0].keywords).not.toContain('x')
  })
  it('resolveCategory cai em Outros quando a categoria não existe ou foi excluída', () => {
    const map = new Map(cats.map((c) => [c.id, c]))
    expect(resolveCategory(map, 'nao-existe').id).toBe(OUTROS_ID)
    map.set('cat-lazer', { ...map.get('cat-lazer')!, deleted: true })
    expect(resolveCategory(map, 'cat-lazer').id).toBe(OUTROS_ID)
  })
})

describe('categorize', () => {
  it('reconhece pelo nome da categoria', () => {
    expect(categorize('lazer no fim de semana', cats)?.category.id).toBe('cat-lazer')
    expect(categorize('Carro', cats)?.category.id).toBe('cat-carro')
  })
  it('palavra-chave com várias palavras', () => {
    expect(categorize('Pão de açúcar', cats)?.category.id).toBe('cat-mercado')
    expect(categorize('pão', cats)?.category.id).toBe('cat-alimentacao')
    expect(categorize('troca de óleo', cats)?.category.id).toBe('cat-carro')
  })
  it('sem correspondência', () => {
    expect(categorize('açaí', cats)).toBeNull()
    expect(categorize('', cats)).toBeNull()
  })
})

describe('aprendizado', () => {
  it('"açaí" de Outros para Alimentação: da próxima vez acerta', () => {
    const changed = learnCategory(cats, 'Açaí', 'cat-alimentacao')
    expect(changed).toHaveLength(1)
    expect(changed[0].id).toBe('cat-alimentacao')
    expect(changed[0].keywords).toContain('açaí')
    const next = cats.map((c) => changed.find((x) => x.id === c.id) ?? c)
    expect(categorize('açaí', next)?.category.id).toBe('cat-alimentacao')
    expect(categorize('acai', next)?.category.id).toBe('cat-alimentacao')
  })

  it('move a palavra-chave de uma categoria para outra', () => {
    const withAcai = cats.map((c) => (c.id === 'cat-alimentacao' ? { ...c, keywords: [...c.keywords, 'açaí'] } : c))
    const changed = learnCategory(withAcai, 'açaí', 'cat-lazer')
    const ids = changed.map((c) => c.id).sort()
    expect(ids).toEqual(['cat-alimentacao', 'cat-lazer'])
    const next = withAcai.map((c) => changed.find((x) => x.id === c.id) ?? c)
    expect(categorize('açaí', next)?.category.id).toBe('cat-lazer')
    expect(next.find((c) => c.id === 'cat-alimentacao')!.keywords).not.toContain('açaí')
  })

  it('"uber eats" aprendido em Alimentação vence "uber" de Transporte', () => {
    const changed = learnCategory(cats, 'Uber eats', 'cat-alimentacao')
    const next = cats.map((c) => changed.find((x) => x.id === c.id) ?? c)
    expect(categorize('uber eats', next)?.category.id).toBe('cat-alimentacao')
    expect(categorize('uber', next)?.category.id).toBe('cat-transporte')
  })

  it('não muda nada se já acerta', () => {
    expect(learnCategory(cats, 'gasolina', 'cat-transporte')).toEqual([])
  })

  it('ignora descrições vazias ou só com números', () => {
    expect(learnCategory(cats, '', 'cat-lazer')).toEqual([])
    expect(learnCategory(cats, '123', 'cat-lazer')).toEqual([])
  })

  it('limpa a descrição para virar palavra-chave', () => {
    expect(keywordFromDescription('  Açaí   da Praça 2 ')).toBe('açaí da praça')
  })
})
