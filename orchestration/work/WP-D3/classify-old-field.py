#!/usr/bin/env python3
"""
Classify every statement of the desktop's Old Field handler (MS_UPDATE.cs btnFildUpdate2_Click, lines 9412-32332).

D-REF-3 (owner, 2 Nov 2026): each statement is sorted before anything is built. The sorting is SYNTACTIC (the verb and
the table), and it claims nothing it has not proved: a statement that corrects business data is `unverified` until a
scan of the web's data or a writer invariant shows its predicate cannot occur (plan G109).

  structure     a table or column change; the web's migrations own the structure (not a data repair)
  read          a SELECT that only drives the statements around it (not a data repair)
  seed          INSERT or change of a desktop catalogue row: menu, rights, print layout, column, book (not a data repair;
                the web has its own seeds, not compared with this list)
  seed-master   INSERT of a starting account, item, product or tax the desktop adds to an old database (the web seeds its
                own; not compared)
  b-book        UPDATE of a book's metadata of older versions (UNVERIFIED)
  b-null        UPDATE T SET C = <value> WHERE C IS NULL: the back-fill after the desktop added column C (UNVERIFIED)
  b-fix         any other UPDATE or DELETE of business rows that corrects data an older version wrote (UNVERIFIED)
  a-done        the same statement as one Field Update repairs, which the web applies and can undo (`done` names it;
                `same_as` the Field Update desktop line)
  a-admin       a repair the web has only in the administrator's Data Repair console, not on this screen

Each b-* row also says whether the table and the column exist in the web schema (`inWebSchema`): a statement that names a
column the web does not have has nothing to repair there.

Usage (repository root):  python3 orchestration/work/WP-D3/classify-old-field.py [--write]
Writes orchestration/work/WP-D3/old-field-statements.jsonl and prints the summary the report quotes.
"""
import json, re, sys, collections, pathlib

VERDICT_FIELDS = ('verdict', 'basis', 'evidence', 'by', 'gate')

ROOT = pathlib.Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'unified/src/csharp/DataCareNext/MS_UPDATE.cs'
OUT = ROOT / 'orchestration/work/WP-D3/old-field-statements.jsonl'
SCHEMA = ROOT / 'web/packages/db/prisma/schema.prisma'

# Statements the web repairs, by desktop line: (class, operation, the desktop line of the same statement elsewhere).
# Field Update A1 (:7214) and A2 (:8608) repeat here as :26201 and :27677; the web's Field Update applies and undoes them.
# :21551 is the CLR_DATE default of btnAc (:2334-2350): the web has it only as `ledger-normalise` in the administrator's
# Data Repair console, and the Data Refresh Account check lists it without applying it.
DONE = {
    26201: ('a-done', 'data-refresh-field-update', 7214),
    27677: ('a-done', 'data-refresh-field-update', 8608),
    21551: ('a-admin', 'ledger-normalise', None),
}
START, END = 9412, 32332

LIT = re.compile(r'"((?:[^"\\]|\\.)*)"')
CATALOGUE = {'COL_MAST', 'MENU_DATA', 'USER_MAST', 'PRINT_MAST', 'USER_SET', 'WEIGHT_MAST', 'FORM_DATA', 'MENU_MAST'}
MASTER_SEED = {'ITEM_MAST', 'AC_MAST', 'PRODUCT_MAST', 'TAX_MAST'}
BOOK_TABLES = {'BOOK_DATA', 'BOOK_DETL', 'BOOK_IDTL'}


def statements():
    lines = SOURCE.read_text(encoding='latin1').split('\n')
    for number in range(START, END + 1):
        text = lines[number - 1]
        if 'ExeQuteDc(' not in text and 'ExeQuteDcSave(' not in text and 'OpenRecordSetDc(' not in text and 'RsQry = "' not in text:
            continue
        pieces = LIT.findall(text)
        if not pieces:
            continue
        sql = re.sub(r'\s+', ' ', ''.join(pieces)).strip()
        yield number, sql, ('OpenRecordSetDc(' in text or ('RsQry = "' in text and 'ExeQuteDc' not in text and sql.upper().startswith('SELECT')))


def web_schema():
    """table -> set of column names, from the Prisma models (fields keep the desktop's column names)."""
    tables, current = {}, None
    for line in SCHEMA.read_text(encoding='utf-8').split('\n'):
        m = re.match(r'model (\w+) \{', line)
        if m:
            current = m.group(1)
            tables[current] = set()
            continue
        if line.startswith('}'):
            current = None
            continue
        if current:
            f = re.match(r'\s+(\w+)\s+\S', line)
            if f and not line.strip().startswith('@@') and not line.strip().startswith('//'):
                tables[current].add(f.group(1))
    return tables


