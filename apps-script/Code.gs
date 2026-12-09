/**
 * ═══════════════════════════════════════════════════════════════════
 *  CONTROLE DE GASTOS — API JSON sobre o Google Sheets
 * ═══════════════════════════════════════════════════════════════════
 *
 *  Cole este arquivo inteiro em Extensões › Apps Script (arquivo Code.gs)
 *  da sua planilha, defina a propriedade TOKEN e publique como Web App.
 *  Passo a passo completo: SETUP-SHEETS.md no repositório.
 *
 *  Endpoints (sempre respondem JSON):
 *    GET  ?action=ping&token=…            → testa a conexão
 *    GET  ?action=pull&token=…&since=ISO  → registros alterados desde `since`
 *    POST {token, action:"push", changes} → cria/edita/exclui em lote
 *         (o app envia Content-Type: text/plain para evitar preflight CORS)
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

var API_VERSION = 1;
var TOKEN_PROPERTY = 'TOKEN';
var DEFAULT_CATEGORY_ID = 'cat-outros';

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
      { h: 'id', k: 'id', t: 'text', tech: true, w: 150 },
      { h: 'categoriaId', k: 'categoryId', t: 'catId', tech: true, w: 140 },
      { h: 'grupoParcelas', k: 'groupId', t: 'text', tech: true, w: 150 },
      { h: 'fixoId', k: 'recurringId', t: 'text', tech: true, w: 150 },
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

function doGet(e) {
  return respond_(function () {
    var p = (e && e.parameter) || {};
    checkToken_(p.token);
    var action = p.action || 'pull';
    if (action === 'ping') return ping_();
    if (action === 'pull') return withLock_(function () { return pull_(p.since); });
    throw apiError_('BAD_REQUEST', 'Ação desconhecida: ' + action);
  });
}

function doPost(e) {
  return respond_(function () {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '');
    } catch (err) {
      throw apiError_('BAD_REQUEST', 'O corpo da requisição não é um JSON válido.');
    }
    checkToken_(body.token);
    if (body.action === 'push') return withLock_(function () { return push_(body.changes || {}); });
    if (body.action === 'pull') return withLock_(function () { return pull_(body.since); });
    if (body.action === 'ping') return ping_();
    throw apiError_('BAD_REQUEST', 'Ação desconhecida: ' + body.action);
  });
}

/**
 * Rode esta função UMA VEZ pelo editor (botão ▶ Executar) para autorizar o
 * script e criar as abas. Depois confira o log.
 */
function setup() {
  var ctx = createContext_();
  TABLE_ORDER.forEach(function (table) { loadTable_(ctx, table); });
  var token = PropertiesService.getScriptProperties().getProperty(TOKEN_PROPERTY);
  console.log('✅ Abas prontas: ' + TABLE_ORDER.map(function (t) { return SCHEMA[t].sheet; }).join(', '));
  console.log(token
    ? '✅ Token configurado (' + token.length + ' caracteres).'
    : '⚠️ Falta o token: Configurações do projeto › Propriedades do script › TOKEN');
}

/* ════════════════════════════════════════════════════════════════
 *  Ações
 * ════════════════════════════════════════════════════════════════ */

function ping_() {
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
  };
}

function pull_(since) {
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
  return { serverTime: serverTime, data: data };
}

function push_(changes) {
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
        st.values[pos] = toRow_(st, rec, ctx, serverTime, current);
        updatedRows.push(pos);
      } else {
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
  return { ss: ss, tz: ss.getSpreadsheetTimeZone() || 'America/Sao_Paulo', tables: {}, categories: null };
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
    case 'text': case 'catId': case 'installment': case 'month': return FMT_TEXT;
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
  st.def.columns.forEach(function (col) {
    var c = st.colIndex[col.h];
    var v = c === undefined ? '' : row[c];
    switch (col.t) {
      case 'catName': catName = String(v || ''); return;
      case 'catId': catId = String(v || '').trim(); return;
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

function checkToken_(token) {
  var expected = PropertiesService.getScriptProperties().getProperty(TOKEN_PROPERTY);
  if (!expected) {
    throw apiError_('NO_TOKEN_CONFIGURED', 'Defina a propriedade TOKEN nas configurações do projeto do Apps Script.');
  }
  if (typeof token !== 'string' || !safeEqual_(token, expected)) {
    Utilities.sleep(400); // atrasa tentativas de adivinhar o token
    throw apiError_('UNAUTHORIZED', 'Token inválido.');
  }
}

/** Comparação em tempo constante. */
function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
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

/** A linha tem conteúdo digitado? (Tipo e caixas de seleção sozinhos não contam.) */
function rowHasHumanData_(st, row) {
  return st.def.columns.some(function (col) {
    if (col.tech || col.t === 'txType' || col.t === 'bool') return false;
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
