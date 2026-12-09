# Conectando o app ao Google Sheets (com login)

Este guia leva uns **10 minutos** e não exige saber programar. No fim:

- todo lançamento feito no app vai parar numa planilha sua no Google Drive, e o
  que você editar na planilha volta para o app;
- você entra no app com **e-mail e senha**;
- dá para **convidar outra pessoa** (ex.: sua namorada) para usar a mesma
  planilha, cada uma com a própria conta. Cada lançamento mostra **quem fez**.

> **Como funciona:** o app salva tudo primeiro no próprio celular (funciona sem
> internet) e, quando há conexão, envia para um pequeno programa (o "Apps
> Script") que fica dentro da sua planilha. As contas também moram nesse
> script. Ninguém mais tem acesso: nem o GitHub, nem um servidor no meio.

---

## 1. Crie a planilha

1. Acesse [sheets.new](https://sheets.new) (ou Google Drive › Novo › Planilhas Google).
2. Dê um nome, por exemplo **Controle de Gastos**.

Não precisa criar abas nem colunas: o script faz isso sozinho.

## 2. Abra o Apps Script e cole o código

1. Na planilha, clique em **Extensões › Apps Script**. Uma nova aba se abre com o editor.
2. Abra o código do app: [`apps-script/Code.gs`](https://github.com/t4voom/controle_gastos/blob/main/apps-script/Code.gs)
   e clique no botão **Copy raw file** (ícone de copiar, no canto superior direito do arquivo).
3. No editor do Apps Script, **apague tudo** que está no arquivo `Código.gs` (ou `Code.gs`)
   e **cole** o código copiado.
4. Clique no ícone de **disquete (Salvar projeto)** ou aperte `Ctrl + S` (`⌘ + S` no Mac).
5. Opcional: clique em "Projeto sem título" no topo e renomeie para **Controle de Gastos API**.

## 3. Rode a função `setup` (autoriza e gera a chave)

1. No menu suspenso ao lado do botão **Depurar**, escolha a função **`setup`**.
2. Clique em **▶ Executar**.
3. Vai aparecer **"Autorização necessária"** › **Revisar permissões** › escolha sua conta Google.
4. O Google vai mostrar **"O Google não verificou este app"**. Isso é normal: o
   app é *seu*, não foi publicado na loja do Google. Clique em **Avançado** ›
   **Acessar Controle de Gastos API (não seguro)** › **Permitir**.
5. No **Registro de execução** (embaixo) aparecem:
   - `✅ Abas prontas: Categorias, Lancamentos, Orcamentos, Fixos, Config`
   - `🔑 Chave de configuração: ABCD-EFGH-JKLM-NPQR-STUV`

**Copie a chave de configuração.** Ela é usada uma vez, para criar a sua conta
de dono (passo 6), e depois só se você esquecer a senha. Perdeu? Rode `setup`
de novo: ele mostra a mesma chave.

> 🔒 A chave fica guardada só no Apps Script (Configurações do projeto ›
> Propriedades do script). Ela não vai para o GitHub, não aparece na planilha e
> o app não a guarda.

## 4. Publique como Web App

1. No Apps Script, clique no botão azul **Implantar › Nova implantação**.
2. Clique na **engrenagem ⚙️** ao lado de "Selecionar tipo" e escolha **App da Web**.
3. Preencha:
   - **Descrição:** `v2` (qualquer coisa)
   - **Executar como:** **Eu** (seu e-mail)
   - **Quem pode acessar:** **Qualquer pessoa**
4. Clique em **Implantar**. Se pedir autorização de novo, repita o passo 3.4.
5. Copie a **URL do app da Web**. Ela tem este formato:
   `https://script.google.com/macros/s/AKfycb…/exec`

> **"Qualquer pessoa" é seguro?** Sim. Essa opção só permite que o app chame o
> script sem login do Google. Sem entrar com e-mail e senha, o script recusa
> qualquer pedido e não revela nada da planilha (só o nome dela).

## 5. Deixe o app com a sua planilha (uma vez)

Assim o app passa a ser **de uma planilha só**: em qualquer aparelho ele abre
direto na tela de entrar e pede apenas **e-mail e senha**.

1. No GitHub, abra o repositório › **Settings › Secrets and variables › Actions**.
2. Clique em **New repository secret** e preencha:
   - **Name:** `SHEETS_URL`
   - **Secret:** a URL do passo 4 (a que termina em `/exec`)
3. Clique em **Add secret**.
4. **Publique de novo com um commit novo.** (O botão *Run workflow* não serve
   aqui: o GitHub Pages ignora uma publicação nova da mesma versão do código.)
   O jeito mais simples, pelo próprio site do GitHub: abra o arquivo
   `README.md`, clique no lápis ✏️, acrescente uma linha em branco no fim e
   clique em **Commit changes**.
5. Em **Actions**, espere a publicação ficar verde (uns 2 minutos). Dentro
   dela aparece o aviso **"Planilha fixa no app: sim"**. Se aparecer "não", o
   secret está vazio, com outro nome ou com uma URL que não termina em `/exec`.

> 🔒 A URL não vai para o código: fica guardada no GitHub e entra só no site
> publicado. Sozinha ela não dá acesso a nada: sem e-mail e senha o script
> recusa tudo, e contas novas só são criadas com convite.
>
> Pulou este passo? Também funciona: aí cada aparelho cola a URL uma vez em
> **Configurações › Conectar planilha ou entrar**.

Criou uma implantação nova no Apps Script (URL diferente)? Atualize o secret e
publique de novo como no item 4.

## 6. Crie sua conta de dono

1. Abra o app. Com a planilha fixa, ele já abre em **Criar sua conta** (sem o
   passo 5: **Mais › Configurações › Conectar planilha ou entrar**, cole a URL e
   toque em **Continuar**).
2. Preencha:
   - **Chave de configuração** (do passo 3);
   - **seu nome** (aparece na coluna "Quem" da planilha);
   - **e-mail** e **senha** (mínimo de 8 caracteres).
3. Toque em **Criar conta e conectar**.

Pronto! Você é o **dono** da planilha. O app envia tudo o que já estava no
aparelho e, dali em diante, sincroniza sozinho: ao abrir, a cada 3 minutos com
o app aberto e logo depois de cada lançamento. O indicador no topo da tela
mostra o status.

## 7. Convide sua namorada (ou quem quiser)

1. No seu app: **Mais › Configurações › Pessoas › Convidar pessoa**.
2. Toque em **Compartilhar** ou **Mandar pelo WhatsApp** (ou **Copiar link**).
3. Ela abre o link no celular dela, digita **nome, e-mail e senha** e toca em
   **Criar conta e entrar**. Os lançamentos da planilha aparecem na hora.

O convite vale por **7 dias** e só pode ser usado **uma vez**. Convites ainda
não usados aparecem em **Pessoas › Links pendentes**, onde dá para cancelar.

Com mais de uma pessoa na planilha:
- cada lançamento mostra o primeiro nome de quem lançou;
- em **Lançamentos › Filtros** e no **Resumo** aparece o seletor
  **Todos · Eu · Ana**;
- a planilha ganha a coluna **Quem** com o nome de cada pessoa.

> 📱 **iPhone:** o app instalado na tela de início começa sem conta (o iPhone
> separa ele do Safari). Com a planilha fixa, é só abrir e entrar com o e-mail e
> a senha. Sem ela, toque em **Entrar** e cole o mesmo link do convite.

## 8. Seus outros aparelhos

Com a planilha fixa (passo 5): abra o app no celular, digite **e-mail e senha**
e pronto. Vale para você e para quem você convidou.

Sem ela: em **Configurações › Conta**, toque em **Entrar em outro aparelho**. O
app copia um link que já abre a tela de entrar com a planilha preenchida; abra
esse link no outro aparelho.

---

## Contas: dúvidas comuns

| Situação | O que fazer |
|---|---|
| **Esqueci a senha (sou o dono)** | Na tela de entrar, toque em **Esqueci a senha** e use a **chave de configuração** (rode `setup` no Apps Script para vê-la). |
| **Ela esqueceu a senha** | No seu app: **Pessoas**, toque no nome dela › **Link para criar nova senha** e mande o link. |
| **Remover alguém** | **Pessoas**, toque no nome › **Remover acesso**. A pessoa sai em todos os aparelhos; os lançamentos que ela fez continuam na planilha. Dá para convidar de novo depois (a conta volta com os mesmos lançamentos). |
| **Perdi o celular** | Em outro aparelho, entre e use **Trocar senha**: todas as outras sessões caem na hora. |
| **"Sua sessão expirou"** | Toque em **Entrar de novo**. Os dados do aparelho continuam lá. Isso acontece se a senha foi trocada, se o acesso foi removido ou depois de um ano sem abrir o app. |
| **Sair da conta** | **Configurações › Sair da conta**. Os lançamentos são apagados *do aparelho* (continuam na planilha). Se houver algo ainda não enviado, o app tenta enviar antes. |

**Onde ficam as contas e as senhas?** Nas **Propriedades do script** do Apps
Script da sua planilha (não na planilha em si). A senha nunca é guardada: só um
"hash" (PBKDF2-SHA256 com sal aleatório). No aparelho fica apenas uma sessão
assinada pelo script, que dura um ano e se renova sozinha com o uso. Depois de
5 senhas erradas seguidas, o e-mail fica bloqueado por 15 minutos.

---

## Usando a planilha diretamente

A aba **Lancamentos** foi feita para ser lida e editada por pessoas:

| Data | Descrição | Valor | Tipo | Categoria | Pagamento | Parcela | Observação | Quem |
|---|---|---|---|---|---|---|---|---|
| 05/12/2026 | Gasolina | R$ 25,00 | Gasto | Transporte | Pix | | | Gustavo |
| 05/12/2026 | Tênis | R$ 66,67 | Gasto | Compras | Crédito | 1/3 | | Ana |

- **Editar:** mude qualquer célula. O app recebe a mudança na próxima sincronização.
- **Adicionar:** digite numa linha vazia logo abaixo da última (Data, Descrição,
  Valor, Categoria). O script cria o `id` sozinho. Linhas sem "Quem" ficam
  com o dono.
- **Categoria:** escolha na lista suspensa. Os nomes vêm da aba Categorias.
- **Quem:** dá para trocar o nome (por exemplo, de "Gustavo" para "Ana"): o app
  passa a mostrar a outra pessoa como autora.
- **Excluir:** marque a caixa da coluna **deleted** ou apague o conteúdo da linha.
  ⚠️ **Não exclua a linha inteira** (botão direito › Excluir linha): o app não
  fica sabendo e o lançamento continua existindo nele.
- As colunas à direita (`id`, `categoriaId`, `grupoParcelas`, `fixoId`,
  `autorId`, `createdAt`, `updatedAt`, `syncedAt`, `deleted`) são técnicas.
  Pode escondê-las, mas não as apague nem renomeie.
- Pode **reordenar colunas**, **adicionar colunas suas** (fórmulas, anotações)
  e criar **outras abas** (gráficos, tabelas dinâmicas): o script localiza as
  colunas pelo nome do cabeçalho e ignora o resto.
- **Conflitos:** se a mesma linha for editada no app e na planilha, vale a
  edição mais recente.
- Compartilhar a planilha do Google com a outra pessoa **não é necessário**:
  ela usa tudo pelo app.

### Aba Config

Guarda as preferências do app, uma por linha (**Chave** e **Valor**):

| Chave | O que é |
|---|---|
| `monthlyBudgetCents` | Orçamento geral do mês, em centavos. |
| `saldoInicial:<id da pessoa>` | Ponto de partida do saldo em conta de cada pessoa: valor em centavos, dia e hora em que foi informado. |

Prefira mudar essas coisas pelo app (**Configurações › Saldo em conta** e
**Orçamentos**). Se editar o saldo à mão e o valor ficar inválido, o app ignora a linha e pede o saldo
de novo.

---

## Atualizando o script (quando o Code.gs mudar)

Quando o projeto receber uma versão nova do `Code.gs`:

1. Abra a planilha › **Extensões › Apps Script**.
2. Apague o código antigo, cole o novo e **salve** (`Ctrl + S`).
3. Clique em **Implantar › Gerenciar implantações**.
4. Selecione a implantação ativa e clique no **lápis ✏️ (Editar)**.
5. Em **Versão**, escolha **Nova versão** e clique em **Implantar**.

A **URL continua a mesma** e as contas continuam valendo: não precisa mudar
nada no app.

> Se você criar uma **Nova implantação** em vez de editar a existente, o Google
> gera uma URL nova. Com a planilha fixa, troque o secret `SHEETS_URL` e publique
> de novo com um commit (passo 5): os aparelhos passam a usar a URL nova sozinhos.
> Sem ela, em cada aparelho: **Configurações › Usar outra planilha**, cole a URL
> nova e entre com o mesmo e-mail e senha (as contas continuam as mesmas).

---

## Solução de problemas

| Mensagem no app | O que fazer |
|---|---|
| **Chave de configuração incorreta** | Rode a função `setup` no Apps Script e copie a chave do registro. Letras maiúsculas/minúsculas e traços não importam. |
| **O script ainda não tem chave de configuração** | Você pulou o passo 3: rode a função `setup`. |
| **E-mail ou senha incorretos** | Confira o e-mail. Esqueceu a senha? Veja "Contas: dúvidas comuns". |
| **Muitas tentativas** | Espere 15 minutos (senha) ou 1 hora (chave de configuração). |
| **Este link não vale mais** | O convite expirou (7 dias), já foi usado ou foi cancelado. Peça um novo. |
| **O script da planilha está desatualizado** | O `Code.gs` da planilha é de uma versão antiga, sem login. Siga "Atualizando o script" acima. |
| **Não foi possível falar com o Apps Script** | Confira: (1) a URL termina em `/exec`; (2) em "Quem pode acessar" está **Qualquer pessoa**; (3) a implantação não foi arquivada (Implantar › Gerenciar implantações). |
| **A URL respondeu, mas não é a API do app** | O script ou a implantação foram apagados. Refaça os passos 2 a 5. |
| **O app ainda pede a URL** | O secret `SHEETS_URL` não chegou ao site. Na última publicação em **Actions**, veja o aviso "Planilha fixa no app". Se diz "não", confira o nome (exatamente `SHEETS_URL`) e se a URL termina em `/exec`. Depois de criar ou trocar o secret, publique com um **commit novo** (passo 5, item 4): o *Run workflow* sozinho não atualiza o site. No celular, feche e abra o app para pegar a versão nova (pode levar uns minutos). |
| **URL inválida** | Use a "URL do app da Web" da implantação, não o endereço da planilha nem a URL de teste `/dev`. |
| **Sem internet / Offline · X pendentes** | Nada a fazer: os lançamentos ficam guardados no aparelho e sobem sozinhos quando a conexão voltar. |
| **Apaguei a planilha** | Crie uma nova seguindo este guia desde o passo 1 (com a planilha fixa, troque o secret `SHEETS_URL`; sem ela, use **Configurações › Usar outra planilha**) e crie a conta de novo. O app reenvia tudo o que está guardado no aparelho. |
| **Apaguei uma aba** | Na próxima sincronização o script recria a aba vazia. Para repovoar: **Configurações › Reenviar todos os dados**. |
| **Datas com um dia de diferença** | Confira o fuso em **Arquivo › Configurações › Fuso horário** (ex.: GMT-03:00 São Paulo). |

**Limites:** o Apps Script gratuito tem cotas diárias generosas. O app faz
poucas chamadas pequenas (uma a cada poucos minutos com o app aberto), muito
abaixo do limite para uso pessoal ou de um casal. Cabem até 10 pessoas por
planilha.
