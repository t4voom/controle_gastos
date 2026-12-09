/** Versão do package.json, injetada no build (vite.config.ts). */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** URL do Web App da planilha do app (opcional; vem de um secret no deploy). */
  readonly VITE_SHEETS_URL?: string
}
