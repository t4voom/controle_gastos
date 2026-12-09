import { describe, expect, it } from 'vitest'
import { defaultCategories } from '@/domain/categories'
import type { Category } from '@/domain/types'
import { parseEntry } from './parseEntry'

// Quarta-feira, 9 de dezembro de 2026, 10h.
const NOW = new Date(2026, 11, 9, 10, 0, 0)
const categories = defaultCategories()
const parse = (text: string, cats: Category[] = categories) => parseEntry(text, { categories: cats, now: NOW })

describe('parseEntry — casos pedidos', () => {
  it('"25 gasolina" → R$ 25,00 em Transporte, hoje', () => {
    const r = parse('25 gasolina')
    expect(r.amountCents).toBe(2500)
    expect(r.description).toBe('Gasolina')
    expect(r.category.id).toBe('cat-transporte')
    expect(r.categoryMatched).toBe(true)
    expect(r.type).toBe('expense')
    expect(r.date).toBe('2026-12-09')
    expect(r.dateLabel).toBe('Hoje')
    expect(r.valid).toBe(true)
  })

  it('"gasolina 25" → a ordem não importa', () => {
    const r = parse('gasolina 25')
    expect(r.amountCents).toBe(2500)
    expect(r.category.id).toBe('cat-transporte')
    expect(r.description).toBe('Gasolina')
  })

  it('aceita vírgula e ponto como decimal', () => {
    expect(parse('12,50 almoço').amountCents).toBe(1250)
    expect(parse('12.50 almoço').amountCents).toBe(1250)
    expect(parse('12,50 almoço').category.id).toBe('cat-alimentacao')
    expect(parse('almoço 12.5').amountCents).toBe(1250)
  })

  it('"18 uber ontem" → data de ontem', () => {
    const r = parse('18 uber ontem')
    expect(r.amountCents).toBe(1800)
    expect(r.date).toBe('2026-12-08')
    expect(r.dateLabel).toBe('Ontem')
    expect(r.description).toBe('Uber')
    expect(r.category.id).toBe('cat-transporte')
  })

  it('"40 mercado sexta" → última sexta-feira', () => {
    const r = parse('40 mercado sexta')
    expect(r.date).toBe('2026-12-04')
    expect(r.description).toBe('Mercado')
    expect(r.category.id).toBe('cat-mercado')
    expect(r.dateLabel).toBe('sex, 04/12')
  })

  it('"150 presente 05/12" → data específica', () => {
    const r = parse('150 presente 05/12')
    expect(r.amountCents).toBe(15000)
    expect(r.date).toBe('2026-12-05')
    expect(r.category.id).toBe('cat-presentes')
    expect(r.description).toBe('Presente')
  })

  it('"+3000 salário" → entrada', () => {
    const r = parse('+3000 salário')
    expect(r.amountCents).toBe(300000)
    expect(r.type).toBe('income')
    expect(r.typeExplicit).toBe(true)
    expect(r.category.id).toBe('cat-salario')
    expect(r.description).toBe('Salário')
  })

  it('"recebi 3000 salário" → entrada, sem "recebi" na descrição', () => {
    const r = parse('recebi 3000 salário')
    expect(r.amountCents).toBe(300000)
    expect(r.type).toBe('income')
    expect(r.description).toBe('Salário')
  })

  it('forma de pagamento: pix e crédito', () => {
    const pix = parse('30 pizza pix')
    expect(pix.payment).toBe('pix')
    expect(pix.description).toBe('Pizza')
    expect(pix.category.id).toBe('cat-alimentacao')

    const credito = parse('30 pizza crédito')
    expect(credito.payment).toBe('credito')
    expect(credito.description).toBe('Pizza')
  })

  it('"200 tênis 3x" → 3 parcelas, valor total R$ 200', () => {
    const r = parse('200 tênis 3x')
    expect(r.amountCents).toBe(20000)
    expect(r.installments).toBe(3)
    expect(r.description).toBe('Tênis')
    expect(r.category.id).toBe('cat-compras')
  })
})

