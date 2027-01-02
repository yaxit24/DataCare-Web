"""Bring the desktop mock databases up to the schema NextDm (Jul 2025) expects, the way its MS_UPDATE does:
take every literal `ALTER TABLE <T> ADD <col def>[, <col def>...]` in MS_UPDATE.cs and add each column that is missing
(only when table T exists). PRIMARY KEY / CONSTRAINT clauses are skipped. ExeQuteDc -> Next23, ExeQuteMc -> NextMain.
Usage: python desk_schema_update.py [--apply]     (default: dry run)
"""
import re
import subprocess
import sys

SRC = r"C:\Users\DELL\datacare-web\unified\src\csharp_nextdm\DataCareNext\MS_UPDATE.cs"
DBS = {'Dc': 'Next23', 'Mc': 'NextMain'}
APPLY = '--apply' in sys.argv


def ps(db, sql, reader=False):
    body = ("$r=$c.ExecuteReader();while($r.Read()){ $r[0].ToString() + '|' + $r[1].ToString() }" if reader
            else "try{[void]$c.ExecuteNonQuery();'ok'}catch{'ERR '+$_.Exception.Message}")
    cmd = ("$cn=New-Object System.Data.SqlClient.SqlConnection 'Server=.\\SQLEXPRESS;Integrated Security=True;Database=%s';"
           "$cn.Open();$c=$cn.CreateCommand();$c.CommandText=@'\n%s\n'@;%s;$cn.Close()") % (db, sql, body)
    return subprocess.run(['powershell', '-NoProfile', '-Command', cmd], capture_output=True, text=True).stdout


text = open(SRC, encoding='utf-8', errors='replace').read()

# 1) literal CREATE TABLE statements (UPI_DATA etc.): create each missing table first, as MS_UPDATE does
cpat = re.compile(r'ExeQute(Dc|Mc)\("(CREATE TABLE\s+(\w+)\s*\([^"]*)"\)', re.I)
creates = {}
for kind, stmt, table in cpat.findall(text):
    creates.setdefault((DBS[kind], table.upper()), stmt)
have = {}
for db in set(DBS.values()):
    have[db] = {l.strip().upper() for l in ps(db, "SELECT name, 1 FROM sys.tables", True).splitlines() if l.strip()}
    have[db] = {l.split('|')[0] for l in have[db]}
missing_t = sorted((db, t) for (db, t) in creates if t not in have[db])
print(f"CREATE TABLE statements in MS_UPDATE: {len(creates)}; missing tables: {len(missing_t)}")
for db, t in missing_t:
    line = f"  create {db}.{t}"
    if APPLY:
        line += ": " + ps(db, creates[(db, t)]).strip()
    print(line)

pat =re.compile(r'ExeQute(Dc|Mc)\("ALTER TABLE\s+(\w+)\s+ADD\s+([^"]*)"\)', re.I)
wanted = {}
for kind, table, defs in pat.findall(text):
    for d in re.split(r',(?![^()]*\))', defs):
        d = d.strip()
        if not d or re.match(r'(PRIMARY|CONSTRAINT|FOREIGN|UNIQUE|CHECK)\b', d, re.I):
            continue
        col = d.split()[0].strip('[]').upper()
        wanted.setdefault((DBS[kind], table.upper(), col), d)

existing = {}
for db in set(DBS.values()):
    out = ps(db, "SELECT UPPER(t.name), UPPER(c.name) FROM sys.tables t JOIN sys.columns c ON c.object_id=t.object_id", True)
    existing[db] = {tuple(l.split('|')) for l in out.splitlines() if '|' in l}
tables = {db: {t for t, _ in cols} for db, cols in existing.items()}
todo = sorted((db, t, c, d) for (db, t, c), d in wanted.items() if t in tables[db] and (t, c) not in existing[db])
print(f"column definitions in MS_UPDATE: {len(wanted)}; missing: {len(todo)}")
for db, t, c, d in todo:
    line = f"  {db}.{t}.{c}"
    if APPLY:
        line += ": " + ps(db, f"ALTER TABLE {t} ADD {d}").strip()
    print(line)
