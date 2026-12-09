# Controle de Gastos

App de controle de gastos pessoais para o celular: rápido, bonito, funciona
sem internet e guarda tudo numa **planilha do Google Sheets que é sua**. Tem
login com e-mail e senha e dá para **usar a dois** (casal ou família) na mesma
planilha, vendo quem lançou cada gasto.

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
  - **Lançamentos:** agrupados por dia, com busca e filtros por período, categoria, pagamento, tipo e pessoa.
  - **Resumo:**
    - rosca por categoria e barras por dia;
    - comparação com o mês anterior (setas e %);
    - top 5 gastos, média diária e projeção até o fim do mês.
  - **Orçamentos:** limite geral e por categoria. A barra fica amarela em 80% e vermelha ao estourar.
  - **Fixos:** aluguel, assinaturas, salário… lançados sozinhos todo mês.
  - **Configurações:**
    - planilha e conta (entrar, sair, trocar senha) e tema claro/escuro;
    - saldo em conta (informar, ajustar ou remover);
    - pessoas: convidar por link (WhatsApp), remover, link para nova senha;
    - exportar CSV e dados de exemplo;
    - apagar dados do aparelho.
- **Saldo em conta.** Começou a usar o app hoje? Informe quanto tem na conta (pode ser negativo) e, daí
  pra frente, o Início mostra o saldo atualizado: entradas somam, gastos descontam. Os lançamentos que você
  já tinha feito hoje não contam de novo (o banco já descontou). Parcelas e fixos com data futura só
  entram no dia deles. Se o banco mostrar outro valor, toque em **Ajustar** e digite o valor do banco.
  Compras no crédito também descontam do saldo, como se o dinheiro já estivesse separado para a fatura.
  Na planilha a dois, cada pessoa informa o próprio saldo e o Início mostra também quanto vocês têm **juntos**.
- **Offline de verdade.** Tudo é salvo primeiro no aparelho (IndexedDB) e entra numa fila. Quando há
  internet, a fila vai para a planilha, e mudanças feitas lá são buscadas ao abrir o app e a cada 3 minutos.
  Um indicador discreto mostra: sincronizado, sincronizando, offline com X pendentes ou erro (com botão
  para tentar de novo).
- **Login e uso a dois.** Cada pessoa entra com e-mail e senha. O dono da planilha convida outra pessoa por
  um link (vale 7 dias, uso único). Os dois lançam na mesma planilha; cada lançamento mostra quem fez, a
  planilha ganha a coluna **Quem** e o Resumo e os filtros têm o seletor **Todos · Eu · Ela**.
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
| `npm test` | roda os testes (parser, cálculos, sincronização, Apps Script simulado) |
| `npm run build` | confere os tipos e gera o site em `dist/` |
| `npm run preview` | serve o `dist/` para testar o build (inclusive offline) |
| `npm run lint` | procura problemas no código |
| `npm run icons` | regenera os ícones do app a partir de `scripts/icon-source.svg` |

Sem planilha conectada, o app funciona normalmente, só que os dados ficam apenas no aparelho.

## Conectar ao Google Sheets

Siga o passo a passo em **[SETUP-SHEETS.md](SETUP-SHEETS.md)**. São uns 10 minutos, não precisa saber programar:

1. Criar a planilha.
2. Colar o script [`apps-script/Code.gs`](apps-script/Code.gs).
3. Rodar a função `setup` (autoriza o script e mostra a **chave de configuração**).
4. Publicar como Web App.
5. **Fixar a planilha no app:** guardar a URL do Web App no secret `SHEETS_URL` do GitHub e publicar de
   novo. A partir daí o app é de uma planilha só: abre na tela de entrar e pede apenas e-mail e senha,
   em qualquer aparelho.
6. Criar a conta de dono (chave + nome + e-mail + senha).
7. Convidar quem quiser: **Configurações › Pessoas › Convidar pessoa**.

Sem o secret, o app continua funcionando como antes: cada aparelho cola a URL uma vez.

O guia também explica como recuperar a senha, remover alguém, atualizar (republicar) o script e
resolver os erros mais comuns.

> 🔒 **Segurança:**
> - A URL do Web App, a chave de configuração e as sessões **nunca vão para o repositório**. A sessão
>   fica só no aparelho; a senha não fica guardada em lugar nenhum.
> - Com a planilha fixa, a URL fica num *secret* do GitHub e entra no site publicado (é assim que o
>   celular sabe qual planilha usar). Sozinha, ela não abre nada: sem e-mail e senha o script recusa
>   tudo e não mostra nenhum dado (só o nome da planilha), e contas novas só nascem com convite.
> - As contas ficam nas Propriedades do script da sua planilha, com a senha só como hash PBKDF2-SHA256
>   com sal. Convites e links de nova senha guardam só o hash do código.
> - Há limite de tentativas de senha e de chave. Trocar a senha ou remover alguém derruba as sessões.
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
| Planilha | Google Apps Script publicado como Web App (API JSON) |
| PWA | vite-plugin-pwa (Workbox) |
| Testes | Vitest (+ simulador do Apps Script e do Sheets) |

```
apps-script/        Code.gs (cole no Apps Script) + simulador e testes
src/
  styles/tokens.css design tokens: cores, raios, sombras, tipografia
  domain/           regras puras: parser da entrada rápida, categorias,
                    parcelas, fixos, estatísticas (tudo testado)
  db/               IndexedDB, gravações + fila, dados de exemplo
  sync/             cliente da API, sessão/conta, motor de sincronização, merge
  components/ui/    kit visual (botão, card, sheet, toast…)
  components/app/   peças do app (navegação, item de lançamento…)
  features/         uma pasta por tela
```

**Como os dados ficam consistentes:**
- Cada registro tem um `id` (UUID gerado no app), além de `createdAt`, `updatedAt` e `deleted`.
- Nada é apagado de verdade (soft delete).
- Em conflito, vence a alteração mais recente (`updatedAt`).
- Fixos e parcelas usam ids determinísticos, então dois aparelhos nunca duplicam um lançamento.

## Sugestões para a versão 2

1. **Importar extrato do banco** (OFX/CSV), com categorização automática usando as mesmas palavras-chave.
2. **Cartão de crédito de verdade:**
   - fatura por data de fechamento e vencimento;
   - limite disponível e parcelas futuras por fatura.
3. **Lembretes e alertas:**
   - notificação para lançar os gastos do dia;
   - aviso ao chegar a 80% de um orçamento (Web Push ou gatilho do Apps Script).
4. **Contas e carteiras** (Nubank, dinheiro, VR…) com transferências e saldo por conta.
5. **Metas de economia** ("caixinhas") com progresso e previsão de quando você chega lá.
6. **Entrada por voz** ("vinte e cinco de gasolina") usando o mesmo parser.
7. **Compartilhar via PWA** (`share_target`): mandar um comprovante ou texto de outro app direto para a
   entrada rápida.
8. **Divisão de contas** entre as pessoas da planilha ("quem deve quanto") e orçamentos por pessoa.
9. **Relatórios:**
   - evolução de 12 meses;
   - comparação por categoria ao longo do ano;
   - exportação em PDF.
10. **Reordenar categorias arrastando** e subcategorias (ex.: Alimentação › Delivery).
11. **Criptografia opcional** dos dados na planilha e login com Google como alternativa à senha.
12. **Testes ponta a ponta** com Playwright no CI e Lighthouse CI para vigiar a performance.
