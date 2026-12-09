import { words } from '@/lib/text'
import type { Category, CategoryKind } from './types'

export const OUTROS_ID = 'cat-outros'

/** Data antiga de propósito: qualquer edição (local ou de outro aparelho) vence os padrões. */
export const SEED_TIMESTAMP = '2000-01-01T00:00:00.000Z'

interface SeedCategory {
  id: string
  name: string
  emoji: string
  color: string
  kind: CategoryKind
  keywords: string[]
}

/**
 * Categorias padrão. Os ids são fixos para que dois aparelhos que comecem do
 * zero não criem categorias duplicadas no servidor.
 */
const SEEDS: SeedCategory[] = [
  {
    id: 'cat-alimentacao',
    name: 'Alimentação',
    emoji: '🍔',
    color: '#f97316',
    kind: 'expense',
    keywords: [
      'almoço', 'jantar', 'lanche', 'café', 'café da manhã', 'pizza', 'hambúrguer', 'burger', 'ifood',
      'restaurante', 'padaria', 'pão', 'sorvete', 'pastel', 'sushi', 'japonês', 'marmita', 'bar', 'cerveja',
      'chopp', 'salgado', 'coxinha', 'esfiha', 'doce', 'delivery', 'rappi', 'mcdonalds', 'mc donalds',
      'burger king', 'churrasco', 'comida', 'refeição', 'self service', 'quentinha', 'cafeteria',
      'starbucks', 'lanchonete', 'pamonha', 'hot dog', 'cachorro quente', 'tapioca', 'pastelaria',
    ],
  },
  {
    id: 'cat-mercado',
    name: 'Mercado',
    emoji: '🛒',
    color: '#22c55e',
    kind: 'expense',
    keywords: [
      'mercado', 'supermercado', 'feira', 'hortifruti', 'sacolão', 'açougue', 'atacadão', 'assaí',
      'carrefour', 'pão de açúcar', 'compras do mês', 'rancho', 'mercearia', 'atacarejo', 'sams club',
      'quitanda', 'verdura', 'fruta', 'frutas',
    ],
  },
  {
    id: 'cat-transporte',
    name: 'Transporte',
    emoji: '⛽',
    color: '#3b82f6',
    kind: 'expense',
    keywords: [
      'gasolina', 'combustível', 'etanol', 'álcool', 'diesel', 'abastecer', 'posto', 'uber', '99pop',
      '99 taxi', 'táxi', 'ônibus', 'metrô', 'trem', 'passagem', 'estacionamento', 'pedágio', 'bilhete',
      'bilhete único', 'cabify', 'brt', 'vlt', 'zona azul', 'sem parar', 'veloe', 'recarga do bilhete',
    ],
  },
  {
    id: 'cat-carro',
    name: 'Carro/Moto',
    emoji: '🚗',
    color: '#06b6d4',
    kind: 'expense',
    keywords: [
      'oficina', 'mecânico', 'revisão', 'óleo', 'troca de óleo', 'pneu', 'ipva', 'licenciamento',
      'seguro do carro', 'seguro da moto', 'lavagem', 'lava jato', 'lava-jato', 'multa', 'peça', 'carro',
      'moto', 'funilaria', 'alinhamento', 'balanceamento', 'bateria do carro', 'detran', 'vistoria',
    ],
  },
  {
    id: 'cat-lazer',
    name: 'Lazer',
    emoji: '🎉',
    color: '#ec4899',
    kind: 'expense',
    keywords: [
      'cinema', 'show', 'ingresso', 'teatro', 'viagem', 'hotel', 'pousada', 'passeio', 'festa', 'balada',
      'jogo', 'game', 'steam', 'playstation', 'xbox', 'parque', 'praia', 'museu', 'boliche', 'airbnb',
      'karaokê', 'futebol', 'clube', 'role', 'rolê', 'happy hour',
    ],
  },
  {
    id: 'cat-saude',
    name: 'Saúde',
    emoji: '💊',
    color: '#ef4444',
    kind: 'expense',
    keywords: [
      'farmácia', 'drogaria', 'remédio', 'médico', 'consulta', 'exame', 'dentista', 'plano de saúde',
      'hospital', 'psicólogo', 'terapia', 'vacina', 'óculos', 'fisioterapia', 'academia', 'smartfit',
      'nutricionista', 'laboratório', 'pilates', 'suplemento', 'whey', 'droga raia', 'drogasil', 'pague menos',
    ],
  },
  {
    id: 'cat-casa',
    name: 'Casa',
    emoji: '🏠',
    color: '#eab308',
    kind: 'expense',
    keywords: [
      'aluguel', 'condomínio', 'iptu', 'móveis', 'móvel', 'faxina', 'diarista', 'limpeza', 'produto de limpeza',
      'reforma', 'material de construção', 'utensílios', 'decoração', 'manutenção', 'encanador',
      'eletricista', 'leroy merlin', 'tok stok', 'cama', 'colchão', 'pet', 'ração', 'veterinário', 'petshop',
    ],
  },
  {
    id: 'cat-contas',
    name: 'Contas',
    emoji: '💡',
    color: '#6366f1',
    kind: 'expense',
    keywords: [
      'luz', 'energia', 'conta de luz', 'água', 'conta de água', 'gás', 'internet', 'celular', 'telefone',
      'conta', 'fatura', 'plano do celular', 'tim', 'vivo', 'claro', 'sabesp', 'cemig', 'enel',
      'copel', 'light', 'tarifa', 'anuidade', 'seguro', 'imposto', 'darf', 'mei',
    ],
  },
  {
    id: 'cat-compras',
    name: 'Compras',
    emoji: '🛍️',
    color: '#f43f5e',
    kind: 'expense',
    keywords: [
      'roupa', 'roupas', 'tênis', 'sapato', 'camisa', 'camiseta', 'calça', 'vestido', 'shopping',
      'amazon', 'mercado livre', 'shopee', 'shein', 'aliexpress', 'magalu', 'americanas', 'loja',
      'perfume', 'maquiagem', 'cosmético', 'acessório', 'eletrônico', 'fone', 'notebook', 'cabelo',
      'barbeiro', 'salão', 'manicure', 'renner', 'riachuelo', 'c&a', 'zara', 'centauro', 'decathlon',
    ],
  },
  {
    id: 'cat-educacao',
    name: 'Educação',
    emoji: '📚',
    color: '#14b8a6',
    kind: 'expense',
    keywords: [
      'curso', 'faculdade', 'escola', 'livro', 'livros', 'mensalidade', 'material escolar', 'apostila',
      'udemy', 'alura', 'inglês', 'aula', 'matrícula', 'pós', 'pós-graduação', 'kindle', 'papelaria',
    ],
  },
  {
    id: 'cat-assinaturas',
    name: 'Assinaturas',
    emoji: '📺',
    color: '#a855f7',
    kind: 'expense',
    keywords: [
      'netflix', 'spotify', 'disney', 'disney+', 'amazon prime', 'prime video', 'hbo', 'max', 'youtube premium',
      'globoplay', 'icloud', 'google one', 'chatgpt', 'claude', 'assinatura', 'deezer', 'apple music',
      'paramount', 'crunchyroll', 'xbox game pass', 'game pass', 'ps plus', 'gympass', 'wellhub', 'mubi',
    ],
  },
  {
    id: 'cat-presentes',
    name: 'Presentes',
    emoji: '🎁',
    color: '#d946ef',
    kind: 'expense',
    keywords: ['presente', 'presentes', 'aniversário', 'lembrancinha', 'doação', 'dízimo', 'oferta', 'vaquinha', 'amigo secreto', 'natal'],
  },
  {
    id: OUTROS_ID,
    name: 'Outros',
    emoji: '📦',
    color: '#71717a',
    kind: 'expense',
    keywords: [],
  },
  {
    id: 'cat-salario',
    name: 'Salário',
    emoji: '💰',
    color: '#10b981',
    kind: 'income',
    keywords: ['salário', 'holerite', 'pagamento do mês', '13º', 'décimo terceiro', 'férias', 'adiantamento', 'pró-labore', 'plr'],
  },
  {
    id: 'cat-renda-extra',
    name: 'Renda extra',
    emoji: '💸',
    color: '#84cc16',
    kind: 'income',
    keywords: [
      'freela', 'freelance', 'venda', 'vendi', 'reembolso', 'rendimento', 'rendimentos', 'dividendos', 'juros',
      'cashback', 'bônus', 'comissão', 'pix recebido', 'restituição', 'aluguel recebido',
    ],
  },
]

