/** Versão do package.json, injetada no build (vite.config.ts). */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** URL do projeto no Supabase (vem de um secret no deploy). */
  readonly VITE_SUPABASE_URL?: string
  /** Chave anon/publishable do Supabase (pública; quem protege os dados é o RLS). */
  readonly VITE_SUPABASE_ANON_KEY?: string
}
