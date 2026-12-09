/**
 * ═══════════════════════════════════════════════════════════════════
 *  CONTROLE DE GASTOS — API JSON sobre o Google Sheets
 * ═══════════════════════════════════════════════════════════════════
 *
 *  Cole este arquivo inteiro em Extensões › Apps Script (arquivo Code.gs)
 *  da sua planilha, rode a função setup (▶ Executar) e publique como
 *  Web App. Passo a passo completo: SETUP-SHEETS.md no repositório.
 *
 *  Contas: cada pessoa entra com e-mail e senha. A primeira conta (a do
 *  dono) é criada com a CHAVE DE CONFIGURAÇÃO que a função setup mostra no
 *  registro de execução; as outras pessoas entram por um link de convite
 *  gerado no app. As contas ficam nas Propriedades do script (senhas só
 *  como hash PBKDF2), nunca na planilha.
 *
 *  Endpoints (sempre respondem JSON; o app envia POST com
 *  Content-Type: text/plain para evitar preflight CORS):
 *    GET (qualquer)                               → status público, sem dados
 *    POST {action:"status"}                       → idem
 *    POST {action:"auth.setup", setupKey, name, email, password}
 *    POST {action:"auth.login", email, password}
 *    POST {action:"auth.inviteInfo", code}
 *    POST {action:"auth.accept", code, name, email, password}
 *    POST {action:"auth.recover", setupKey, email, password}
 *    POST {session, action:"ping"|"pull"|"push"|"auth.me"|
 *          "auth.changePassword"|"people.*", …}
 *
 *  Regras:
 *    • Abas criadas automaticamente: Lancamentos, Categorias, Orcamentos,
 *      Fixos, Config — com cabeçalhos formatados.
 *    • Nada é apagado de verdade: excluir = marcar a coluna "deleted".
 *    • Conflitos: vence o registro com `updatedAt` mais recente.
 *    • Editou direto na planilha? O gatilho onEdit atualiza `updatedAt`
 *      e cria `id` para linhas novas — o app recebe a mudança.
 * ═══════════════════════════════════════════════════════════════════
 */

var API_VERSION = 2;
var DEFAULT_CATEGORY_ID = 'cat-outros';

/* Contas e sessões (Propriedades do script). */
var SETUP_KEY_PROPERTY = 'CHAVE_CONFIGURACAO';
var USERS_PROPERTY = 'CONTAS';
var INVITES_PROPERTY = 'CONVITES';
var SECRET_PROPERTY = 'SEGREDO_SESSOES';
var DAY_MS = 24 * 60 * 60 * 1000;
var SESSION_DAYS = 365;
/** Sessões com mais de 30 dias são renovadas automaticamente. */
var SESSION_RENEW_AFTER_DAYS = 30;
var INVITE_DAYS = 7;
var PASSWORD_ITERATIONS = 2000;
var MIN_PASSWORD_LENGTH = 8;
var MAX_PEOPLE = 10;
var MAX_PENDING_INVITES = 20;
var CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

var PAYMENT_LABELS = { pix: 'Pix', credito: 'Crédito', debito: 'Débito', dinheiro: 'Dinheiro', boleto: 'Boleto', outro: 'Outro' };
var TYPE_LABELS = { expense: 'Gasto', income: 'Entrada' };

var FMT_TEXT = '@';
var FMT_DATE = 'dd/mm/yyyy';
var FMT_MONEY = '"R$" #,##0.00';
var FMT_INT = '0';

var COLOR_HEADER = '#18181b';
var COLOR_HEADER_TECH = '#3f3f46';
var COLOR_HEADER_TEXT = '#ffffff';

/** Colunas técnicas comuns a todas as abas. */
function techColumns_() {
  return [
    { h: 'createdAt', k: 'createdAt', t: 'text', tech: true, w: 170 },
    { h: 'updatedAt', k: 'updatedAt', t: 'text', tech: true, w: 170 },
    { h: 'syncedAt', k: 'syncedAt', t: 'text', tech: true, w: 170 },
    { h: 'deleted', k: 'deleted', t: 'bool', tech: true, w: 70 },
  ];
}

/**
 * Esquema das abas. `h` = cabeçalho, `k` = campo no JSON, `t` = tipo.
 * As colunas são localizadas pelo NOME do cabeçalho: você pode reordená-las
 * ou adicionar colunas suas na planilha sem quebrar nada.
 */
var SCHEMA = {
  categories: {
    sheet: 'Categorias',
    tab: '#a855f7',
    idHeader: 'id',
    columns: [
      { h: 'Nome', k: 'name', t: 'str', w: 160 },
      { h: 'Emoji', k: 'emoji', t: 'str', w: 70 },
      { h: 'Cor', k: 'color', t: 'text', w: 90 },
      { h: 'Tipo', k: 'kind', t: 'txType', w: 90 },
      { h: 'Palavras-chave', k: 'keywords', t: 'list', w: 420 },
      { h: 'Ordem', k: 'order', t: 'int', w: 70 },
      { h: 'id', k: 'id', t: 'text', tech: true, w: 150 },
    ].concat(techColumns_()),
  },
  transactions: {
    sheet: 'Lancamentos',
    tab: '#7c5cff',
    idHeader: 'id',
    columns: [
      { h: 'Data', k: 'date', t: 'date', w: 100 },
      { h: 'Descrição', k: 'description', t: 'str', w: 240 },
      { h: 'Valor', k: 'amountCents', t: 'money', w: 120 },
      { h: 'Tipo', k: 'type', t: 'txType', w: 90 },
      { h: 'Categoria', k: 'categoryId', t: 'catName', w: 150 },
      { h: 'Pagamento', k: 'payment', t: 'payment', w: 110 },
      { h: 'Parcela', k: '_installment', t: 'installment', w: 80 },
      { h: 'Observação', k: 'note', t: 'str', w: 220 },
      { h: 'Quem', k: 'authorId', t: 'authorName', w: 110 },
      { h: 'id', k: 'id', t: 'text', tech: true, w: 150 },
      { h: 'categoriaId', k: 'categoryId', t: 'catId', tech: true, w: 140 },
      { h: 'grupoParcelas', k: 'groupId', t: 'text', tech: true, w: 150 },
      { h: 'fixoId', k: 'recurringId', t: 'text', tech: true, w: 150 },
      { h: 'autorId', k: 'authorId', t: 'authorId', tech: true, w: 150 },
    ].concat(techColumns_()),
  },
  budgets: {
    sheet: 'Orcamentos',
    tab: '#fbbf24',
    idHeader: 'id',
    columns: [
      { h: 'Categoria', k: 'categoryId', t: 'catName', w: 160 },
      { h: 'Limite mensal', k: 'amountCents', t: 'money', w: 130 },
      { h: 'id', k: 'id', t: 'text', tech: true, w: 170 },
      { h: 'categoriaId', k: 'categoryId', t: 'catId', tech: true, w: 140 },
    ].concat(techColumns_()),
  },
  recurring: {
    sheet: 'Fixos',
    tab: '#34d399',
    idHeader: 'id',
    columns: [
      { h: 'Descrição', k: 'description', t: 'str', w: 200 },
      { h: 'Valor', k: 'amountCents', t: 'money', w: 120 },
      { h: 'Tipo', k: 'type', t: 'txType', w: 90 },
      { h: 'Categoria', k: 'categoryId', t: 'catName', w: 150 },
      { h: 'Pagamento', k: 'payment', t: 'payment', w: 110 },
      { h: 'Dia do mês', k: 'dayOfMonth', t: 'int', w: 90 },
      { h: 'Início', k: 'startMonth', t: 'month', w: 90 },
      { h: 'Fim', k: 'endMonth', t: 'month', w: 90 },
      { h: 'Ativo', k: 'active', t: 'bool', w: 70 },
      { h: 'id', k: 'id', t: 'text', tech: true, w: 150 },
      { h: 'categoriaId', k: 'categoryId', t: 'catId', tech: true, w: 140 },
    ].concat(techColumns_()),
  },
  settings: {
    sheet: 'Config',
    tab: '#71717a',
    idHeader: 'Chave',
    columns: [
      { h: 'Chave', k: 'id', t: 'text', w: 200 },
      { h: 'Valor', k: 'value', t: 'text', w: 260 },
    ].concat(techColumns_()),
  },
};

