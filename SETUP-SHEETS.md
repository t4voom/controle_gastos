# Conectando o app ao Google Sheets

Este guia leva uns **10 minutos** e não exige saber programar. No fim, todo
lançamento feito no app vai parar numa planilha sua no Google Drive, e o que
você editar na planilha volta para o app.

> **Como funciona:** o app salva tudo primeiro no próprio celular (funciona sem
> internet) e, quando há conexão, envia para um pequeno programa (o "Apps
> Script") que fica dentro da sua planilha. Só quem tem o **token secreto** que
> você vai criar consegue ler ou gravar nela.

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

## 3. Crie o token secreto

O token é uma senha longa que o app envia em toda requisição.

1. **Gere o token no app:** abra o app › **Mais › Configurações › Google Sheets** ›
   botão **Gerar token**. Ele é gerado e copiado para a área de transferência.
   (Se preferir, invente uma senha longa, com pelo menos 30 caracteres.)
2. No Apps Script, clique na **engrenagem ⚙️ (Configurações do projeto)** na barra lateral esquerda.
3. Role até **Propriedades do script** e clique em **Adicionar propriedade do script**.
4. Preencha:
   - **Propriedade:** `TOKEN` (exatamente assim, em maiúsculas)
   - **Valor:** cole o token
5. Clique em **Salvar propriedades do script**.

> 🔒 O token fica guardado só no Apps Script e no seu aparelho. Ele **não** vai
> para o GitHub nem aparece na planilha.

## 4. Autorize o script (uma vez só)

1. Volte para o **Editor** (ícone `< >` na barra lateral).
2. No menu suspenso ao lado do botão **Depurar**, escolha a função **`setup`**.
3. Clique em **▶ Executar**.
4. Vai aparecer **"Autorização necessária"** › **Revisar permissões** › escolha sua conta Google.
5. O Google vai mostrar **"O Google não verificou este app"**. Isso é normal: o
   app é *seu*, não foi publicado na loja do Google. Clique em **Avançado** ›
   **Acessar Controle de Gastos API (não seguro)** › **Permitir**.
6. No **Registro de execução** (embaixo) devem aparecer:
   - `✅ Abas prontas: Categorias, Lancamentos, Orcamentos, Fixos, Config`
   - `✅ Token configurado (40 caracteres).`

Volte à planilha: as 5 abas já estão lá, com cabeçalhos formatados.

## 5. Publique como Web App

1. No Apps Script, clique no botão azul **Implantar › Nova implantação**.
2. Clique na **engrenagem ⚙️** ao lado de "Selecionar tipo" e escolha **App da Web**.
3. Preencha:
   - **Descrição:** `v1` (qualquer coisa)
   - **Executar como:** **Eu** (seu e-mail)
   - **Quem pode acessar:** **Qualquer pessoa**
4. Clique em **Implantar**. Se pedir autorização de novo, repita o passo 4.5.
5. Copie a **URL do app da Web**. Ela tem este formato:
   `https://script.google.com/macros/s/AKfycb…/exec`

> **"Qualquer pessoa" é seguro?** Sim. Essa opção só permite que o app chame o
> script sem login do Google. Sem o token correto, o script recusa qualquer
> requisição e não revela nada da planilha.

## 6. Cole a URL no app

1. No app: **Mais › Configurações › Google Sheets**.
2. Cole a **URL** (a que termina em `/exec`) e confira se o **token** é o mesmo do passo 3.
3. Toque em **Testar conexão**. Deve aparecer o nome da sua planilha.
4. Toque em **Salvar e sincronizar**.

Pronto! O app envia tudo o que já estava no aparelho e, dali em diante,
sincroniza sozinho: ao abrir, a cada 3 minutos com o app aberto e logo depois
de cada lançamento. O indicador no topo da tela mostra o status.

**Outro celular ou computador?** Instale o app e cole a mesma URL e o mesmo token.

---

## Usando a planilha diretamente

A aba **Lancamentos** foi feita para ser lida e editada por pessoas:

| Data | Descrição | Valor | Tipo | Categoria | Pagamento | Parcela | Observação |
|---|---|---|---|---|---|---|---|
| 05/12/2026 | Gasolina | R$ 25,00 | Gasto | Transporte | Pix | | |
| 05/12/2026 | Tênis | R$ 66,67 | Gasto | Compras | Crédito | 1/3 | |

- **Editar:** mude qualquer célula. O app recebe a mudança na próxima sincronização.
- **Adicionar:** digite numa linha vazia logo abaixo da última (Data, Descrição,
  Valor, Categoria). O script cria o `id` sozinho.
- **Categoria:** escolha na lista suspensa. Os nomes vêm da aba Categorias.
- **Excluir:** marque a caixa da coluna **deleted** ou apague o conteúdo da linha.
  ⚠️ **Não exclua a linha inteira** (botão direito › Excluir linha): o app não
  fica sabendo e o lançamento continua existindo nele.
- As colunas à direita (`id`, `categoriaId`, `createdAt`, `updatedAt`,
  `syncedAt`, `deleted`) são técnicas. Pode escondê-las, mas não as apague nem
  renomeie.
- Pode **reordenar colunas**, **adicionar colunas suas** (fórmulas, anotações)
  e criar **outras abas** (gráficos, tabelas dinâmicas): o script localiza as
  colunas pelo nome do cabeçalho e ignora o resto.
- **Conflitos:** se a mesma linha for editada no app e na planilha, vale a
  edição mais recente.

---

## Atualizando o script (quando o Code.gs mudar)

Quando o projeto receber uma versão nova do `Code.gs`:

1. Abra a planilha › **Extensões › Apps Script**.
2. Apague o código antigo, cole o novo e **salve** (`Ctrl + S`).
3. Clique em **Implantar › Gerenciar implantações**.
4. Selecione a implantação ativa e clique no **lápis ✏️ (Editar)**.
5. Em **Versão**, escolha **Nova versão** e clique em **Implantar**.

A **URL continua a mesma**: não precisa mudar nada no app.

> Se você criar uma **Nova implantação** em vez de editar a existente, o Google
> gera uma URL nova. Tudo bem: cole a URL nova no app. Como os dados também
> estão no aparelho, nada se perde.

---

## Solução de problemas

| Mensagem no app | O que fazer |
|---|---|
| **Token inválido** | O token do app precisa ser **idêntico** à propriedade `TOKEN` (passo 3). Confira espaços no começo ou no fim. |
| **O script ainda não tem token** | Crie a propriedade `TOKEN` (passo 3). O nome precisa estar em maiúsculas. |
| **Não foi possível falar com o Apps Script** | Confira: (1) a URL termina em `/exec`; (2) em "Quem pode acessar" está **Qualquer pessoa**; (3) a implantação não foi arquivada (Implantar › Gerenciar implantações). |
| **A URL respondeu, mas não é a API do app** | O script ou a implantação foram apagados. Refaça os passos 2 a 6. |
| **URL inválida** | Use a "URL do app da Web" da implantação, não o endereço da planilha nem a URL de teste `/dev`. |
| **O script da planilha está desatualizado** | Siga "Atualizando o script" acima. |
| **Sem internet / Offline · X pendentes** | Nada a fazer: os lançamentos ficam guardados no aparelho e sobem sozinhos quando a conexão voltar. |
| **Apaguei a planilha** | Crie uma nova seguindo este guia desde o passo 1 e cole a nova URL no app. Ele reenvia todos os dados guardados no aparelho. |
| **Apaguei uma aba** | Na próxima sincronização o script recria a aba vazia. Para repovoar: **Configurações › Reenviar todos os dados**. |
| **Datas com um dia de diferença** | Confira o fuso em **Arquivo › Configurações › Fuso horário** (ex.: GMT-03:00 São Paulo). |

**Quer trocar o token?** Altere a propriedade `TOKEN` no Apps Script e cole o
novo valor nas configurações de cada aparelho.

**Limites:** o Apps Script gratuito tem cotas diárias generosas. O app faz
poucas chamadas pequenas (uma a cada poucos minutos com o app aberto), muito
abaixo do limite para uso pessoal.