export function defaultCategories(): Category[] {
  return SEEDS.map((s, i) => ({
    ...s,
    keywords: [...s.keywords],
    order: i,
    createdAt: SEED_TIMESTAMP,
    updatedAt: SEED_TIMESTAMP,
    deleted: false,
  }))
}

/** Categoria usada quando a original foi excluída ou não existe. */
export const FALLBACK_CATEGORY: Category = defaultCategories().find((c) => c.id === OUTROS_ID)!

export function resolveCategory(map: Map<string, Category>, id: string | null | undefined): Category {
  const found = id ? map.get(id) : undefined
  if (found && !found.deleted) return found
  return map.get(OUTROS_ID) ?? FALLBACK_CATEGORY
}

/* ────────────────────────────────────────────────────────────
 * Classificação por palavra-chave
 * ──────────────────────────────────────────────────────────── */

/** Plural simples: "pizzas" ~ "pizza". Aplicado dos dois lados da comparação. */
function singular(word: string): string {
  return word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word
}

/** Posição em que `needle` aparece dentro de `haystack` (ou -1). */
function indexOfSequence(haystack: string[], needle: string[]): number {
  if (needle.length === 0 || needle.length > haystack.length) return -1
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer
    }
    return i
  }
  return -1
}

export interface CategoryMatch {
  category: Category
  keyword: string
}