/** Categorias primeiro: os nomes são usados pelas outras abas. */
var TABLE_ORDER = ['categories', 'transactions', 'budgets', 'recurring', 'settings'];

/* ════════════════════════════════════════════════════════════════
 *  Entradas do Web App
 * ════════════════════════════════════════════════════════════════ */

/** Ações que não exigem sessão. */
var PUBLIC_ACTIONS = {
  status: function () { return status_(); },
  'auth.setup': function (body) { return withLock_(function () { return authSetup_(body); }); },
  'auth.login': function (body) { return authLogin_(body); },
  'auth.inviteInfo': function (body) { return inviteInfo_(body); },
  'auth.accept': function (body) { return withLock_(function () { return authAccept_(body); }); },
  'auth.recover': function (body) { return withLock_(function () { return authRecover_(body); }); },
};

/** Ações que exigem sessão válida: recebem (pessoa, corpo, contas). */
var SESSION_ACTIONS = {
  ping: function (user) { return ping_(user); },
  pull: function (user, body) { return withLock_(function () { return pull_(body.since, user); }); },
  push: function (user, body) { return withLock_(function () { return push_(body.changes || {}, user); }); },
  'auth.me': function (user, body, users) { return { user: publicUser_(user), people: peopleFor_(users, user) }; },
  'auth.changePassword': function (user, body) { return withLock_(function () { return changePassword_(user, body); }); },
  'people.list': function (user, body, users) { return peopleList_(user, users); },
  'people.invite': function (user) { return withLock_(function () { return peopleInvite_(user); }); },
  'people.resetLink': function (user, body) { return withLock_(function () { return peopleResetLink_(user, body); }); },
  'people.remove': function (user, body) { return withLock_(function () { return peopleRemove_(user, body); }); },
  'people.cancelInvite': function (user, body) { return withLock_(function () { return peopleCancelInvite_(user, body); }); },
};

function doGet() {
  return respond_(function () { return status_(); });
}

function doPost(e) {
  return respond_(function () {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      throw apiError_('BAD_REQUEST', 'O corpo da requisição não é um JSON válido.');
    }
    if (!body || typeof body !== 'object') throw apiError_('BAD_REQUEST', 'Requisição vazia.');
    var action = String(body.action || '');
    if (Object.prototype.hasOwnProperty.call(PUBLIC_ACTIONS, action)) return PUBLIC_ACTIONS[action](body);
    if (Object.prototype.hasOwnProperty.call(SESSION_ACTIONS, action)) {
      var auth = requireSession_(body.session);
      var out = SESSION_ACTIONS[action](auth.user, body, auth.users);
      // Sessão antiga renovada (a não ser que a ação já tenha emitido uma nova).
      if (auth.renewed && out.session === undefined) out.session = auth.renewed;
      return out;
    }
    throw apiError_('BAD_REQUEST', 'Ação desconhecida: ' + action);
  });
}

/**
 * Rode esta função pelo editor (botão ▶ Executar) para autorizar o script,
 * criar as abas e ver a CHAVE DE CONFIGURAÇÃO no registro de execução.
 * Pode rodar de novo quando quiser rever a chave.
 */
function setup() {
  var ctx = createContext_();
  TABLE_ORDER.forEach(function (table) { loadTable_(ctx, table); });
  secret_();
  var key = getSetupKey_();
  if (!key) {
    key = formatSetupKey_(randomCode_(20));
    PropertiesService.getScriptProperties().setProperty(SETUP_KEY_PROPERTY, key);
  }
  var users = loadUsers_();
  var owner = ownerOf_(users);
  console.log('✅ Abas prontas: ' + TABLE_ORDER.map(function (t) { return SCHEMA[t].sheet; }).join(', '));
  console.log('🔑 Chave de configuração: ' + key);
  if (owner) {
    var active = Object.keys(users).filter(function (id) { return !users[id].removed; }).length;
    console.log('👤 Dono: ' + owner.name + ' <' + owner.email + '> · pessoas com acesso: ' + active);
    console.log('   (A chave também serve para redefinir senhas em "Esqueci a senha".)');
  } else {
    console.log('👉 Agora publique como App da Web e, no app, use a URL e esta chave para criar sua conta.');
  }
}

/* ════════════════════════════════════════════════════════════════
 *  Ações
 * ════════════════════════════════════════════════════════════════ */

function status_() {
  var users = loadUsers_();
  return {
    app: 'controle-gastos',
    spreadsheetName: SpreadsheetApp.getActive().getName(),
    needsSetup: !ownerOf_(users),
    setupKeyReady: !!getSetupKey_(),
  };
}

function ping_(user) {
  var ss = SpreadsheetApp.getActive();
  var ctx = createContext_();
  var counts = {};
  TABLE_ORDER.forEach(function (table) {
    var st = loadTable_(ctx, table);
    counts[table] = st.values.length;
  });
  return {
    serverTime: new Date().toISOString(),
    spreadsheetName: ss.getName(),
    timeZone: ss.getSpreadsheetTimeZone(),
    counts: counts,
    user: publicUser_(user),
  };
}

function pull_(since, user) {
  var serverTime = new Date().toISOString();
  var sinceMs = since ? Date.parse(since) : NaN;
  var ctx = createContext_();
  var data = {};
  TABLE_ORDER.forEach(function (table) {
    var st = loadTable_(ctx, table);
    repairRows_(st, serverTime);
    var out = [];
    for (var i = 0; i < st.values.length; i++) {
      var row = st.values[i];
      if (!isNaN(sinceMs)) {
        var synced = Date.parse(cellText_(row, st, 'syncedAt'));
        if (!isNaN(synced) && synced <= sinceMs) continue;
      }
      var rec = fromRow_(st, row, ctx);
      if (rec) out.push(rec);
    }
    data[table] = out;
  });
  return { serverTime: serverTime, data: data, people: peopleFor_(ctx.users, user) };
}