describe('parseEntry — variações', () => {
  it('pagamento com preposição e "cartão de crédito"', () => {
    expect(parse('30 pizza no pix').description).toBe('Pizza')
    expect(parse('30 pizza no pix').payment).toBe('pix')
    const r = parse('120 jantar cartão de crédito')
    expect(r.payment).toBe('credito')
    expect(r.description).toBe('Jantar')
    expect(parse('50 farmácia no débito').payment).toBe('debito')
    expect(parse('20 pão dinheiro').payment).toBe('dinheiro')
    expect(parse('300 luz boleto').payment).toBe('boleto')
  })

  it('parcelas escritas de outras formas', () => {
    expect(parse('600 celular em 6x').installments).toBe(6)
    expect(parse('600 celular em 6x').description).toBe('Celular')
    expect(parse('900 sofá 10 vezes').installments).toBe(10)
    expect(parse('900 sofá parcelado em 3x sem juros').installments).toBe(3)
    expect(parse('900 sofá parcelado em 3x sem juros').description).toBe('Sofá')
    expect(parse('100 algo 1x').installments).toBe(1)
  })

  it('entrada nunca é parcelada', () => {
    expect(parse('+3000 salário 3x').installments).toBe(1)
  })

  it('datas relativas e dias da semana', () => {
    expect(parse('10 café hoje').date).toBe('2026-12-09')
    expect(parse('10 café anteontem').date).toBe('2026-12-07')
    expect(parse('10 café segunda').date).toBe('2026-12-07')
    expect(parse('10 café na segunda-feira').date).toBe('2026-12-07')
    expect(parse('10 café na segunda-feira').description).toBe('Café')
    expect(parse('10 café sexta passada').date).toBe('2026-12-04')
    // Mesmo dia da semana de hoje (quarta) → a quarta anterior.
    expect(parse('10 café quarta').date).toBe('2026-12-02')
    expect(parse('10 café sábado').date).toBe('2026-12-05')
    expect(parse('10 café domingo').date).toBe('2026-12-06')
  })

  it('datas numéricas com e sem ano', () => {
    expect(parse('80 jantar 28/11/2025').date).toBe('2025-11-28')
    expect(parse('80 jantar 28/11/25').date).toBe('2025-11-28')
    expect(parse('80 jantar 1/12').date).toBe('2026-12-01')
    // Data futura distante sem ano → ano passado
    expect(parse('80 jantar 15/03').date).toBe('2026-03-15')
    expect(parse('80 jantar 20/12').date).toBe('2026-12-20')
    expect(parse('80 jantar dia 5').date).toBe('2026-12-05')
    expect(parse('80 jantar dia 20').date).toBe('2026-11-20')
  })

  it('data inválida vira texto', () => {
    const r = parse('80 jantar 31/02')
    expect(r.date).toBe('2026-12-09')
    expect(r.dateExplicit).toBe(false)
  })

  it('valores com milhar e "k"', () => {
    expect(parse('1.234,56 aluguel').amountCents).toBe(123456)
    expect(parse('1.500 aluguel').amountCents).toBe(150000)
    expect(parse('1,234.56 aluguel').amountCents).toBe(123456)
    expect(parse('+3k salário').amountCents).toBe(300000)
    expect(parse('+1,5k freela').amountCents).toBe(150000)
  })

  it('vários números: o maior é o valor, os outros ficam na descrição', () => {
    const r = parse('2 pizzas 50')
    expect(r.amountCents).toBe(5000)
    expect(r.description).toBe('2 pizzas')
    expect(r.category.id).toBe('cat-alimentacao')
  })

  it('número marcado com R$ tem prioridade', () => {
    const r = parse('3 cervejas R$ 2')
    expect(r.amountCents).toBe(200)
    expect(r.description).toBe('3 cervejas')
  })

  it('"uber eats" vence "uber" se aprendido (palavra-chave mais específica)', () => {
    const cats = categories.map((c) => (c.id === 'cat-alimentacao' ? { ...c, keywords: [...c.keywords, 'uber eats'] } : c))
    expect(parse('45 uber eats', cats).category.id).toBe('cat-alimentacao')
    expect(parse('45 uber', cats).category.id).toBe('cat-transporte')
  })

  it('plural simples reconhece a palavra-chave', () => {
    expect(parse('30 pizzas').category.id).toBe('cat-alimentacao')
    expect(parse('80 remédios').category.id).toBe('cat-saude')
  })

  it('"paguei" e "gastei" são removidos da descrição', () => {
    expect(parse('paguei 120 internet').description).toBe('Internet')
    expect(parse('paguei 120 internet').category.id).toBe('cat-contas')
    expect(parse('gastei 15 no estacionamento').description).toBe('Estacionamento')
  })

  it('"-50 mercado" é gasto explícito', () => {
    const r = parse('-50 mercado')
    expect(r.type).toBe('expense')
    expect(r.typeExplicit).toBe(true)
    expect(r.amountCents).toBe(5000)
  })

  it('categoria de entrada define o tipo mesmo sem "+"', () => {
    expect(parse('3000 salário').type).toBe('income')
    expect(parse('500 reembolso').type).toBe('income')
  })

  it('descrições com várias palavras', () => {
    const r = parse('45 almoço no shopping com a Ana ontem')
    expect(r.description).toBe('Almoço no shopping com a Ana')
    expect(r.category.id).toBe('cat-alimentacao')
    expect(r.date).toBe('2026-12-08')
  })
})

