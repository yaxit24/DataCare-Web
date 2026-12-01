#!/usr/bin/env python3
"""
Classify every statement of the desktop's Old Field handler (MS_UPDATE.cs btnFildUpdate2_Click, lines 9412-32332).

D-REF-3 (owner, 2 Nov 2026): each statement is classified before anything is built:
  schema   a table or column change; the web's migrations own the schema (N/A)
  c        desktop catalogue, menu, rights, print or seed rows; the loader or the web's own seeds decide (N/A)
  b-book   UPDATE of a book's metadata of older versions (a replay against the web's own books is the WP-24 test)
  b-null   UPDATE T SET C = <value> WHERE C IS NULL: the back-fill after the desktop added column C to an old database
  b-fix    any other UPDATE or DELETE of business rows that corrects data an older version wrote
  a-done   a repair the web already has (Field Update or Account); the operation is named in `done`
  a        a repair the web needs and does not have yet (none found)
  read     a SELECT that only drives the statements around it

Each row also says whether the table and the column exist in the web schema (`inWebSchema`): a statement that names a
column the web does not have has nothing to repair there.

Usage (repository root):  python3 orchestration/work/WP-D3/classify-old-field.py [--write]
Writes orchestration/work/WP-D3/old-field-statements.jsonl and prints the summary the report quotes.
"""
import json, re, sys, collections, pathlib

ROOT = pathlib.Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'unified/src/csharp/DataCareNext/MS_UPDATE.cs'
OUT = ROOT / 'orchestration/work/WP-D3/old-field-statements.jsonl'
SCHEMA = ROOT / 'web/packages/db/prisma/schema.prisma'

# Repairs the web already has, by desktop line (Field Update A1 :7214 and A2 :8608 repeat here; Account lists CLR_DATE).
DONE = {
    26201: 'data-refresh-field-update',
    27677: 'data-refresh-field-update',
    21551: 'data-refresh-account',
}
START, END = 9412, 32332

LIT = re.compile(r'"((?:[^"\\]|\\.)*)"')
CATALOGUE = {'COL_MAST', 'MENU_DATA', 'USER_MAST', 'PRINT_MAST', 'USER_SET', 'WEIGHT_MAST', 'FORM_DATA', 'MENU_MAST'}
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
        return verb, table, 'schema', 'A table or column change; the web migrations own the schema.'
    if table in CATALOGUE:
        return verb, table, 'c', 'Seeds or repairs a desktop catalogue, menu, rights or print table; the web keeps these in code or seeds them per tenant.'
    if table in BOOK_TABLES:
        if verb == 'UPDATE':
            return verb, table, 'b-book', 'Repoints book metadata of older versions; replayed against the web books it must change no row.'
        return verb, table, 'c', 'Seeds desktop book rows; the web provisions books from its own templates.'
    if verb in ('UPDATE', 'DELETE FROM', 'DELETE'):
        m2 = NULL_BACKFILL.match(s)
        if m2 and m2.group(3).upper() == m2.group(2).split('.')[-1].upper():
            return verb, table, 'b-null', 'Back-fills an empty value after the desktop added the column to an old database.'
        return verb, table, 'b-fix', 'Corrects business rows that an older version wrote.'
    if verb == 'INSERT INTO':
        return verb, table, 'c', 'Seeds rows of a desktop table (loader concern).'
    return verb, table, 'c', 'Not a data write the web needs.'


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
            cls = row['class'] = 'a-done'
            row['done'] = DONE[number]
            row['reason'] = 'The web already repairs this in ' + DONE[number] + '.'
        rows.append(row)
        counts[cls] += 1
    summary = {'statements': len(rows), 'range': [START, END], 'classes': dict(counts)}
    by_table = collections.Counter((r['class'], r['verb'], r['table']) for r in rows if r['class'] in ('b-null', 'b-fix', 'a-done', 'a'))
    if '--write' in sys.argv:
        OUT.write_text('\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n', encoding='utf-8')
    absent = collections.Counter(r['class'] for r in rows if r.get('inWebSchema') is False)
    summary['notInWebSchema'] = dict(absent)
    print(json.dumps(summary))
    for (cls, verb, table), n in sorted(by_table.items(), key=lambda x: (-x[1], x[0])):
        print(f'{n:4d} {cls:7s} {verb:11s} {table}')


if __name__ == '__main__':
    main()