function push_(changes, user) {
  var serverTime = new Date().toISOString();
  var ctx = createContext_();
  var result = { applied: 0, skipped: 0, invalid: 0 };

  TABLE_ORDER.forEach(function (table) {
    var incoming = Array.isArray(changes[table]) ? changes[table] : [];
    if (!incoming.length) return;
    var st = loadTable_(ctx, table);
    var idCol = st.colIndex[st.def.idHeader];

    // Índice id → posição na matriz de valores.
    var index = {};
    for (var i = 0; i < st.values.length; i++) {
      var id = String(st.values[i][idCol] || '').trim();
      if (id) index[id] = i;
    }

    // Se o mesmo id vier repetido no lote, fica o mais recente.
    var latest = {};
    incoming.forEach(function (rec) {
      if (!rec || typeof rec.id !== 'string' || !rec.id.trim() || typeof rec.updatedAt !== 'string') {
        result.invalid++;
        return;
      }
      var prev = latest[rec.id];
      if (!prev || isNewer_(rec.updatedAt, prev.updatedAt)) latest[rec.id] = rec;
    });

    var updatedRows = [];
    var inserts = [];
    var renamed = [];
    Object.keys(latest).forEach(function (id) {
      var rec = latest[id];
      var pos = index[id];
      if (pos !== undefined) {
        var current = st.values[pos];
        if (!isNewer_(rec.updatedAt, cellText_(current, st, 'updatedAt'))) {
          result.skipped++;
          return;
        }
        if (table === 'categories') {
          var oldName = String(current[st.colIndex.Nome] || '');
          if (rec.name && oldName && rec.name !== oldName) renamed.push(id);
        }
        if (table === 'transactions') rec = withAuthor_(rec, cellText_(current, st, 'autorId') || (user && user.id));
        st.values[pos] = toRow_(st, rec, ctx, serverTime, current);
        updatedRows.push(pos);
      } else {
        if (table === 'transactions') rec = withAuthor_(rec, user && user.id);
        var row = toRow_(st, rec, ctx, serverTime, null);
        index[id] = st.values.length + inserts.length;
        inserts.push(row);
      }
      if (table === 'categories') ctx.categories[id] = { name: String(rec.name || ''), deleted: rec.deleted === true };
      result.applied++;
    });

    writeRows_(st, updatedRows, inserts);
    if (renamed.length) propagateCategoryNames_(ctx, renamed);
  });

  return { serverTime: serverTime, result: result };
}

/** Lançamento sem autor: assume `fallback` (quem já constava ou quem enviou). */
function withAuthor_(rec, fallback) {
  if (rec.authorId || !fallback) return rec;
  var copy = {};
  Object.keys(rec).forEach(function (k) { copy[k] = rec[k]; });
  copy.authorId = fallback;
  return copy;
}

/* ════════════════════════════════════════════════════════════════
 *  Contas, sessões e convites
 *
 *  • Senhas: PBKDF2-HMAC-SHA256 com sal aleatório (nunca guardadas).
 *  • Sessão: "v1.<id>.<versão>.<expira>.<assinatura HMAC>". Trocar a senha
 *    ou remover a pessoa muda a versão e derruba as sessões antigas.
 *  • Convites e links de redefinir senha: código aleatório de uso único,
 *    guardado só como hash, válido por 7 dias.
 * ════════════════════════════════════════════════════════════════ */

function authSetup_(body) {
  var users = loadUsers_();
  if (ownerOf_(users)) {
    throw apiError_('ALREADY_SETUP', 'Esta planilha já tem dono. Entre com sua conta ou peça um convite.');
  }
  checkSetupKey_(body.setupKey);
  var name = cleanName_(body.name);
  var email = cleanEmail_(body.email);
  checkPassword_(body.password);
  var user = newUser_(name, email, body.password, 'owner');
  users[user.id] = user;
  saveUsers_(users);
  return sessionResponse_(user, users);
}

function authLogin_(body) {
  var users = loadUsers_();
  if (!ownerOf_(users)) {
    throw apiError_('NOT_SETUP', 'Esta planilha ainda não tem contas. Crie a conta do dono com a chave de configuração.');
  }
  var email = normalizeEmail_(body.email);
  var key = 'login:' + hashText_(email);
  var tooMany = 'Muitas tentativas. Espere 15 minutos e tente de novo.';
  throttle_(key, 5, tooMany);
  throttle_('login:*', 50, tooMany);
  var password = String(body.password || '');
  var user = findByEmail_(users, email);
  var ok = user && !user.removed ? verifyPassword_(user, password) : (hashPassword_(password, 'x', PASSWORD_ITERATIONS), false);
  if (!ok) {
    registerFailure_(key, 900);
    registerFailure_('login:*', 900);
    Utilities.sleep(300);
    throw apiError_('BAD_LOGIN', 'E-mail ou senha incorretos.');
  }
  clearFailures_(key);
  return sessionResponse_(user, users);
}

function inviteInfo_(body) {
  var found = findInvite_(body.code);
  var users = loadUsers_();
  var inviter = users[found.invite.createdBy];
  var out = {
    kind: found.invite.kind,
    invitedBy: inviter ? inviter.name : '',
    spreadsheetName: SpreadsheetApp.getActive().getName(),
    expiresAt: new Date(found.invite.exp).toISOString(),
  };
  if (found.invite.kind === 'reset') {
    var target = users[found.invite.userId];
    if (!target || target.removed) throw inviteInvalid_();
    out.name = target.name;
    out.email = target.email;
  }
  return out;
}

function authAccept_(body) {
  var found = findInvite_(body.code);
  var users = loadUsers_();
  var user;
  if (found.invite.kind === 'reset') {
    user = users[found.invite.userId];
    if (!user || user.removed) throw inviteInvalid_();
    checkPassword_(body.password);
    setPassword_(user, body.password);
  } else {
    var name = cleanName_(body.name);
    var email = cleanEmail_(body.email);
    checkPassword_(body.password);
    var existing = findByEmail_(users, email);
    if (existing && !existing.removed) {
      throw apiError_('EMAIL_TAKEN', 'Já existe uma conta com este e-mail. Entre com ela em vez de usar o convite.');
    }
    if (existing) {
      // Pessoa removida antes e convidada de novo: mesma conta, lançamentos continuam dela.
      user = existing;
      user.removed = false;
      user.name = name;
      user.role = 'member';
      setPassword_(user, body.password);
    } else {
      if (activeCount_(users) >= MAX_PEOPLE) throw apiError_('TOO_MANY_PEOPLE', 'Esta planilha já tem o máximo de ' + MAX_PEOPLE + ' pessoas.');
      user = newUser_(name, email, body.password, 'member');
      users[user.id] = user;
    }
  }
  delete found.invites[found.key];
  saveInvites_(found.invites);
  saveUsers_(users);
  return sessionResponse_(user, users);
}

function authRecover_(body) {
  checkSetupKey_(body.setupKey);
  var users = loadUsers_();
  var user = findByEmail_(users, normalizeEmail_(body.email));
  if (!user || user.removed) throw apiError_('NO_ACCOUNT', 'Não há conta com este e-mail nesta planilha.');
  checkPassword_(body.password);
  setPassword_(user, body.password);
  saveUsers_(users);
  return sessionResponse_(user, users);
}

function changePassword_(sessionUser, body) {
  var users = loadUsers_();
  var user = users[sessionUser.id];
  var key = 'login:' + hashText_(user.email);
  throttle_(key, 5, 'Muitas tentativas. Espere 15 minutos e tente de novo.');
  if (!verifyPassword_(user, String(body.current || ''))) {
    registerFailure_(key, 900);
    throw apiError_('BAD_LOGIN', 'A senha atual está incorreta.');
  }
  checkPassword_(body.password);
  setPassword_(user, body.password);
  saveUsers_(users);
  return sessionResponse_(user, users);
}

function peopleList_(user, users) {
  var out = { people: peopleFor_(users, user) };
  if (user.role === 'owner') out.invites = pendingInvites_(loadInvites_(), users);
  return out;
}

function peopleInvite_(user) {
  requireOwner_(user);
  var users = loadUsers_();
  if (activeCount_(users) >= MAX_PEOPLE) throw apiError_('TOO_MANY_PEOPLE', 'Esta planilha já tem o máximo de ' + MAX_PEOPLE + ' pessoas.');
  var invites = loadInvites_();
  if (Object.keys(invites).length >= MAX_PENDING_INVITES) {
    throw apiError_('TOO_MANY_INVITES', 'Há convites demais pendentes. Cancele alguns antes de criar outro.');
  }
  return createInvite_(invites, users, { kind: 'invite', createdBy: user.id });
}