describe('parseEntry — casos estranhos', () => {
  it('só número → válido, cai em Outros', () => {
    const r = parse('25')
    expect(r.amountCents).toBe(2500)
    expect(r.description).toBe('')
    expect(r.category.id).toBe('cat-outros')
    expect(r.categoryMatched).toBe(false)
    expect(r.valid).toBe(true)
  })

  it('sem número → inválido, mas reconhece a categoria', () => {
    const r = parse('gasolina')
    expect(r.amountCents).toBeNull()
    expect(r.valid).toBe(false)
    expect(r.category.id).toBe('cat-transporte')
  })

  it('texto vazio ou só espaços', () => {
    for (const text of ['', '   ']) {
      const r = parse(text)
      expect(r.valid).toBe(false)
      expect(r.amountCents).toBeNull()
      expect(r.description).toBe('')
    }
  })

  it('"R$" junto, separado, sozinho', () => {
    expect(parse('R$25 gasolina').amountCents).toBe(2500)
    expect(parse('R$ 25 gasolina').amountCents).toBe(2500)
    expect(parse('r$ 12,90 lanche').amountCents).toBe(1290)
    expect(parse('gasolina 25 reais').amountCents).toBe(2500)
    expect(parse('gasolina 25 reais').description).toBe('Gasolina')
    const alone = parse('R$')
    expect(alone.valid).toBe(false)
    expect(alone.description).toBe('')
  })

  it('maiúsculas', () => {
    const r = parse('25 GASOLINA')
    expect(r.category.id).toBe('cat-transporte')
    expect(r.description).toBe('GASOLINA')
    expect(parse('18 UBER ONTEM').date).toBe('2026-12-08')
    expect(parse('30 Pizza PIX').payment).toBe('pix')
  })

  it('acentos opcionais', () => {
    expect(parse('12 almoco').category.id).toBe('cat-alimentacao')
    expect(parse('5 onibus').category.id).toBe('cat-transporte')
    expect(parse('80 farmacia').category.id).toBe('cat-saude')
    expect(parse('30 pizza credito').payment).toBe('credito')
    expect(parse('20 cafe terça').date).toBe('2026-12-08')
    expect(parse('20 café amanhã').date).toBe('2026-12-10')
  })

  it('não reconhecido → Outros', () => {
    const r = parse('15 açaí')
    expect(r.category.id).toBe('cat-outros')
    expect(r.categoryMatched).toBe(false)
    expect(r.description).toBe('Açaí')
  })

  it('zero não é válido', () => {
    expect(parse('0 nada').valid).toBe(false)
  })

  it('pontuação solta não atrapalha', () => {
    const r = parse('gasolina, 25!')
    expect(r.amountCents).toBe(2500)
    expect(r.description).toBe('Gasolina')
  })

  it('palavras que contêm palavras-chave não confundem ("gasolina" ≠ "gás")', () => {
    expect(parse('100 gás').category.id).toBe('cat-contas')
    expect(parse('100 gasolina').category.id).toBe('cat-transporte')
    expect(parse('40 barbeiro').category.id).toBe('cat-compras')
  })

  it('categoria excluída não é usada', () => {
    const cats = categories.map((c) => (c.id === 'cat-transporte' ? { ...c, deleted: true } : c))
    expect(parse('25 gasolina', cats).category.id).toBe('cat-outros')
  })
})
