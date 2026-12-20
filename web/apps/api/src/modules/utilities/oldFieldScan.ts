import type { Tx } from '@datacare/db';
import {
  executeBound,
  executeCompiled,
  queryBound,
  queryCompiled,
  quoteIdent,
} from '../security/sql.js';
import { tableColumnTypesTx } from '../shared/schemaCatalog.js';
import { OLD_FIELD_STATEMENTS } from './oldFieldStatements.js';

/**
 * Old Field checked against the web's data (WP-D3F, G109).
 *
 * The desktop's Old Field button runs 1,768 statements to upgrade an old database (`MS_UPDATE.cs:9412-32332`). 427 of
 * them change or add business rows (`oldFieldStatements.ts`). This module reads each of those as the desktop wrote it
 * and counts, read-only, the rows of the session's tenant and company it would change: an UPDATE changes a row its WHERE
 * selects whose SET values it does not already hold; an UPDATE ... FROM a row that has such a partner row; an INSERT of
 * a starting row adds it when no row of that key exists. Nothing is written. The owner's default for "may web rows hold
 * the empty values these statements fill?" is no (plan G109), so a row counted here is a finding, not an excuse.
 *
 * The desktop's T-SQL is read by a small parser, not spliced: identifiers come from the statement and must be columns
 * of the web table (`tableColumnTypesTx`), literals are quoted again, and the values the desktop splices in (`{CO}`,
 * `{LC}`, `{YEAR}`, `{OPENING}`) are bound. A statement that names a table or column the web does not have has nothing
 * to change there; a statement SQL Server would refuse (a syntax error) changes nothing on the desktop either. Both are
 * reported as such, never as a clean result. Text compares as SQL Server compares it, without trailing blanks.
 */

export type OldFieldClass = 'b-book' | 'b-null' | 'b-fix' | 'seed-master' | 'a-done' | 'a-admin';

export interface OldFieldStatement {
  /** `MS_UPDATE.cs` line. */
  line: number;
  cls: OldFieldClass;
  /** The statement as the desktop runs it, the spliced values named. */
  sql: string;
}

export const OLD_FIELD_DATA: readonly OldFieldStatement[] = OLD_FIELD_STATEMENTS.map((entry) => {
  const [line = '', cls = '', ...sql] = entry.split('|');
  return { line: Number(line), cls: cls as OldFieldClass, sql: sql.join('|') };
});

// ---- The parser ------------------------------------------------------------------------------------------------------

type Token =
  | { t: 'id'; v: string }
  | { t: 'str'; v: string }
  | { t: 'num'; v: string }
  | { t: 'ph'; v: string }
  | { t: 'op'; v: string };

const PLACEHOLDER = /^\{(CO|LC|YEAR|OPENING)\}$/;