NULL_BACKFILL = re.compile(r"^UPDATE (\w+)\s+SET (\w+(?:\.\w+)?)\s*=\s*(?:'[^']*'|null|-?\d+(?:\.\d+)?)\s+WHERE (\w+)\s+IS\s+NULL(?:\s+OR\s+\w+\s*=\s*'')?\s*$", re.I)


def classify(sql, is_read):
    s = sql.strip()
    up = s.upper()
    m = re.match(r'(ALTER TABLE|CREATE TABLE|CREATE INDEX|CREATE UNIQUE|DROP TABLE|DROP INDEX|DROP|EXEC|INSERT INTO|UPDATE|DELETE FROM|DELETE|SELECT|IF|TRUNCATE TABLE)\s*(\w+)?', up)
    verb = m.group(1) if m else up.split(' ')[0]
    table = m.group(2) if m and m.group(2) else ''
    if verb in ('SELECT',) or is_read and verb == 'SELECT':
        return verb, table, 'read', 'A query that reads rows and drives the statements around it.'
    if verb in ('ALTER TABLE', 'CREATE TABLE', 'CREATE INDEX', 'CREATE UNIQUE', 'DROP TABLE', 'DROP INDEX', 'DROP', 'EXEC', 'TRUNCATE TABLE'):
        return verb, table, 'structure', 'A table or column change; the web migrations own the structure.'
    if table in CATALOGUE:
        return verb, table, 'seed', 'Adds or changes a desktop catalogue row (menu, rights, print layout, column); the web has its own seeds, not compared with this one.'
    if table in BOOK_TABLES:
        if verb == 'UPDATE':
            return verb, table, 'b-book', 'Repoints book metadata of older versions. Not checked against the web books.'
        return verb, table, 'seed', 'Adds desktop book rows; the web provisions books from its own templates, not compared with this list.'
    if verb == 'INSERT INTO' and table in MASTER_SEED:
        return verb, table, 'seed-master', 'Adds a starting account, item, product or tax to an old database; the web seeds its own, not compared with this list.'
    if verb in ('UPDATE', 'DELETE FROM', 'DELETE'):
        m2 = NULL_BACKFILL.match(s)
        if m2 and m2.group(3).upper() == m2.group(2).split('.')[-1].upper():
            return verb, table, 'b-null', 'Back-fills an empty value after the desktop added the column. Not checked against the web data.'
        return verb, table, 'b-fix', 'Corrects business rows that an older version wrote. Not checked against the web data.'
    # Any other INSERT is not a catalogue or a known master seed: it is data, so it stays unverified.
    return verb, table, 'b-fix', 'Writes business rows. Not checked against the web data.'


def main():
    rows, counts = [], collections.Counter()
    schema = web_schema()
    for number, sql, is_read in statements():
        verb, table, cls, reason = classify(sql, is_read)
        row = {'line': number, 'verb': verb, 'table': table, 'class': cls, 'reason': reason, 'sql': sql[:300]}
        if cls in ('b-null', 'b-fix', 'b-book'):
            m2 = NULL_BACKFILL.match(sql.strip())
            column = m2.group(3).upper() if m2 else None
            row['column'] = column
            row['inWebSchema'] = (table in schema) and (column in schema[table] if column else True)
        if number in DONE:
            cls, operation, same_as = DONE[number]
            row['class'] = cls
            row['done'] = operation
            if same_as:
                row['same_as'] = same_as
                row['reason'] = 'The same statement as Field Update (MS_UPDATE.cs:%d), which the web applies and can undo.' % same_as
            else:
                row['reason'] = 'The web has this only in the administrator\'s Data Repair console (%s), not on the Data Refresh screen.' % operation
        rows.append(row)
        counts[cls] += 1
    summary = {'statements': len(rows), 'range': [START, END], 'classes': dict(counts)}
    by_table = collections.Counter((r['class'], r['verb'], r['table']) for r in rows if r['class'] in ('b-null', 'b-fix', 'seed-master', 'a-done', 'a-admin'))
    # WP-D6 (G48): the per-statement verdict of each data statement is written by hand, with its evidence; a
    # regeneration keeps it (`dataRefreshOldField.test.ts` fails on a data statement without one).
    if OUT.exists():
        kept = {}
        for line in OUT.read_text(encoding='utf-8').splitlines():
            old = json.loads(line)
            kept[old['line']] = {k: old[k] for k in VERDICT_FIELDS if k in old}
        for row in rows:
            row.update(kept.get(row['line'], {}))
    if '--write' in sys.argv:
        OUT.write_text('\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n', encoding='utf-8')
    absent = collections.Counter(r['class'] for r in rows if r.get('inWebSchema') is False)
    summary['notInWebSchema'] = dict(absent)
    print(json.dumps(summary))
    for (cls, verb, table), n in sorted(by_table.items(), key=lambda x: (-x[1], x[0])):
        print(f'{n:4d} {cls:7s} {verb:11s} {table}')


if __name__ == '__main__':
    main()
