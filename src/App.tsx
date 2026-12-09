export function App() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 pt-safe pb-safe">
      <div className="hero-surface rounded-xl border border-line bg-elevated p-5 shadow-card">
        <p className="text-caption uppercase text-fg-subtle">Saldo de dezembro</p>
        <p className="tabular mt-2 text-display">R$ 0,00</p>
        <p className="mt-3 text-small text-fg-muted">Fundação pronta. As telas chegam nas próximas etapas.</p>
      </div>
      <button className="rounded-full bg-accent px-5 py-3 font-medium text-accent-fg shadow-accent">Ação principal</button>
    </main>
  )
}