export function tokenize(sql: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === "'") {
      let value = '';
      let j = i + 1;
      for (; j < sql.length; j++) {
        if (sql[j] === "'") {
          if (sql[j + 1] === "'") {
            value += "'";
            j++;
            continue;
          }
          break;
        }
        value += sql[j];
      }
      if (j >= sql.length) throw new Error('an unterminated text');
      out.push(
        PLACEHOLDER.test(value) ? { t: 'ph', v: value.slice(1, -1) } : { t: 'str', v: value },
      );
      i = j + 1;
      continue;
    }
    if (ch === '{') {
      const j = sql.indexOf('}', i);
      out.push({ t: 'ph', v: sql.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    const number = /^(?:\d+(?:\.\d+)?|\.\d+)/.exec(sql.slice(i));
    if (number) {
      out.push({ t: 'num', v: number[0] });
      i += number[0].length;
      continue;
    }
    const word = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?/.exec(sql.slice(i));
    if (word) {
      out.push({ t: 'id', v: word[0] });
      i += word[0].length;
      continue;
    }
    const op = /^(?:<>|<=|>=|=|<|>|\+|-|\(|\)|,)/.exec(sql.slice(i));
    if (!op) throw new Error(`an unexpected character ${ch}`);
    out.push({ t: 'op', v: op[0] });
    i += op[0].length;
  }
  return out;
}

export type Expr =
  | { k: 'col'; alias: string | null; name: string }
  | { k: 'str'; v: string }
  | { k: 'num'; v: string }
  | { k: 'null' }
  | { k: 'ph'; v: string }
  | { k: 'bin'; op: '+' | '-'; l: Expr; r: Expr };
export type Cond =
  | { k: 'and' | 'or'; l: Cond; r: Cond }
  | { k: 'not'; c: Cond }
  | { k: 'cmp'; op: string; l: Expr; r: Expr }
  | { k: 'isnull'; e: Expr; not: boolean }
  | { k: 'in'; e: Expr; list: Expr[]; not: boolean };

/** How one statement is checked. */
export type OldFieldPlan =
  | {
      kind: 'update';
      table: string;
      /** The alias the desktop gives the table it updates, besides its name. */
      alias: string | null;
      sets: Array<{ column: string; value: Expr }>;
      /** The other table of an UPDATE ... FROM, with its alias. */
      from: { table: string; alias: string } | null;
      where: Cond | null;
    }
  | { kind: 'insert'; table: string; values: Record<string, Expr> }
  | { kind: 'invalid'; table: string; reason: string };

class Parser {
  private at = 0;
  constructor(private readonly tokens: Token[]) {}
  private peek(offset = 0): Token | undefined {
    return this.tokens[this.at + offset];
  }
  private word(value?: string): boolean {
    const t = this.peek();
    return t?.t === 'id' && (value === undefined || t.v.toUpperCase() === value);
  }
  private take(): Token {
    const t = this.tokens[this.at++];
    if (!t) throw new Error('the statement ends early');
    return t;
  }
  private expect(type: Token['t'], value?: string): Token {
    const t = this.take();
    if (t.t !== type || (value !== undefined && t.v.toUpperCase() !== value))
      throw new Error(`expected ${value ?? type}, found ${t.v}`);
    return t;
  }
  done(): boolean {
    return this.at >= this.tokens.length;
  }
  identifier(): string {
    return this.expect('id').v;
  }
  term(): Expr {
    const t = this.take();
    if (t.t === 'str') return { k: 'str', v: t.v };
    if (t.t === 'num') return { k: 'num', v: t.v };
    if (t.t === 'ph') return { k: 'ph', v: t.v };
    if (t.t === 'op' && t.v === '(') {
      const inner = this.expr();
      this.expect('op', ')');
      return inner;
    }
    if (t.t === 'id') {
      if (t.v.toUpperCase() === 'NULL') return { k: 'null' };
      const [a, b] = t.v.split('.');
      return b ? { k: 'col', alias: a!, name: b } : { k: 'col', alias: null, name: a! };
    }
    throw new Error(`unexpected ${t.v}`);
  }
  expr(): Expr {
    let left = this.term();
    while (this.peek()?.t === 'op' && ['+', '-'].includes(this.peek()!.v)) {
      const op = this.take().v as '+' | '-';
      left = { k: 'bin', op, l: left, r: this.term() };
    }
    return left;
  }
  private predicate(): Cond {
    const left = this.expr();
    if (this.word('IS')) {
      this.take();
      const not = this.word('NOT') ? (this.take(), true) : false;
      this.expect('id', 'NULL');
      return { k: 'isnull', e: left, not };
    }
    const not = this.word('NOT') ? (this.take(), true) : false;
    if (this.word('IN')) {
      this.take();
      this.expect('op', '(');
      const list = [this.expr()];
      while (this.peek()?.v === ',') {
        this.take();
        list.push(this.expr());
      }
      this.expect('op', ')');
      return { k: 'in', e: left, list, not };
    }
    const op = this.expect('op').v;
    if (!['=', '<>', '<=', '>=', '<', '>'].includes(op)) throw new Error(`unexpected ${op}`);
    return { k: 'cmp', op, l: left, r: this.expr() };
  }
  private primary(): Cond {
    if (this.word('NOT')) {
      this.take();
      return { k: 'not', c: this.primary() };
    }
    if (this.peek()?.t === 'op' && this.peek()!.v === '(') {
      // A bracketed condition (the statements bracket conditions, never values).
      this.take();
      const inner = this.condition();
      this.expect('op', ')');
      return inner;
    }
    return this.predicate();
  }
  private conjunction(): Cond {
    let left = this.primary();
    while (this.word('AND')) {
      this.take();
      left = { k: 'and', l: left, r: this.primary() };
    }
    return left;
  }
  condition(): Cond {
    let left = this.conjunction();
    while (this.word('OR')) {
      this.take();
      left = { k: 'or', l: left, r: this.conjunction() };
    }
    return left;
  }
  /** `UPDATE t SET c = v, ... [FROM a [AS x], ...] [WHERE ...]` */
  update(): OldFieldPlan {
    this.expect('id', 'UPDATE');
    const target = this.identifier();
    this.expect('id', 'SET');
    const sets: Array<{ column: string; value: Expr }> = [];
    do {
      if (sets.length) this.take();
      const column = this.identifier().split('.').at(-1)!;
      this.expect('op', '=');
      sets.push({ column, value: this.expr() });
    } while (this.peek()?.v === ',');
    const sources: Array<{ table: string; alias: string | null }> = [];
    if (this.word('FROM')) {
      this.take();
      do {
        if (sources.length) this.take();
        const table = this.identifier();
        let alias: string | null = null;
        if (this.word('AS')) {
          this.take();
          alias = this.identifier();
        }
        sources.push({ table, alias });
      } while (this.peek()?.v === ',');
    }
    const where = this.word('WHERE') ? (this.take(), this.condition()) : null;
    if (!this.done()) throw new Error(`unexpected ${this.peek()!.v}`);
    // `UPDATE A ... FROM T AS A`: the table updated is T; `UPDATE T ... FROM T, U AS B` names T twice.
    const self = sources.find((s) => s.alias === target) ?? sources.find((s) => s.table === target);
    const table = self?.table ?? target;
    const others = sources.filter((s) => s !== self);
    if (others.length > 1) throw new Error('more than one other table');
    const other = others[0];
    return {
      kind: 'update',
      table,
      alias: self?.alias ?? null,
      sets,
      from: other ? { table: other.table, alias: other.alias ?? other.table } : null,
      where,
    };
  }
  /** `INSERT INTO t (c, ...) VALUES (v, ...)` */
  insert(): OldFieldPlan {
    this.expect('id', 'INSERT');
    this.expect('id', 'INTO');
    const table = this.identifier();
    this.expect('op', '(');
    const columns = [this.identifier()];
    while (this.peek()?.v === ',') {
      this.take();
      columns.push(this.identifier());
    }
    this.expect('op', ')');
    this.expect('id', 'VALUES');
    this.expect('op', '(');
    const values = [this.expr()];
    while (this.peek()?.v === ',') {
      this.take();
      values.push(this.expr());
    }
    this.expect('op', ')');
    if (columns.length !== values.length) throw new Error('the columns and values do not pair');
    return {
      kind: 'insert',
      table,
      values: Object.fromEntries(columns.map((c, i) => [c, values[i]!])),
    };
  }
}

/** The plan of one statement; a statement SQL Server would refuse is `invalid`, with the reason. */
export function planOf(statement: OldFieldStatement): OldFieldPlan {
  const table = /^(?:UPDATE|INSERT INTO)\s+(\w+)/i.exec(statement.sql)?.[1] ?? '';
  try {
    const parser = new Parser(tokenize(statement.sql));
    return /^INSERT/i.test(statement.sql) ? parser.insert() : parser.update();
  } catch (error) {
    return { kind: 'invalid', table, reason: (error as Error).message };
  }
}

// ---- The SQL ---------------------------------------------------------------------------------------------------------

/** The key of the starting rows the desktop adds: one row per company and code. */
const SEED_KEYS: Readonly<Record<string, readonly string[]>> = {
  AC_MAST: ['CO_CODE', 'AC_CODE'],
  ITEM_MAST: ['CO_CODE', 'IT_CODE'],
  PRODUCT_MAST: ['CO_CODE', 'PR_CODE'],
  TAX_MAST: ['CO_CODE', 'TAX_CODE'],
};

type Types = ReadonlyMap<string, string>;
const TEXT_TYPES = new Set(['character varying', 'text', 'character']);
const NUMBER_TYPES = new Set([
  'numeric',
  'double precision',
  'real',
  'integer',
  'bigint',
  'smallint',
]);
/** A text SQL Server reads as a number. */
const NUMBER_TEXT = '^-?[0-9]+([.][0-9]+)?$';
const CAST: Readonly<Record<string, string>> = {
  'character varying': 'varchar',
  character: 'varchar',
  text: 'text',
  numeric: 'numeric',
  'double precision': 'double precision',
  real: 'real',
  integer: 'integer',
  bigint: 'bigint',
  smallint: 'smallint',
  date: 'date',
  'timestamp without time zone': 'timestamp',
  'timestamp with time zone': 'timestamptz',
  boolean: 'boolean',
};

/** Binds the values the desktop splices in, numbered on first use. */
class Binds {
  readonly values: unknown[] = [];
  private readonly at = new Map<string, number>();
  constructor(private readonly scope: Record<string, unknown>) {}
  ref(name: string, cast: string): string {
    let n = this.at.get(name);
    if (!n) {
      this.values.push(this.scope[name] ?? null);
      n = this.values.length;
      this.at.set(name, n);
    }
    return `$${n}::${cast}`;
  }
  /** A literal of the statement: bound like every other value, never written into the text. */
  lit(value: string, cast: string): string {
    const key = `${cast}\u0000${value}`;
    let n = this.litAt.get(key);
    if (!n) {
      this.values.push(value);
      n = this.values.length;
      this.litAt.set(key, n);
    }
    return `$${n}::${cast}`;
  }
  private readonly litAt = new Map<string, number>();
}

interface Context {
  binds: Binds;
  /** alias (or table name) -> SQL alias and the table's column types */
  tables: Map<string, { sql: string; types: Types }>;
  target: { sql: string; types: Types };
  /** Columns the statement names that the web table does not have. */
  absent: Set<string>;
}

function column(ctx: Context, e: Extract<Expr, { k: 'col' }>): { sql: string; type: string } {
  const owner = e.alias ? ctx.tables.get(e.alias) : ctx.target;
  if (!owner) throw new Error(`no table ${e.alias}`);
  const type = owner.types.get(e.name);
  if (!type) {
    ctx.absent.add(e.name);
    return { sql: 'NULL', type: 'text' };
  }
  return { sql: `${owner.sql}.${quoteIdent(e.name)}`, type };
}

function value(ctx: Context, e: Expr): { sql: string; type: string | null } {
  switch (e.k) {
    case 'col':
      return column(ctx, e);
    case 'str':
      return { sql: ctx.binds.lit(e.v, 'varchar'), type: 'character varying' };
    case 'num':
      return {
        sql: ctx.binds.lit(e.v.startsWith('.') ? `0${e.v}` : e.v, 'numeric'),
        type: 'numeric',
      };
    case 'null':
      return { sql: 'NULL', type: null };
    case 'ph':
      return e.v === 'OPENING'
        ? { sql: ctx.binds.ref('OPENING', 'date'), type: 'date' }
        : { sql: ctx.binds.ref(e.v, 'text'), type: 'character varying' };
    case 'bin': {
      const l = value(ctx, e.l);
      const r = value(ctx, e.r);
      // T-SQL `+` joins text and adds numbers.
      const text = TEXT_TYPES.has(l.type ?? '') || TEXT_TYPES.has(r.type ?? '');
      if (text) return { sql: `(${l.sql}::text||${r.sql}::text)`, type: 'text' };
      return { sql: `(${l.sql}${e.op}${r.sql})`, type: 'numeric' };
    }
  }
}

function condition(ctx: Context, c: Cond): string {
  switch (c.k) {
    case 'and':
    case 'or':
      return `(${condition(ctx, c.l)} ${c.k.toUpperCase()} ${condition(ctx, c.r)})`;
    case 'not':
      return `(NOT ${condition(ctx, c.c)})`;
    case 'isnull':
      return `(${value(ctx, c.e).sql} IS ${c.not ? 'NOT ' : ''}NULL)`;
    case 'in': {
      const e = value(ctx, c.e);
      const text = TEXT_TYPES.has(e.type ?? '');
      const list = c.list.map((x) => value(ctx, x).sql);
      return `(${text ? `rtrim(${e.sql})` : e.sql} ${c.not ? 'NOT ' : ''}IN (${list.join(',')}))`;
    }
    case 'cmp': {
      const l = value(ctx, c.l);
      const r = value(ctx, c.r);
      const lText = TEXT_TYPES.has(l.type ?? '');
      const rText = TEXT_TYPES.has(r.type ?? '');
      if (lText && rText) return `(rtrim(${l.sql}::text) ${c.op} rtrim(${r.sql}::text))`;
      // SQL Server compares a text with a number as numbers; a text that is not a number matches nothing here.
      const asNumber = (side: { sql: string }) =>
        `(CASE WHEN btrim(${side.sql}::text) ~ ${ctx.binds.lit(NUMBER_TEXT, 'text')} THEN btrim(${side.sql}::text)::numeric END)`;
      const numeric = (type: string | null) => NUMBER_TYPES.has(type ?? '');
      if (lText && numeric(r.type)) return `(${asNumber(l)} ${c.op} ${r.sql}::numeric)`;
      if (rText && numeric(l.type)) return `(${l.sql}::numeric ${c.op} ${asNumber(r)})`;
      return `(${l.sql} ${c.op} ${r.sql})`;
    }
  }
}

/** The row already holds the value the desktop would set. */
function holds(ctx: Context, column: string, v: Expr): string {
  const type = ctx.target.types.get(column);
  if (!type) {
    ctx.absent.add(column);
    return 'true';
  }
  const target = `${ctx.target.sql}.${quoteIdent(column)}`;
  const set = value(ctx, v).sql;
  if (TEXT_TYPES.has(type))
    return `rtrim(${target}::text) IS NOT DISTINCT FROM rtrim((${set})::text)`;
  return `${target} IS NOT DISTINCT FROM (${set})::${CAST[type] ?? 'text'}`;
}

/** The counting SQL of one plan over the session's tenant and company, or why it has nothing to count. */
export async function scanSqlTx(
  tx: Tx,
  plan: OldFieldPlan,
  scope: {
    tenantId: string;
    coCode: string;
    lcCode?: string | null;
    coYear?: string | null;
    opening?: string | null;
  },
): Promise<{ sql: string; params: unknown[] } | { absent: string[] } | { otherCompany: string }> {
  if (plan.kind === 'invalid') throw new Error('an invalid statement has no scan');
  const types = await tableColumnTypesTx(tx, plan.table);
  if (!types.size) return { absent: [plan.table] };
  const binds = new Binds({
    TENANT: scope.tenantId,
    CO: scope.coCode,
    LC: scope.lcCode ?? '',
    YEAR: scope.coYear ?? '',
    OPENING: scope.opening ?? null,
  });
  const tenant = binds.ref('TENANT', 'text');
  const ofCompany = types.has('CO_CODE') ? ` AND t."CO_CODE"=${binds.ref('CO', 'text')}` : '';
  const ctx: Context = {
    binds,
    tables: new Map(),
    target: { sql: 't', types },
    absent: new Set(),
  };
  if (plan.kind === 'insert') {
    const keys = SEED_KEYS[plan.table];
    if (!keys) return { absent: [plan.table] };
    const companyValue = plan.values.CO_CODE;
    // A starting row of a fixed company is the desktop's for that company alone.
    if (companyValue?.k === 'str' && companyValue.v !== scope.coCode)
      return { otherCompany: companyValue.v };
    const match = keys
      .map((key) => {
        const v = plan.values[key];
        return `rtrim(t.${quoteIdent(key)}::text)=rtrim((${v ? value(ctx, v).sql : 'NULL'})::text)`;
      })
      .join(' AND ');
    if (ctx.absent.size) return { absent: [...ctx.absent] };
    return {
      sql: `SELECT CASE WHEN EXISTS (SELECT 1 FROM ${quoteIdent(plan.table)} t WHERE t.tenant_id=${tenant}${ofCompany} AND ${match}) THEN 0 ELSE 1 END AS n`,
      params: binds.values,
    };
  }
  // A change is counted in the session's company; in a table of vouchers (it has a year) only those of the session's
  // location and year, as the repair that fills them is. A master, or a starting row (above), belongs to the company.
  const voucher = types.has('CO_YEAR');
  const company =
    ofCompany +
    (voucher && scope.lcCode && types.has('LC_CODE')
      ? ` AND t."LC_CODE"=${binds.ref('LC', 'text')}`
      : '') +
    (voucher && scope.coYear ? ` AND t."CO_YEAR"=${binds.ref('YEAR', 'text')}` : '');
  ctx.tables.set(plan.table, ctx.target);
  if (plan.alias) ctx.tables.set(plan.alias, ctx.target);
  if (plan.from) {
    const otherTypes = await tableColumnTypesTx(tx, plan.from.table);
    if (!otherTypes.size) return { absent: [plan.from.table] };
    ctx.tables.set(plan.from.alias, { sql: 'x', types: otherTypes });
  }
  const where = plan.where ? condition(ctx, plan.where) : 'true';
  const kept = plan.sets.map((s) => holds(ctx, s.column, s.value)).join(' AND ');
  if (ctx.absent.size) return { absent: [...ctx.absent] };
  const changes = `${where} AND NOT (${kept})`;
  const filter = plan.from
    ? `EXISTS (SELECT 1 FROM ${quoteIdent(plan.from.table)} x WHERE x.tenant_id=t.tenant_id AND ${changes})`
    : changes;
  return {
    sql: `SELECT count(*) FILTER (WHERE ${filter})::int AS n FROM ${quoteIdent(plan.table)} t WHERE t.tenant_id=${tenant}${company}`,
    params: binds.values,
  };
}

/**
 * Runs one plain UPDATE of the desktop's (no FROM) on the rows of the tenant and company whose row_id is above `sinceRowId`,
 * the rows a provisioning pass has just created (`oldFieldProvision.ts`, WP-D6 G48). It is compiled like the scan: the
 * identifiers must be columns of the web table and every value of the statement is bound. A statement that names a
 * column the web lacks, splices the location, year or opening date, or reads a second table is refused.
 */
export async function applySqlTx(
  tx: Tx,
  plan: OldFieldPlan,
  scope: { tenantId: string; coCode: string; sinceRowId: number },
): Promise<number> {
  if (plan.kind !== 'update' || plan.from) throw new Error('only a plain UPDATE is applied');
  const types = await tableColumnTypesTx(tx, plan.table);
  if (!types.has('CO_CODE') || !types.has('row_id'))
    throw new Error(`${plan.table} is not a company table of the web`);
  const binds = new Binds({
    TENANT: scope.tenantId,
    CO: scope.coCode,
    SINCE: String(scope.sinceRowId),
  });
  const ctx: Context = {
    binds,
    tables: new Map(),
    target: { sql: 't', types },
    absent: new Set(),
  };
  ctx.tables.set(plan.table, ctx.target);
  if (plan.alias) ctx.tables.set(plan.alias, ctx.target);
  const tenant = binds.ref('TENANT', 'text');
  const company = binds.ref('CO', 'text');
  const since = binds.ref('SINCE', 'bigint');
  const where = plan.where ? condition(ctx, plan.where) : 'true';
  const sets = plan.sets.map((s) => {
    const type = types.get(s.column);
    if (!type) {
      ctx.absent.add(s.column);
      return '';
    }
    return `${quoteIdent(s.column)}=(${value(ctx, s.value).sql})::${CAST[type] ?? 'text'}`;
  });
  if (ctx.absent.size) throw new Error(`${plan.table} has no ${[...ctx.absent].join(', ')}`);
  // Only the company is spliced into the statements provisioning runs; a location, year or opening date is not known here.
  const spliced = [...JSON.stringify(plan).matchAll(/"k":"ph","v":"(\w+)"/g)].map((m) => m[1]);
  if (spliced.some((name) => name !== 'CO'))
    throw new Error('a statement that splices the location, year or opening date is not applied');
  return executeCompiled(
    tx,
    `UPDATE ${quoteIdent(plan.table)} AS t SET ${sets.join(',')}
      WHERE t.tenant_id=${tenant} AND t."CO_CODE"=${company} AND t.row_id>${since} AND ${where}`,
    binds.values,
  );
}

// ---- The scan --------------------------------------------------------------------------------------------------------

/**
 * `changes`: rows of the data would change. `clean`: none would. `absent`: the web has no such table or column, so there
 * is nothing to change. `invalid`: SQL Server refuses the statement, so it changes nothing on the desktop either.
 * `other-company`: a starting row the desktop adds to one fixed company, not this one. `unread`: the web could not
 * read the statement against its data (never expected: `oldFieldScan.db.test.ts` runs every one), reported as not
 * checked rather than clean.
 */
export type OldFieldStatus =
  'changes' | 'clean' | 'absent' | 'invalid' | 'other-company' | 'unread';

export interface OldFieldResult {
  line: number;
  cls: OldFieldClass;
  table: string;
  status: OldFieldStatus;
  /** Rows it would change (an INSERT: 1 when the row is missing). */
  rows: number;
  /** The names the web lacks, the refused text, or the company of a fixed starting row. */
  detail?: string;
}

/** Every one of the 427 statements against the session's company, read-only, one savepoint each. */
export async function scanOldFieldTx(
  tx: Tx,
  scope: { tenantId: string; coCode: string; lcCode?: string | null; coYear?: string | null },
): Promise<OldFieldResult[]> {
  const opening = await queryBound<{ d: string | null }>(
    tx,
    `SELECT min(left(btrim("OP_DATE"::text),10)) FILTER (WHERE left(btrim("OP_DATE"::text),10) ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') AS d
       FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
    [scope.tenantId, scope.coCode, scope.coYear ?? ''],
  );
  const out: OldFieldResult[] = [];
  for (const statement of OLD_FIELD_DATA) {
    const plan = planOf(statement);
    const base = { line: statement.line, cls: statement.cls, table: plan.table };
    if (plan.kind === 'invalid') {
      out.push({ ...base, status: 'invalid', rows: 0, detail: plan.reason });
      continue;
    }
    const scan = await scanSqlTx(tx, plan, { ...scope, opening: opening[0]?.d ?? null });
    if ('absent' in scan) {
      out.push({ ...base, status: 'absent', rows: 0, detail: scan.absent.join(', ') });
      continue;
    }
    if ('otherCompany' in scan) {
      out.push({ ...base, status: 'other-company', rows: 0, detail: scan.otherCompany });
      continue;
    }
    // A statement the web cannot read must not end the read of the others: each runs under its own savepoint.
    await executeBound(tx, 'SAVEPOINT old_field_scan');
    try {
      const rows = await queryCompiled<{ n: number }>(tx, scan.sql, scan.params);
      await executeBound(tx, 'RELEASE SAVEPOINT old_field_scan');
      const n = Number(rows[0]?.n ?? 0);
      out.push({ ...base, status: n > 0 ? 'changes' : 'clean', rows: n });
    } catch (error) {
      await executeBound(tx, 'ROLLBACK TO SAVEPOINT old_field_scan');
      out.push({
        ...base,
        status: 'unread',
        rows: 0,
        detail: (error as Error).message.slice(0, 200),
      });
    }
  }
  return out;
}
