/** Minúsculas, sem acentos e com espaços normalizados — para comparar palavras. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Quebra em palavras normalizadas (mantém números e hífens internos). */
export function words(text: string): string[] {
  return normalize(text)
    .split(/[^a-z0-9º°-]+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter(Boolean)
}
