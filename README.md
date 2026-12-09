# Controle de Gastos

App de controle de gastos pessoais para o celular: rápido, bonito, funciona
sem internet e guarda tudo na nuvem, no **Supabase** (Postgres). Tem login com
e-mail e senha para **até 10 pessoas**, cada uma com os próprios dados, e
cadastro só por convite do administrador.

**🔗 Site publicado:** https://t4voom.github.io/controle_gastos/
(só funciona depois de ativar o GitHub Pages: veja [Publicar no GitHub Pages](#publicar-no-github-pages))

<p align="center">
  <img src="docs/screenshots/inicio.jpg" width="200" alt="Tela inicial com a entrada rápida" />
  <img src="docs/screenshots/lancamentos.jpg" width="200" alt="Lista de lançamentos agrupada por dia" />
  <img src="docs/screenshots/resumo.jpg" width="200" alt="Resumo do mês com gráficos" />
  <img src="docs/screenshots/orcamentos.jpg" width="200" alt="Orçamentos por categoria" />
</p>

---

## O que ele faz

- **Entrada rápida em português.** Digite como você fala e aperte Enter:

  | Você digita | O app entende |
  | --- | --- |
  | `25 gasolina` ou `gasolina 25` | R$ 25,00 · ⛽ Transporte · hoje |
  | `12,50 almoço` ou `12.50 almoço` | R$ 12,50 · 🍔 Alimentação |
  | `18 uber ontem` | data de ontem |
  | `40 mercado sexta` | a última sexta-feira |
  | `150 presente 05/12` | dia 05/12 |
  | `+3000 salário` ou `recebi 3000 salário` | entrada (receita) |
  | `30 pizza pix` / `30 pizza crédito` | forma de pagamento |
  | `200 tênis 3x` | 3 parcelas de R$ 66,67 nos meses seguintes |

  A prévia aparece enquanto você digita, e um toast oferece **Desfazer** depois de salvar.
- **Categorias inteligentes.** São 15 padrão (Alimentação, Mercado, Transporte, Carro/Moto, Lazer, Saúde,
  Casa, Contas, Compras, Educação, Assinaturas, Presentes, Outros, Salário e Renda extra), cada uma com
  emoji, cor e palavras-chave. Se o app não reconhece, vai para **Outros** e você escolhe com um toque.
  O app **aprende**: corrigiu "açaí" para Alimentação uma vez, nas próximas ele já acerta.
- **Telas:**
  - **Início:** saldo em conta (ou do mês), gasto de hoje e do mês, mini gráfico da semana, últimos lançamentos.
  - **Lançamentos:** agrupados por dia, com busca e filtros por período, categoria, pagamento e tipo.
  - **Resumo:**
    - rosca por categoria e barras por dia;
    - comparação com o mês anterior (setas e %);
    - top 5 gastos, média diária e projeção até o fim do mês.
  - **Orçamentos:** limite geral e por categoria. A barra fica amarela em 80% e vermelha ao estourar.
  - **Fixos:** aluguel, assinaturas, salário… lançados sozinhos todo mês.
  - **Configurações:**
    - conta (nome, trocar senha, sair) e tema claro/escuro;
    - saldo em conta (informar, ajustar ou remover);
    - pessoas (só o administrador): convidar por link (WhatsApp), cancelar convite, remover conta;
    - exportar CSV e dados de exemplo;
    - apagar dados do aparelho.
- **Saldo em conta.** Começou a usar o app hoje? Informe quanto tem na conta (pode ser negativo) e, daí
  pra frente, o Início mostra o saldo atualizado: entradas somam, gastos descontam. Os lançamentos que você
  já tinha feito hoje não contam de novo (o banco já descontou). Parcelas e fixos com data futura só
  entram no dia deles. Se o banco mostrar outro valor, toque em **Ajustar** e digite o valor do banco.
  Compras no crédito também descontam do saldo, como se o dinheiro já estivesse separado para a fatura.
- **Offline de verdade.** Tudo é salvo primeiro no aparelho (IndexedDB) e entra numa fila. Quando há
  internet, a fila vai para o Supabase, e o que mudou nos seus outros aparelhos é buscado ao abrir o app e
  a cada 3 minutos.
  Um indicador discreto mostra: sincronizado, sincronizando, offline com X pendentes ou erro (com botão
  para tentar de novo).
- **Login com convite.** O app abre na tela de entrar (e-mail e senha). A primeira conta é a do
  administrador, que convida as outras pessoas por um link (vale 7 dias, uso único, até 10 contas). Cada
  pessoa só vê e altera os próprios dados: quem garante isso é o banco (Row Level Security), não o app.
  Esqueceu a senha? Chega um código por e-mail.
- **Instalável (PWA).** Ícone próprio, tela cheia e abre instantaneamente.

## Como rodar no computador

Precisa do [Node.js](https://nodejs.org) 22 ou mais novo.

```bash
npm install
```

```bash
npm run dev
```

Abra o endereço que aparecer (normalmente http://localhost:5173/controle_gastos/).

Outros comandos:

| Comando | Para quê |
| --- | --- |
| `npm test` | roda os testes (parser, cálculos, sincronização e o SQL do Supabase num Postgres de verdade) |
| `npm run build` | confere os tipos e gera o site em `dist/` |
| `npm run preview` | serve o `dist/` para testar o build (inclusive offline) |
| `npm run lint` | procura problemas no código |
| `npm run icons` | regenera os ícones do app a partir de `scripts/icon-source.svg` |

Para o login funcionar no computador, copie `.env.example` para `.env.local` (o git ignora) e preencha
`VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Sem elas, o app abre sem login e os dados ficam só no
aparelho.

## Ligar ao Supabase

Siga o passo a passo em **[SETUP-SUPABASE.md](SETUP-SUPABASE.md)**. São uns 15 minutos, sem programar:

1. Criar o projeto no Supabase (região São Paulo).
2. No **SQL Editor**, colar [`supabase/schema.sql`](supabase/schema.sql) com o seu e-mail no lugar de
   `SEU_EMAIL_AQUI` e clicar em **Run**.
3. Em **Authentication**: e-mail ligado, "Confirm email" desligado, URL do site e o modelo do e-mail de
   nova senha (com o código).
4. Guardar a **Project URL** e a **chave anon/publishable** nos secrets `SUPABASE_URL` e
   `SUPABASE_ANON_KEY` do GitHub e publicar de novo.
5. Abrir o app e criar a conta de administrador com o mesmo e-mail do passo 2.
6. Convidar quem quiser: **Configurações › Pessoas › Convidar pessoa**.

> 🔒 **Segurança:**
> - Nenhuma chave fica no código: a URL e a chave anon ficam em *secrets* do GitHub e entram só no site
>   publicado. A chave anon é pública por natureza; quem protege os dados é o **Row Level Security**:
>   cada linha tem o `user_id` do dono e o banco só deixa cada pessoa ler e gravar as próprias.
> - **Nunca** use a chave `service_role`/secret no app nem no GitHub.
> - Contas novas só nascem com convite válido (o banco recusa as outras). Convites guardam só o hash do
>   código, valem 7 dias e uma vez só. O limite de 10 pessoas também é conferido no banco.
> - As senhas ficam com o Supabase Auth (hash bcrypt). No aparelho fica só a sessão, renovada sozinha.
> - Trocar a senha desconecta os outros aparelhos. Remover uma pessoa apaga a conta e os dados dela.
> - O `.gitignore` bloqueia `.env` e arquivos de credenciais.

## Publicar no GitHub Pages

O deploy é automático: a cada `push` na branch `main`, o GitHub Actions roda os testes, gera o site e
publica em **https://t4voom.github.io/controle_gastos/**.

**O que você precisa ativar no GitHub (uma vez só):**

1. No repositório, vá em **Settings › Pages**.
2. Em **Build and deployment › Source**, escolha **GitHub Actions**.
3. Vá em **Actions**, abra o último "Deploy no GitHub Pages" e clique em **Re-run all jobs**
   (ou faça qualquer novo push na `main`).

Recomendado: em **Settings › General › Default branch**, deixe a `main` como branch padrão.

> **Site abre em branco?** Confira se em **Settings › Pages › Source** está **GitHub Actions**. Na opção
> "Deploy from a branch" o GitHub publica os arquivos crus do projeto (que não funcionam no navegador)
> e ignora o build do workflow. Depois de trocar, rode o workflow de novo em **Actions › Deploy no
> GitHub Pages › Run workflow**.

> Se você fizer um fork com outro nome de repositório, não precisa mudar nada: o workflow calcula o
> caminho (`/nome-do-repo/`) sozinho.

## Publicar de graça na Vercel ou na Netlify

O app usa rotas com `#` (ex.: `/#/resumo`), então não precisa de configuração de rotas. A única diferença
é o caminho base, que nesses serviços é a raiz: defina a variável **`BASE_PATH=/`**.

**Vercel**
1. Em [vercel.com](https://vercel.com), **Add New › Project**, importe este repositório.
2. Framework: **Vite**. Build command: `npm run build`. Output: `dist`.
3. Em **Environment Variables**, adicione `BASE_PATH` = `/`.
4. Deploy.

**Netlify**
1. Em [netlify.com](https://netlify.com), **Add new site › Import an existing project**.
2. Build command: `npm run build`. Publish directory: `dist`.
3. Em **Site configuration › Environment variables**, adicione `BASE_PATH` = `/`.
4. Deploy.

## Instalar no celular

**Android (Chrome)**
1. Abra o site no Chrome.
2. Toque em **Instalar app** (aparece na parte de baixo da tela) ou no menu **⋮ › Instalar app** /
   **Adicionar à tela inicial**.

**iPhone (Safari)**
1. Abra o site no **Safari** (no iPhone, só o Safari instala apps web).
2. Toque no botão **Compartilhar** (quadrado com a seta).
3. Escolha **Adicionar à Tela de Início** › **Adicionar**.

Depois de instalado, o app abre em tela cheia e funciona sem internet. As atualizações chegam sozinhas
na próxima vez que você abrir o app com conexão.

## Como é feito

| Parte | Tecnologia |
| --- | --- |
| Interface | React 19 + TypeScript, Tailwind CSS 4, componentes no estilo shadcn/ui, Lucide |
| Animações | Framer Motion (respeita "reduzir movimento" do sistema) |
| Gráficos | Recharts |
| Dados locais | Dexie (IndexedDB) com fila de sincronização |
| Nuvem | Supabase: Auth (e-mail e senha) + Postgres com Row Level Security |
| PWA | vite-plugin-pwa (Workbox) |
| Testes | Vitest (+ PGlite: o `schema.sql` testado num Postgres em WASM) |

```
supabase/           schema.sql (cole no SQL Editor) + testes
src/
  styles/tokens.css design tokens: cores, raios, sombras, tipografia
  domain/           regras puras: parser da entrada rápida, categorias,
                    parcelas, fixos, estatísticas (tudo testado)
  db/               IndexedDB, gravações + fila, dados de exemplo
  sync/             Supabase (cliente, login, convites), motor de sincronização, merge
  components/ui/    kit visual (botão, card, sheet, toast…)
  components/app/   peças do app (navegação, item de lançamento…)
  features/         uma pasta por tela
```

**Como os dados ficam consistentes:**
- Cada registro tem um `id` (UUID gerado no app), além de `createdAt`, `updatedAt` e `deleted`.
- Nada é apagado de verdade (soft delete).
- Em conflito, vence a alteração mais recente (`updatedAt`), no app e também no banco (um trigger
  ignora gravações mais antigas que a guardada).
- Fixos e parcelas usam ids determinísticos, então dois aparelhos nunca duplicam um lançamento.

## Sugestões para a versão 2

1. **Importar extrato do banco** (OFX/CSV), com categorização automática usando as mesmas palavras-chave.
2. **Cartão de crédito de verdade:**
   - fatura por data de fechamento e vencimento;
   - limite disponível e parcelas futuras por fatura.
3. **Lembretes e alertas:**
   - notificação para lançar os gastos do dia;
   - aviso ao chegar a 80% de um orçamento (Web Push com uma Edge Function do Supabase).
4. **Contas e carteiras** (Nubank, dinheiro, VR…) com transferências e saldo por conta.
5. **Metas de economia** ("caixinhas") com progresso e previsão de quando você chega lá.
6. **Entrada por voz** ("vinte e cinco de gasolina") usando o mesmo parser.
7. **Compartilhar via PWA** (`share_target`): mandar um comprovante ou texto de outro app direto para a
   entrada rápida.
8. **Grupos compartilhados** (casal/família): um espaço com dados em comum, além dos dados pessoais.
9. **Relatórios:**
   - evolução de 12 meses;
   - comparação por categoria ao longo do ano;
   - exportação em PDF.
10. **Reordenar categorias arrastando** e subcategorias (ex.: Alimentação › Delivery).
11. **Login com Google** como alternativa à senha e verificação em duas etapas (MFA do Supabase).
12. **Testes ponta a ponta** com Playwright no CI e Lighthouse CI para vigiar a performance.