function peopleResetLink_(user, body) {
  requireOwner_(user);
  var users = loadUsers_();
  var target = users[String(body.userId || '')];
  if (!target || target.removed) throw apiError_('NOT_FOUND', 'Pessoa não encontrada.');
  if (target.id === user.id) throw apiError_('BAD_REQUEST', 'Para a sua própria conta, use "Trocar senha".');
  var invites = loadInvites_();
  dropInvitesFor_(invites, target.id);
  return createInvite_(invites, users, { kind: 'reset', userId: target.id, createdBy: user.id });
}

function peopleRemove_(user, body) {
  requireOwner_(user);
  var users = loadUsers_();
  var target = users[String(body.userId || '')];
  if (!target || target.removed) throw apiError_('NOT_FOUND', 'Pessoa não encontrada.');
  if (target.role === 'owner') throw apiError_('BAD_REQUEST', 'A conta do dono não pode ser removida.');
  // Guarda nome e e-mail (os lançamentos continuam mostrando quem fez); apaga a senha.
  target.removed = true;
  target.ver = (Number(target.ver) || 1) + 1;
  target.hash = '';
  target.salt = '';
  saveUsers_(users);
  var invites = loadInvites_();
  if (dropInvitesFor_(invites, target.id)) saveInvites_(invites);
  return peopleList_(user, users);
}

function peopleCancelInvite_(user, body) {
  requireOwner_(user);
  var invites = loadInvites_();
  var id = String(body.id || '');
  if (Object.prototype.hasOwnProperty.call(invites, id)) {
    delete invites[id];
    saveInvites_(invites);
  }
  return peopleList_(user, loadUsers_());
}

/* ── Sessões ─────────────────────────────────────────────────── */

function issueSession_(user) {
  var exp = (Date.now() + SESSION_DAYS * DAY_MS).toString(36);
  var payload = 'v1.' + user.id + '.' + (Number(user.ver) || 1) + '.' + exp;
  return payload + '.' + sign_(payload);
}

function requireSession_(token) {
  var parts = typeof token === 'string' ? token.split('.') : [];
  if (parts.length !== 5 || parts[0] !== 'v1') throw sessionExpired_();
  var payload = parts.slice(0, 4).join('.');
  if (!safeEqual_(sign_(payload), parts[4])) throw sessionExpired_();
  var exp = parseInt(parts[3], 36);
  if (!(exp > Date.now())) throw sessionExpired_();
  var users = loadUsers_();
  var user = Object.prototype.hasOwnProperty.call(users, parts[1]) ? users[parts[1]] : null;
  if (!user || user.removed || String(Number(user.ver) || 1) !== parts[2]) throw sessionExpired_();
  var renewAt = (SESSION_DAYS - SESSION_RENEW_AFTER_DAYS) * DAY_MS;
  return { user: user, users: users, renewed: exp - Date.now() < renewAt ? issueSession_(user) : null };
}

function sessionResponse_(user, users) {
  return { session: issueSession_(user), user: publicUser_(user), people: peopleFor_(users, user) };
}

