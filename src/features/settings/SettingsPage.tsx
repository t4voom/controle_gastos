import { ExternalLink, Monitor, Moon, ShieldCheck, Sun, WifiOff } from 'lucide-react'
import { PageHeader } from '@/components/app/page-header'
import { Card, CardTitle } from '@/components/ui/card'
import { Segmented } from '@/components/ui/segmented'
import { REPO_URL, SETUP_GUIDE_URL } from '@/lib/links'
import { useTheme } from '@/lib/theme'
import { DataSection } from './DataSection'
import { SheetsSection } from './SheetsSection'

export default function SettingsPage() {
  const { pref, setTheme } = useTheme()

  return (
    <>
      <PageHeader title="Configurações" />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-2 md:items-start md:gap-4">
        <div className="md:row-span-3">
          <SheetsSection />
        </div>

        <Card>
          <CardTitle>Aparência</CardTitle>
          <Segmented
            aria-label="Tema"
            value={pref}
            onChange={setTheme}
            options={[
              { value: 'dark', label: <span className="flex items-center justify-center gap-1.5"><Moon className="size-4" />Escuro</span> },
              { value: 'light', label: <span className="flex items-center justify-center gap-1.5"><Sun className="size-4" />Claro</span> },
              { value: 'system', label: <span className="flex items-center justify-center gap-1.5"><Monitor className="size-4" />Sistema</span> },
            ]}
          />
        </Card>

        <DataSection />

        <Card>
          <CardTitle>Sobre</CardTitle>
          <ul className="space-y-3 text-small text-fg-muted">
            <li className="flex gap-3">
              <WifiOff className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
              Funciona sem internet: tudo é salvo primeiro no aparelho e enviado para a planilha quando der.
            </li>
            <li className="flex gap-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-fg-subtle" />
              A URL e o token da planilha ficam só neste aparelho. Seus dados vão direto para a sua planilha, sem servidor no meio.
            </li>
          </ul>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-small">
            <span className="tabular text-fg-subtle">Controle de Gastos v{__APP_VERSION__}</span>
            <span className="flex gap-4">
              <a href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-accent">
                Guia da planilha <ExternalLink className="size-3.5" />
              </a>
              <a href={REPO_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-accent">
                Código <ExternalLink className="size-3.5" />
              </a>
            </span>
          </div>
        </Card>
      </div>
    </>
  )
}