/**
 * Encontra a melhor categoria para um texto. A palavra-chave mais específica
 * (com mais palavras) vence — assim "uber eats" ganha de "uber". Empate: vence
 * a que aparece primeiro ("almoço no shopping" → Alimentação).
 */
export function categorize(text: string, categories: Category[]): CategoryMatch | null {
  const descWords = words(text).map(singular)
  if (descWords.length === 0) return null
  let best: { match: CategoryMatch; score: number; order: number } | null = null
  for (const category of categories) {
    if (category.deleted) continue
    const candidates = [...category.keywords, category.name]
    for (const keyword of candidates) {
      const kwWords = words(keyword).map(singular)
      const position = indexOfSequence(descWords, kwWords)
      if (position < 0) continue
      const score = kwWords.length * 1000 - position
      if (!best || score > best.score || (score === best.score && category.order < best.order)) {
        best = { match: { category, keyword }, score, order: category.order }
      }
    }
  }
  return best?.match ?? null
}

/** Texto que vira palavra-chave aprendida: "  Açaí  da Praça " → "açaí da praça". */
export function keywordFromDescription(description: string): string {
  return description
    .toLocaleLowerCase('pt-BR')
    .replace(/[\d.,/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Aprendizado: quando a pessoa muda a categoria de um lançamento, a descrição
 * vira palavra-chave da nova categoria (e sai das outras). Retorna apenas as
 * categorias que mudaram — o chamador salva e sincroniza.
 */
export function learnCategory(categories: Category[], description: string, targetId: string): Category[] {
  const keyword = keywordFromDescription(description)
  const key = words(keyword).map(singular).join(' ')
  if (key.length < 2) return []

  const current = categorize(description, categories)
  const sameKey = (k: string) => words(k).map(singular).join(' ') === key
  const changed: Category[] = []

  for (const category of categories) {
    if (category.deleted) continue
    const hasKey = category.keywords.some(sameKey)
    if (category.id === targetId) {
      // Só adiciona se o classificador ainda não acerta sozinho.
      if (!hasKey && current?.category.id !== targetId) {
        changed.push({ ...category, keywords: [...category.keywords, keyword] })
      }
    } else if (hasKey) {
      changed.push({ ...category, keywords: category.keywords.filter((k) => !sameKey(k)) })
    }
  }
  return changed
}

/** Paleta sugerida ao criar categorias. */
export const CATEGORY_COLORS = [
  '#f97316', '#22c55e', '#3b82f6', '#06b6d4', '#ec4899', '#ef4444', '#eab308', '#6366f1',
  '#f43f5e', '#14b8a6', '#a855f7', '#d946ef', '#10b981', '#84cc16', '#0ea5e9', '#71717a',
]

export const EMOJI_SUGGESTIONS = [
  '🍔', '🍕', '☕', '🛒', '⛽', '🚗', '🏍️', '🚌', '✈️', '🎉', '🎮', '🎬', '💊', '🏥', '🏋️', '🏠',
  '💡', '📱', '🛍️', '👕', '📚', '🎓', '📺', '🎵', '🎁', '🐶', '👶', '💇', '💰', '💸', '📈', '📦',
]
