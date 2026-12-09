# Ligar o app ao Supabase

Uns 15 minutos, sem programar. No fim, o app abre na tela de **Entrar**, os dados de cada pessoa ficam
salvos na nuvem (e só ela vê) e você, como administrador, convida até 9 pessoas.

> Os nomes dos menus do Supabase mudam de vez em quando. Se algo não estiver exatamente onde está escrito,
> procure pelo nome da opção na barra de busca do painel.

## 1. Criar o projeto

1. Entre em [supabase.com/dashboard](https://supabase.com/dashboard) (você já está logado com o GitHub).
2. **New project**.
3. Escolha a organização, dê um nome (ex.: `controle-gastos`) e crie uma **senha do banco** forte.
   Guarde essa senha num lugar seguro (o app não usa, mas você pode precisar dela um dia).
4. **Region:** *South America (São Paulo)*.
5. **Create new project** e espere uns 2 minutos até ficar pronto.

## 2. Criar as tabelas (SQL Editor)

1. No menu da esquerda, abra **SQL Editor** › **New query**.
2. Abra o arquivo [`supabase/schema.sql`](supabase/schema.sql) aqui no GitHub, clique no botão de
   **copiar** (ícone de dois quadrados, no canto do arquivo) e cole tudo no editor.
3. Logo no começo, troque `SEU_EMAIL_AQUI` pelo **seu e-mail** (o que você vai usar para entrar no app).
   Deixe as aspas simples: `'voce@exemplo.com'`.
4. Clique em **Run**. No fim deve aparecer: *Pronto! Agora crie a conta de administrador no app…*

Se o Supabase avisar que a consulta tem "operações destrutivas", pode confirmar: o script só apaga e
recria as regras de segurança dele mesmo, nunca os seus dados. Pode rodar de novo sempre que o arquivo
mudar.

## 3. Login (Authentication)

Em **Authentication › Sign In / Providers**:

1. **Email**: ligado.
2. **Confirm email**: **desligado**. (Quem tem convite já está autorizado; assim a conta funciona na hora.)
3. **Allow new users to sign up**: **ligado**. (Não se preocupe: o banco recusa qualquer cadastro sem
   convite válido.)
4. **Minimum password length**: `8`.
5. **Save**.

Em **Authentication › URL Configuration**:

1. **Site URL:** `https://t4voom.github.io/controle_gastos/`
2. **Redirect URLs › Add URL:**
   - `https://t4voom.github.io/controle_gastos/`
   - `http://localhost:5173/controle_gastos/` (só se for rodar no computador)
3. **Save**.

## 4. E-mail de "esqueci a senha" (com código)

O link do e-mail só funciona no mesmo navegador em que a pessoa pediu (no celular, o app instalado e o
navegador são "navegadores" diferentes). Por isso o app pede um **código**, que funciona em qualquer lugar.

Em **Authentication › Emails › Templates › Reset Password** (pode aparecer como *Reset password*):

**Subject:**

```
Seu código para criar uma nova senha
```

**Body** (apague o que estiver lá e cole):

```html
<h2>Controle de Gastos · nova senha</h2>
<p>Seu código:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>Digite o código no app, na tela "Nova senha".</p>
<p>Ou, neste mesmo aparelho e navegador, <a href="{{ .ConfirmationURL }}">toque aqui para criar a senha</a>.</p>
<p>Se não foi você que pediu, ignore este e-mail: sua senha continua a mesma.</p>
```

**Save**.

> O Supabase grátis manda poucos e-mails por hora. Para até 10 pessoas é suficiente; se aparecer
> "Muitas tentativas", é só esperar um pouco.

## 5. Chaves do app (secrets do GitHub)

No Supabase, clique em **Connect** (no topo) ou vá em **Project Settings › API Keys** e copie:

- **Project URL** — algo como `https://abcdxyz.supabase.co`;
- a chave **publishable** (`sb_publishable_…`) **ou** a **anon public** (aba *Legacy API Keys*,
  começa com `eyJ…`). Qualquer uma das duas serve.

> ⚠️ **Nunca** copie a chave **secret** / **service_role**. Ela ignora todas as regras de segurança.

No GitHub, em **t4voom/controle_gastos › Settings › Secrets and variables › Actions › New repository
secret**, crie dois secrets:

| Name | Secret |
| --- | --- |
| `SUPABASE_URL` | a Project URL |
| `SUPABASE_ANON_KEY` | a chave publishable (ou anon) |

## 6. Publicar de novo

O site só pega os secrets num **commit novo** (o botão *Re-run* republica a versão antiga, sem eles).
O jeito mais fácil: abra o `README.md` no GitHub, clique no lápis ✏️, mude qualquer coisa (um espaço no
fim de uma linha) e **Commit changes** direto na `main`.

Em **Actions › Deploy no GitHub Pages**, o passo **Conferir o Supabase** deve mostrar
**Supabase configurado: sim**.

## 7. Criar a sua conta e convidar

1. Abra https://t4voom.github.io/controle_gastos/ (se o app já estava instalado, feche e abra de novo
   uma ou duas vezes até atualizar).
2. Aparece **Primeiro acesso**: coloque seu nome, **o mesmo e-mail do passo 2** e uma senha.
3. Para convidar alguém: **Configurações › Pessoas › Convidar pessoa** e mande o link (WhatsApp, copiar…).
   A pessoa abre o link, cria a conta e começa do zero, com os dados só dela.

No celular, é só abrir o site (ou o app instalado) e entrar com e-mail e senha.

---

## Dúvidas e problemas

**"Use o mesmo e-mail que foi colocado no lugar de SEU_EMAIL_AQUI"** — o e-mail da primeira conta tem
que ser igual ao do SQL. Errou no SQL? Rode o `schema.sql` de novo com o e-mail certo.

**"Esta conta ainda precisa confirmar o e-mail"** — falta desligar *Confirm email* (passo 3).

**"O banco do Supabase ainda não foi preparado"** — o `schema.sql` não foi rodado nesse projeto (passo 2).

**O app abriu sem pedir login** — os secrets não chegaram no site. Confira os nomes exatos
(`SUPABASE_URL`, `SUPABASE_ANON_KEY`) e publique com um commit novo (passo 6).

**Esqueci a senha** — na tela de entrar, **Esqueci a senha** › digite o e-mail › use o código que chegar.
Se o e-mail não chegar, olhe o spam e confira o passo 4. O administrador também pode trocar a senha de
alguém em **Authentication › Users** no painel do Supabase.

**Remover alguém** — **Configurações › Pessoas** › toque na pessoa › **Remover conta**. A conta e todos os
dados dela são apagados (não tem volta).

**Mudar o limite de 10 pessoas** — no SQL Editor: `update public.app_config set max_users = 15;`

**Projeto pausado** — no plano grátis, o Supabase pausa o projeto depois de uma semana sem nenhum uso.
O app avisa que não conseguiu sincronizar (os lançamentos ficam guardados no aparelho). Entre no painel e
clique em **Restore project**; em poucos minutos tudo volta.

**Backup** — **Configurações › Exportar CSV** a qualquer hora. No painel, **Table Editor** mostra as tabelas
e permite baixar cada uma em CSV.