function sign_(payload) {
  var bytes = Utilities.computeHmacSha256Signature(payload, secret_(), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function secret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty(SECRET_PROPERTY);
  if (!secret) {
    secret = randomCode_(48);
    props.setProperty(SECRET_PROPERTY, secret);
  }
  return secret;
}

function sessionExpired_() {
  return apiError_('UNAUTHORIZED', 'Sua sessão expirou. Entre de novo.');
}

/* ── Pessoas ─────────────────────────────────────────────────── */

function newUser_(name, email, password, role) {
  var user = {
    id: 'u' + Utilities.getUuid().replace(/-/g, '').slice(0, 12),
    name: name,
    email: email,
    role: role,
    ver: 0,
    createdAt: new Date().toISOString(),
  };
  setPassword_(user, password);
  return user;
}

/** Nova senha: novo sal e nova versão (as outras sessões caem). */
function setPassword_(user, password) {
  user.salt = randomCode_(24);
  user.iter = PASSWORD_ITERATIONS;
  user.hash = hashPassword_(String(password), user.salt, user.iter);
  user.ver = (Number(user.ver) || 0) + 1;
}

function verifyPassword_(user, password) {
  if (!user.hash || !user.salt) return false;
  return safeEqual_(hashPassword_(password, user.salt, Number(user.iter) || PASSWORD_ITERATIONS), user.hash);
}

/** PBKDF2-HMAC-SHA256 com 32 bytes de saída (um bloco). */
function hashPassword_(password, salt, iterations) {
  var key = Utilities.newBlob(String(password)).getBytes();
  var u = Utilities.computeHmacSha256Signature(Utilities.newBlob(String(salt)).getBytes().concat([0, 0, 0, 1]), key);
  var out = u.slice();
  for (var i = 1; i < iterations; i++) {
    u = Utilities.computeHmacSha256Signature(u, key);
    for (var j = 0; j < out.length; j++) out[j] ^= u[j];
  }
  return Utilities.base64Encode(out);
}

function publicUser_(user) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

/** Lista de pessoas para o app (e-mails só para o dono). */
function peopleFor_(users, viewer) {
  users = users || {};
  return Object.keys(users).map(function (id) {
    var u = users[id];
    var p = { id: u.id, name: u.name, role: u.role, removed: u.removed === true };
    if (viewer && (viewer.role === 'owner' || viewer.id === u.id)) p.email = u.email;
    return p;
  }).sort(function (a, b) {
    if (a.role !== b.role) return a.role === 'owner' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function ownerOf_(users) {
  var ids = Object.keys(users || {});
  for (var i = 0; i < ids.length; i++) {
    if (users[ids[i]].role === 'owner' && !users[ids[i]].removed) return users[ids[i]];
  }
  return null;
}

function activeCount_(users) {
  return Object.keys(users).filter(function (id) { return !users[id].removed; }).length;
}

function findByEmail_(users, email) {
  if (!email) return null;
  var ids = Object.keys(users);
  for (var i = 0; i < ids.length; i++) {
    if (users[ids[i]].email === email) return users[ids[i]];
  }
  return null;
}

function requireOwner_(user) {
  if (user.role !== 'owner') throw apiError_('FORBIDDEN', 'Só o dono da planilha pode fazer isso.');
}

function loadUsers_() {
  return readJsonProperty_(USERS_PROPERTY);
}

function saveUsers_(users) {
  writeJsonProperty_(USERS_PROPERTY, users);
}

/* ── Convites ────────────────────────────────────────────────── */

function createInvite_(invites, users, data) {
  var code = randomCode_(32);
  var invite = { kind: data.kind, createdBy: data.createdBy, createdAt: new Date().toISOString(), exp: Date.now() + INVITE_DAYS * DAY_MS };
  if (data.userId) invite.userId = data.userId;
  invites[hashText_(code)] = invite;
  saveInvites_(invites);
  return { code: code, expiresAt: new Date(invite.exp).toISOString(), invites: pendingInvites_(invites, users) };
}

/** Acha um convite válido pelo código (e descarta os vencidos). */
function findInvite_(code) {
  throttle_('invite', 30, 'Muitas tentativas. Espere 15 minutos e tente de novo.');
  var invites = loadInvites_();
  var key = hashText_(String(code || '').trim());
  var invite = Object.prototype.hasOwnProperty.call(invites, key) ? invites[key] : null;
  if (!invite || !(invite.exp > Date.now())) {
    registerFailure_('invite', 900);
    throw inviteInvalid_();
  }
  return { key: key, invite: invite, invites: invites };
}

function pendingInvites_(invites, users) {
  return Object.keys(invites).map(function (id) {
    var inv = invites[id];
    var target = inv.userId && users[inv.userId];
    return { id: id, kind: inv.kind, createdAt: inv.createdAt, expiresAt: new Date(inv.exp).toISOString(), name: target ? target.name : '' };
  }).sort(function (a, b) { return a.createdAt < b.createdAt ? -1 : 1; });
}

/** Remove links de redefinir senha de uma pessoa. Retorna true se mudou algo. */
function dropInvitesFor_(invites, userId) {
  var changed = false;
  Object.keys(invites).forEach(function (id) {
    if (invites[id].userId === userId) {
      delete invites[id];
      changed = true;
    }
  });
  return changed;
}

function loadInvites_() {
  var invites = readJsonProperty_(INVITES_PROPERTY);
  var now = Date.now();
  Object.keys(invites).forEach(function (id) {
    if (!(invites[id].exp > now)) delete invites[id];
  });
  return invites;
}

function saveInvites_(invites) {
  writeJsonProperty_(INVITES_PROPERTY, invites);
}

function inviteInvalid_() {
  return apiError_('INVITE_INVALID', 'Este link não vale mais: expirou ou já foi usado. Peça um novo.');
}

/* ── Chave de configuração ───────────────────────────────────── */

function getSetupKey_() {
  return PropertiesService.getScriptProperties().getProperty(SETUP_KEY_PROPERTY) || '';
}

function checkSetupKey_(key) {
  var expected = getSetupKey_();
  if (!expected) {
    throw apiError_('NO_SETUP_KEY', 'O script ainda não tem chave de configuração. No editor do Apps Script, escolha a função setup e clique em ▶ Executar.');
  }
  throttle_('setup', 10, 'Muitas tentativas com a chave errada. Espere uma hora e tente de novo.');
  if (!safeEqual_(normalizeKey_(key), normalizeKey_(expected))) {
    registerFailure_('setup', 3600);
    Utilities.sleep(300);
    throw apiError_('BAD_SETUP_KEY', 'Chave de configuração incorreta. Rode a função setup no Apps Script para vê-la de novo.');
  }
}

function normalizeKey_(key) {
  return String(key || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

/** "ABCDEFGH…" → "ABCD-EFGH-…" */
function formatSetupKey_(raw) {
  return raw.match(/.{1,4}/g).join('-');
}

/* ── Validação ───────────────────────────────────────────────── */

function cleanName_(name) {
  var s = String(name || '').replace(/\s+/g, ' ').trim();
  if (!s) throw apiError_('BAD_REQUEST', 'Informe seu nome.');
  if (s.length > 40) throw apiError_('BAD_REQUEST', 'Nome muito longo (máximo de 40 letras).');
  return s;
}

function normalizeEmail_(email) {
  return String(email || '').trim().toLowerCase();
}

function cleanEmail_(email) {
  var s = normalizeEmail_(email);
  if (s.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) throw apiError_('BAD_REQUEST', 'E-mail inválido.');
  return s;
}

function checkPassword_(password) {
  var s = typeof password === 'string' ? password : '';
  if (s.length < MIN_PASSWORD_LENGTH) {
    throw apiError_('WEAK_PASSWORD', 'A senha precisa ter pelo menos ' + MIN_PASSWORD_LENGTH + ' caracteres.');
  }
  if (s.length > 200) throw apiError_('WEAK_PASSWORD', 'Senha longa demais.');
}

/* ── Limite de tentativas (CacheService) ─────────────────────── */

function attempts_(key) {
  return Number(CacheService.getScriptCache().get('tries:' + key)) || 0;
}

function throttle_(key, limit, message) {
  if (attempts_(key) >= limit) throw apiError_('TOO_MANY_ATTEMPTS', message);
}

function registerFailure_(key, seconds) {
  CacheService.getScriptCache().put('tries:' + key, String(attempts_(key) + 1), seconds);
}

function clearFailures_(key) {
  CacheService.getScriptCache().remove('tries:' + key);
}

/* ── Aleatoriedade, hash e propriedades ──────────────────────── */

/** Código aleatório com letras e números fáceis de ler (sem 0/O, 1/I). */
function randomCode_(length) {
  var out = '';
  while (out.length < length) {
    var seed = Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random();
    var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, seed, Utilities.Charset.UTF_8);
    for (var i = 0; i < bytes.length && out.length < length; i++) out += CODE_ALPHABET.charAt(bytes[i] & 31);
  }
  return out;
}

function hashText_(text) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(text), Utilities.Charset.UTF_8);
  return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, '');
}

function readJsonProperty_(name) {
  var raw = PropertiesService.getScriptProperties().getProperty(name);
  if (!raw) return {};
  try {
    var parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (err) {
    console.error('Propriedade ' + name + ' corrompida: ' + err);
    return {};
  }
}

function writeJsonProperty_(name, value) {
  PropertiesService.getScriptProperties().setProperty(name, JSON.stringify(value));
}

/* ════════════════════════════════════════════════════════════════
 *  Gatilho simples: edições feitas direto na planilha
 * ════════════════════════════════════════════════════════════════ */

function onEdit(e) {
  try {
    if (!e || !e.range) return;
    var sheet = e.range.getSheet();
    var table = tableBySheetName_(sheet.getName());
    if (!table) return;
    var startRow = Math.max(2, e.range.getRow());
    var endRow = e.range.getLastRow();
    if (endRow < startRow) return;

    var def = SCHEMA[table];
    var width = sheet.getLastColumn();
    var header = sheet.getRange(1, 1, 1, width).getValues()[0];
    var colIndex = headerIndex_(header);
    var st = { table: table, def: def, sheet: sheet, colIndex: colIndex, width: width, values: [] };
    var n = endRow - startRow + 1;
    var rows = sheet.getRange(startRow, 1, n, width).getValues();
    var now = new Date().toISOString();
    var catByName = table === 'categories' ? null : categoriesByName_(SpreadsheetApp.getActive());
    var touched = false;

    for (var i = 0; i < rows.length; i++) {
      var row = rows[i];
      if (!rowHasHumanData_(st, row)) {
        // Apagou o conteúdo de uma linha existente → conta como exclusão.
        if (cellText_(row, st, def.idHeader) && colIndex.deleted !== undefined && !toBool_(row[colIndex.deleted])) {
          row[colIndex.deleted] = true;
          setCell_(st, row, 'updatedAt', now);
          setCell_(st, row, 'syncedAt', now);
          touched = true;
        }
        continue;
      }
      touched = true;
      setCell_(st, row, def.idHeader, cellText_(row, st, def.idHeader) || (table === 'settings' ? '' : Utilities.getUuid()));
      if (!cellText_(row, st, 'createdAt')) setCell_(st, row, 'createdAt', now);
      setCell_(st, row, 'updatedAt', now);
      setCell_(st, row, 'syncedAt', now);
      if (colIndex.deleted !== undefined && row[colIndex.deleted] === '') row[colIndex.deleted] = false;
      if (colIndex.Tipo !== undefined && row[colIndex.Tipo] === '') row[colIndex.Tipo] = TYPE_LABELS.expense;
      // Categoria escolhida pelo nome → atualiza o id técnico.
      if (catByName && colIndex.Categoria !== undefined && colIndex.categoriaId !== undefined) {
        var found = catByName[normalize_(row[colIndex.Categoria])];
        if (found) row[colIndex.categoriaId] = found;
      }
    }
    if (!touched) return;

    applyCheckboxes_(st, startRow, n);
    var cols = [def.idHeader, 'createdAt', 'updatedAt', 'syncedAt', 'deleted', 'Tipo', 'categoriaId'];
    cols.forEach(function (name) {
      var c = colIndex[name];
      if (c === undefined) return;
      if (table === 'settings' && name === def.idHeader) return;
      sheet.getRange(startRow, c + 1, n, 1).setValues(rows.map(function (r) { return [r[c]]; }));
    });
  } catch (err) {
    console.error('onEdit: ' + (err && err.stack ? err.stack : err));
  }
}

/* ════════════════════════════════════════════════════════════════
 *  Abas, leitura e escrita
 * ════════════════════════════════════════════════════════════════ */

function createContext_() {
  var ss = SpreadsheetApp.getActive();
  return { ss: ss, tz: ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo', tables: {}, categories: null, users: loadUsers_() };
}

function loadTable_(ctx, table) {
  if (ctx.tables[table]) return ctx.tables[table];
  if (table !== 'categories' && !ctx.categories) loadTable_(ctx, 'categories');
  var def = SCHEMA[table];
  var sheet = ensureSheet_(ctx, def);
  var width = sheet.getLastColumn();
  var lastRow = sheet.getLastRow();
  var header = sheet.getRange(1, 1, 1, width).getValues()[0];
  var values = lastRow > 1 ? sheet.getRange(2, 1, lastRow - 1, width).getValues() : [];
  var st = { table: table, def: def, sheet: sheet, colIndex: headerIndex_(header), width: width, values: values };
  ctx.tables[table] = st;

  if (table === 'categories') {
    ctx.categories = {};
    values.forEach(function (row) {
      var id = cellText_(row, st, 'id');
      if (id) ctx.categories[id] = { name: String(row[st.colIndex.Nome] || ''), deleted: toBool_(row[st.colIndex.deleted]) };
    });
  }
  return st;
}

/** Cria a aba (ou colunas que faltam) com cabeçalhos e formatação. */
function ensureSheet_(ctx, def) {
  var ss = ctx.ss;
  var sheet = ss.getSheetByName(def.sheet);
  var created = false;
  if (!sheet) {
    var isFirst = !ss.getSheetByName(SCHEMA.transactions.sheet) && !ss.getSheetByName(SCHEMA.categories.sheet);
    sheet = ss.insertSheet(def.sheet);
    created = true;
    if (isFirst) firstRunCleanup_(ss);
  }
  var width = Math.max(sheet.getLastColumn(), 1);
  var header = sheet.getRange(1, 1, 1, width).getValues()[0];
  var colIndex = headerIndex_(header);
  var missing = def.columns.filter(function (c) { return colIndex[c.h] === undefined; });
  if (!missing.length) return sheet;

  var start = created || sheet.getLastColumn() === 0 ? 1 : sheet.getLastColumn() + 1;
  var needed = start + missing.length - 1;
  if (needed > sheet.getMaxColumns()) sheet.insertColumnsAfter(sheet.getMaxColumns(), needed - sheet.getMaxColumns());
  sheet.getRange(1, start, 1, missing.length).setValues([missing.map(function (c) { return c.h; })]);

  missing.forEach(function (col, i) {
    var c = start + i;
    sheet.getRange(1, c)
      .setFontWeight('bold')
      .setFontColor(COLOR_HEADER_TEXT)
      .setBackground(col.tech ? COLOR_HEADER_TECH : COLOR_HEADER);
    if (col.w) sheet.setColumnWidth(c, col.w);
  });
  sheet.setFrozenRows(1);
  if (def.tab) sheet.setTabColor(def.tab);

  var fresh = { def: def, sheet: sheet, colIndex: headerIndex_(sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0]) };
  applyColumnRules_(ctx, fresh, 2, sheet.getMaxRows() - 1, missing);
  if (created && def === SCHEMA.transactions) addIncomeHighlight_(fresh);
  return sheet;
}

/** Formatos de número e listas suspensas para um intervalo de linhas. */
function applyColumnRules_(ctx, st, startRow, numRows, onlyColumns) {
  if (numRows <= 0) return;
  var sheet = st.sheet;
  var columns = onlyColumns || st.def.columns;
  columns.forEach(function (col) {
    var c = st.colIndex[col.h];
    if (c === undefined) return;
    var range = sheet.getRange(startRow, c + 1, numRows, 1);
    var fmt = numberFormat_(col.t);
    if (fmt) range.setNumberFormat(fmt);
    var rule = validationRule_(ctx, col.t);
    if (rule) range.setDataValidation(rule);
  });
}

function numberFormat_(type) {
  switch (type) {
    case 'date': return FMT_DATE;
    case 'money': return FMT_MONEY;
    case 'int': return FMT_INT;
    case 'text': case 'catId': case 'authorId': case 'installment': case 'month': return FMT_TEXT;
    default: return null;
  }
}

function validationRule_(ctx, type) {
  var b = SpreadsheetApp.newDataValidation().setAllowInvalid(true);
  switch (type) {
    case 'txType': return b.requireValueInList([TYPE_LABELS.expense, TYPE_LABELS.income], true).build();
    case 'payment':
      return b.requireValueInList(Object.keys(PAYMENT_LABELS).map(function (k) { return PAYMENT_LABELS[k]; }), true).build();
    case 'catName': {
      var cats = ctx.ss.getSheetByName(SCHEMA.categories.sheet);
      if (!cats || cats.getLastColumn() === 0) return null;
      var nameCol = headerIndex_(cats.getRange(1, 1, 1, cats.getLastColumn()).getValues()[0]).Nome;
      if (nameCol === undefined) return null;
      return b.requireValueInRange(cats.getRange(2, nameCol + 1, Math.max(cats.getMaxRows() - 1, 1), 1), true).build();
    }
    default: return null;
  }
}

/** Valores de "Entrada" em verde na aba Lancamentos. */
function addIncomeHighlight_(st) {
  var typeCol = st.colIndex.Tipo;
  var valueCol = st.colIndex.Valor;
  if (typeCol === undefined || valueCol === undefined) return;
  var letter = columnLetter_(typeCol + 1);
  var rule = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=$' + letter + '2="' + TYPE_LABELS.income + '"')
    .setFontColor('#059669')
    .setRanges([st.sheet.getRange(2, valueCol + 1, st.sheet.getMaxRows() - 1, 1)])
    .build();
  var rules = st.sheet.getConditionalFormatRules();
  rules.push(rule);
  st.sheet.setConditionalFormatRules(rules);
}

/** Primeira execução: idioma pt-BR e remove a aba vazia padrão ("Página1"). */
function firstRunCleanup_(ss) {
  try {
    if (ss.getSpreadsheetLocale() !== 'pt_BR') ss.setSpreadsheetLocale('pt_BR');
  } catch (err) {
    console.warn('Não foi possível ajustar o idioma: ' + err);
  }
  ss.getSheets().forEach(function (sh) {
    var name = sh.getName();
    var isDefault = /^(Página|Planilha|Folha|Sheet|Hoja)\s?1$/i.test(name);
    if (isDefault && sh.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sh);
  });
}

/** Linhas criadas à mão (sem id): ganham id e carimbos. */
function repairRows_(st, now) {
  var idHeader = st.def.idHeader;
  var fixes = [];
  for (var i = 0; i < st.values.length; i++) {
    var row = st.values[i];
    if (cellText_(row, st, idHeader) && cellText_(row, st, 'updatedAt')) continue;
    if (!rowHasHumanData_(st, row)) continue;
    if (st.table === 'settings' && !cellText_(row, st, idHeader)) continue;
    if (!cellText_(row, st, idHeader)) setCell_(st, row, idHeader, Utilities.getUuid());
    if (!cellText_(row, st, 'createdAt')) setCell_(st, row, 'createdAt', now);
    setCell_(st, row, 'updatedAt', now);
    setCell_(st, row, 'syncedAt', now);
    if (st.colIndex.deleted !== undefined && row[st.colIndex.deleted] === '') row[st.colIndex.deleted] = false;
    fixes.push(i);
  }
  writeRows_(st, fixes, []);
}

/**
 * Grava linhas alteradas (posições em st.values) e novas linhas no fim.
 * Muitas alterações → reescreve o bloco inteiro (mais rápido).
 */
function writeRows_(st, updatedPositions, inserts) {
  var sheet = st.sheet;
  if (updatedPositions.length > 25) {
    sheet.getRange(2, 1, st.values.length, st.width).setValues(st.values);
  } else {
    updatedPositions.forEach(function (pos) {
      sheet.getRange(pos + 2, 1, 1, st.width).setValues([st.values[pos]]);
    });
  }
  if (!inserts.length) return;
  var firstRow = st.values.length + 2;
  var lastNeeded = firstRow + inserts.length - 1;
  var maxRows = sheet.getMaxRows();
  if (lastNeeded > maxRows) {
    var extra = lastNeeded - maxRows + 200;
    sheet.insertRowsAfter(maxRows, extra);
    applyColumnRules_({ ss: SpreadsheetApp.getActive() }, st, maxRows + 1, extra);
  }
  sheet.getRange(firstRow, 1, inserts.length, st.width).setValues(inserts);
  inserts.forEach(function (row) { st.values.push(row); });
  applyCheckboxes_(st, firstRow, inserts.length);
}

/**
 * Caixas de seleção só nas linhas com dados (em linhas vazias o Sheets
 * passaria a considerá-las preenchidas).
 */
function applyCheckboxes_(st, startRow, numRows) {
  if (numRows <= 0) return;
  var rule = SpreadsheetApp.newDataValidation().requireCheckbox().build();
  st.def.columns.forEach(function (col) {
    var c = st.colIndex[col.h];
    if (col.t === 'bool' && c !== undefined) st.sheet.getRange(startRow, c + 1, numRows, 1).setDataValidation(rule);
  });
}

/** Nome da categoria mudou → atualiza a coluna "Categoria" das outras abas. */
function propagateCategoryNames_(ctx, ids) {
  ['transactions', 'budgets', 'recurring'].forEach(function (table) {
    var st = loadTable_(ctx, table);
    var nameCol = st.colIndex.Categoria;
    var idCol = st.colIndex.categoriaId;
    if (nameCol === undefined || idCol === undefined || !st.values.length) return;
    var changed = false;
    var column = st.values.map(function (row) {
      var id = String(row[idCol] || '');
      if (ids.indexOf(id) >= 0 && ctx.categories[id]) {
        row[nameCol] = ctx.categories[id].name;
        changed = true;
      }
      return [row[nameCol]];
    });
    if (changed) st.sheet.getRange(2, nameCol + 1, column.length, 1).setValues(column);
  });
}

/* ════════════════════════════════════════════════════════════════
 *  Conversão linha ⇄ JSON
 * ════════════════════════════════════════════════════════════════ */

function toRow_(st, rec, ctx, serverTime, existing) {
  var row = existing ? existing.slice() : new Array(st.width).fill('');
  while (row.length < st.width) row.push('');
  st.def.columns.forEach(function (col) {
    var c = st.colIndex[col.h];
    if (c === undefined) return;
    if (col.h === 'syncedAt') {
      row[c] = serverTime;
      return;
    }
    row[c] = toCell_(col, rec, ctx);
  });
  return row;
}

function toCell_(col, rec, ctx) {
  var v = rec[col.k];
  switch (col.t) {
    case 'date': return isoToDate_(v);
    case 'str': return escapeFormula_(v === null || v === undefined ? '' : String(v));
    case 'text': return v === null || v === undefined ? '' : String(v);
    case 'money': return Math.round(Number(v) || 0) / 100;
    case 'int': return Number(v) || 0;
    case 'bool': return v === true;
    case 'txType': return v === 'income' ? TYPE_LABELS.income : TYPE_LABELS.expense;
    case 'payment': return v && PAYMENT_LABELS[v] ? PAYMENT_LABELS[v] : '';
    case 'list': return Array.isArray(v) ? v.join(', ') : '';
    case 'month': return monthToCell_(v);
    case 'catName': {
      var cat = ctx.categories && ctx.categories[v];
      return escapeFormula_(cat ? cat.name : String(v || ''));
    }
    case 'catId': return String(v || '');
    case 'authorName': {
      var person = ctx.users && ctx.users[v];
      return escapeFormula_(person ? person.name : '');
    }
    case 'authorId': return String(v || '');
    case 'installment':
      return rec.installmentIndex && rec.installmentTotal ? rec.installmentIndex + '/' + rec.installmentTotal : '';
    default: return v === undefined ? '' : v;
  }
}

function fromRow_(st, row, ctx) {
  var id = cellText_(row, st, st.def.idHeader);
  if (!id) return null;
  var rec = {};
  var catName = '';
  var catId = '';
  var authorName = '';
  var authorId = '';
  st.def.columns.forEach(function (col) {
    var c = st.colIndex[col.h];
    var v = c === undefined ? '' : row[c];
    switch (col.t) {
      case 'catName': catName = String(v || ''); return;
      case 'catId': catId = String(v || '').trim(); return;
      case 'authorName': authorName = String(v || ''); return;
      case 'authorId': authorId = String(v || '').trim(); return;
      case 'installment': {
        var parts = parseInstallment_(v);
        rec.installmentIndex = parts ? parts[0] : null;
        rec.installmentTotal = parts ? parts[1] : null;
        return;
      }
      default:
        if (col.h === 'syncedAt') return;
        rec[col.k] = fromCell_(col.t, v, ctx);
    }
  });
  rec.id = id;

  if (st.def.columns.some(function (c) { return c.t === 'catName' || c.t === 'catId'; })) {
    rec.categoryId = resolveCategoryId_(ctx, catName, catId);
  }
  // Valores padrão para linhas preenchidas à mão.
  if (!rec.createdAt) rec.createdAt = rec.updatedAt || new Date(0).toISOString();
  if (!rec.updatedAt) rec.updatedAt = rec.createdAt;
  if (st.table === 'transactions') {
    rec.authorId = resolveAuthorId_(ctx, authorName, authorId);
    if (!rec.date) rec.date = isoDateOf_(rec.createdAt, ctx.tz);
    rec.groupId = rec.groupId || null;
    rec.recurringId = rec.recurringId || null;
    rec.note = rec.note || '';
  }
  if (st.table === 'recurring') {
    rec.dayOfMonth = Math.min(31, Math.max(1, Math.round(rec.dayOfMonth) || 1));
    if (!rec.startMonth) rec.startMonth = isoDateOf_(rec.createdAt, ctx.tz).slice(0, 7);
  }
  if (st.table === 'categories') {
    if (!/^#[0-9a-f]{6}$/i.test(rec.color || '')) rec.color = '#71717a';
    if (!rec.emoji) rec.emoji = '📦';
  }
  return rec;
}

function fromCell_(type, v, ctx) {
  switch (type) {
    case 'date': return cellToIsoDate_(v, ctx.tz);
    case 'str': return v === null || v === undefined ? '' : String(v);
    case 'text': return v instanceof Date ? v.toISOString() : v === null || v === undefined ? '' : String(v).trim();
    case 'money': return parseMoneyCell_(v);
    case 'int': return Number(v) || 0;
    case 'bool': return toBool_(v);
    case 'txType': return /^(entrada|income|receita|\+)/i.test(String(v).trim()) ? 'income' : 'expense';
    case 'payment': return paymentFromCell_(v);
    case 'list':
      return String(v || '').split(/[,;\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    case 'month': return cellToMonth_(v, ctx.tz);
    default: return v;
  }
}

function resolveCategoryId_(ctx, name, id) {
  var key = normalize_(name);
  if (key) {
    var ids = Object.keys(ctx.categories || {});
    // Prefere a categoria do id técnico se o nome bater; senão, a primeira não excluída com esse nome.
    if (id && ctx.categories[id] && normalize_(ctx.categories[id].name) === key) return id;
    for (var i = 0; i < ids.length; i++) {
      var c = ctx.categories[ids[i]];
      if (!c.deleted && normalize_(c.name) === key) return ids[i];
    }
  }
  return id || DEFAULT_CATEGORY_ID;
}

/**
 * Autor do lançamento: o id técnico, a não ser que alguém tenha trocado o
 * nome na coluna "Quem". Linhas digitadas na planilha sem autor ficam com o
 * dono (só ele tem acesso direto à planilha).
 */
function resolveAuthorId_(ctx, name, id) {
  var users = ctx.users || {};
  var key = normalize_(name);
  if (id && users[id] && (!key || normalize_(users[id].name) === key)) return id;
  if (key) {
    var ids = Object.keys(users);
    for (var i = 0; i < ids.length; i++) {
      if (!users[ids[i]].removed && normalize_(users[ids[i]].name) === key) return ids[i];
    }
  }
  if (id) return id;
  var owner = ownerOf_(users);
  return owner ? owner.id : '';
}

function categoriesByName_(ss) {
  var sheet = ss.getSheetByName(SCHEMA.categories.sheet);
  var out = {};
  if (!sheet || sheet.getLastRow() < 2) return out;
  var width = sheet.getLastColumn();
  var header = headerIndex_(sheet.getRange(1, 1, 1, width).getValues()[0]);
  var rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, width).getValues();
  rows.forEach(function (row) {
    var id = String(row[header.id] || '');
    if (id && !toBool_(row[header.deleted])) {
      var key = normalize_(row[header.Nome]);
      if (key && !out[key]) out[key] = id;
    }
  });
  return out;
}

/* ════════════════════════════════════════════════════════════════
 *  Utilitários
 * ════════════════════════════════════════════════════════════════ */

function respond_(fn) {
  var out;
  try {
    var data = fn();
    out = { ok: true, apiVersion: API_VERSION };
    Object.keys(data).forEach(function (k) { out[k] = data[k]; });
  } catch (err) {
    var known = err && err.apiCode;
    if (!known) console.error(err && err.stack ? err.stack : err);
    out = {
      ok: false,
      apiVersion: API_VERSION,
      error: {
        code: known ? err.apiCode : 'INTERNAL',
        message: known ? err.message : 'Erro interno no script: ' + (err && err.message ? err.message : err),
      },
    };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, message) {
  var err = new Error(message);
  err.apiCode = code;
  return err;
}

/** Comparação em tempo constante. */
function safeEqual_(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw apiError_('BUSY', 'A planilha está ocupada. Tente de novo em instantes.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function headerIndex_(header) {
  var map = {};
  header.forEach(function (h, i) {
    var key = String(h || '').trim();
    if (key && map[key] === undefined) map[key] = i;
  });
  return map;
}

function tableBySheetName_(name) {
  for (var i = 0; i < TABLE_ORDER.length; i++) {
    if (SCHEMA[TABLE_ORDER[i]].sheet === name) return TABLE_ORDER[i];
  }
  return null;
}

function cellText_(row, st, header) {
  var c = st.colIndex[header];
  if (c === undefined) return '';
  var v = row[c];
  if (v instanceof Date) return v.toISOString();
  return v === null || v === undefined ? '' : String(v).trim();
}

function setCell_(st, row, header, value) {
  var c = st.colIndex[header];
  if (c !== undefined) row[c] = value;
}

/** A linha tem conteúdo digitado? (Tipo, Quem e caixas de seleção sozinhos não contam.) */
function rowHasHumanData_(st, row) {
  return st.def.columns.some(function (col) {
    if (col.tech || col.t === 'txType' || col.t === 'bool' || col.t === 'authorName') return false;
    var c = st.colIndex[col.h];
    return c !== undefined && row[c] !== '' && row[c] !== null && row[c] !== false;
  });
}

function isNewer_(a, b) {
  var ta = Date.parse(a);
  var tb = Date.parse(b);
  if (isNaN(tb)) return !isNaN(ta);
  return !isNaN(ta) && ta > tb;
}

function toBool_(v) {
  if (v === true) return true;
  var s = String(v).trim().toLowerCase();
  return s === 'true' || s === 'verdadeiro' || s === 'sim' || s === '1' || s === 'x';
}

function normalize_(text) {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function escapeFormula_(s) {
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

/** "2026-12-05" → Date ao meio-dia (evita trocar de dia por causa de fuso). */
function isoToDate_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return '';
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
}

function cellToIsoDate_(v, tz) {
  if (v instanceof Date && !isNaN(v.getTime())) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  var s = String(v || '').trim();
  var br = /^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/.exec(s);
  if (br) {
    var y = br[3].length === 2 ? '20' + br[3] : br[3];
    return y + '-' + pad2_(br[2]) + '-' + pad2_(br[1]);
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return '';
}

function isoDateOf_(isoDateTime, tz) {
  var d = new Date(isoDateTime);
  if (isNaN(d.getTime()) || d.getTime() === 0) d = new Date();
  return Utilities.formatDate(d, tz, 'yyyy-MM-dd');
}

/** "2026-12" → "12/2026" (mais legível na planilha). */
function monthToCell_(v) {
  var m = /^(\d{4})-(\d{2})$/.exec(String(v || ''));
  return m ? m[2] + '/' + m[1] : '';
}

function cellToMonth_(v, tz) {
  if (v instanceof Date && !isNaN(v.getTime())) return Utilities.formatDate(v, tz, 'yyyy-MM');
  var s = String(v || '').trim();
  var br = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (br) return br[2] + '-' + pad2_(br[1]);
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return null;
}

function parseInstallment_(v) {
  if (v instanceof Date && !isNaN(v.getTime())) return [v.getDate(), v.getMonth() + 1];
  var m = /^(\d{1,2})\s*\/\s*(\d{1,2})$/.exec(String(v || '').trim());
  if (!m) return null;
  var i = Number(m[1]);
  var n = Number(m[2]);
  return i >= 1 && n >= 1 && i <= n ? [i, n] : null;
}

function parseMoneyCell_(v) {
  if (typeof v === 'number') return Math.round(Math.abs(v) * 100);
  var s = String(v || '').replace(/r\$|\s/gi, '');
  if (!s) return 0;
  if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
  var n = Number(s);
  return isNaN(n) ? 0 : Math.round(Math.abs(n) * 100);
}

function paymentFromCell_(v) {
  var key = normalize_(v);
  if (!key) return null;
  var map = { pix: 'pix', credito: 'credito', cartao: 'credito', debito: 'debito', dinheiro: 'dinheiro', boleto: 'boleto', outro: 'outro' };
  return map[key] || 'outro';
}

function pad2_(n) {
  return ('0' + n).slice(-2);
}

function columnLetter_(n) {
  var s = '';
  while (n > 0) {
    var m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
