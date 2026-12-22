#!/usr/bin/env python3
"""Check and count the per-function parity ledgers in this folder.

  python3 docs/parity/functions/count.py            check, print the totals table; exit 1 on a problem
  python3 docs/parity/functions/count.py --write    also refresh the totals table in README.md

A ledger row has seven cells: ID | Function | Desktop | Web | Verdict | Proof | Note. The check fails on an unknown
verdict, a missing or impossible citation, a repeated ID, a SAME without proof and a stale README table. Desktop line
numbers are checked only when the NextDm (Lite) source is at hand (NEXTDM_SRC, or the default path of the main checkout).
"""
from __future__ import annotations

import os
import re
import sys
from functools import lru_cache
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[2]
WEB = ROOT / "web"
NEXTDM = Path(os.environ.get("NEXTDM_SRC", Path.home() / "DataCare-Web/extracted_code/NextDm/DataCareNext"))
VERDICTS = ["SAME", "WEB-CHANGE", "DIFFERENT", "MISSING", "ASK-WIN", "NOT-PROVEN"]
ROW = re.compile(r"^\|\s*([A-Z]{2,4}-\d{3}[a-z]?)\s*\|")
DESKTOP = re.compile(r"\b(\w+\.cs):(\d+)(?:-(\d+))?")
WEBCITE = re.compile(r"((?:apps|packages|parity|scripts)/[^\s`:|]+\.\w+):(\d+)(?:-(\d+))?")
PROOF = re.compile(r"((?:apps|packages|parity|scripts)/[^\s`:|]+\.\w+)|WIN2-|replay", re.I)
BEGIN, END = "<!-- totals:begin -->", "<!-- totals:end -->"


@lru_cache(maxsize=None)
def lines(path: Path) -> int:
    return path.read_bytes().count(b"\n") + 1 if path.is_file() else 0


def cells(line: str) -> list[str]:
    return [c.strip().replace("\\|", "|") for c in re.split(r"(?<!\\)\|", line.strip())[1:-1]]


def check_row(row: list[str], seen: set[str]) -> list[str]:
    if len(row) != 7:
        return [f"{len(row)} cells, expected 7 (escape a pipe as \\|)"]
    ident, function, desktop, web, verdict, proof, note = row
    bad = []
    if ident in seen:
        bad.append("repeated ID")
    seen.add(ident)
    if not function:
        bad.append("empty function")
    if verdict not in VERDICTS:
        return bad + [f"unknown verdict {verdict!r}"]
    found = DESKTOP.findall(desktop)
    if not found:
        bad.append("no desktop citation (File.cs:line)")
    for name, first, last in found:
        if NEXTDM.is_dir() and not 0 < int(last or first) <= lines(NEXTDM / name):
            bad.append(f"no such desktop line {name}:{last or first}")
    found = WEBCITE.findall(web)
    if not found and verdict not in ("MISSING", "WEB-CHANGE"):
        bad.append("no web citation (apps/...:line)")
    for name, first, last in found:
        if not 0 < int(last or first) <= lines(WEB / name):
            bad.append(f"no such web line {name}:{last or first}")
    if verdict == "SAME" and not PROOF.search(proof):
        bad.append("SAME without proof (test file, WIN2- note or replay); use NOT-PROVEN")
    for name in re.findall(r"((?:apps|packages)/[^\s`:|,;)]+\.(?:tsx?|mjs))", proof):
        if not (WEB / name).is_file():
            bad.append(f"no such proof file {name}")
    if verdict != "SAME" and not note:
        bad.append(f"{verdict} needs a note")
    return bad


def main() -> int:
    problems, table = [], []
    totals = dict.fromkeys(VERDICTS, 0)
    for path in sorted(HERE.glob("*.md")):
        if path.name == "README.md":
            continue
        counts, seen = dict.fromkeys(VERDICTS, 0), set()
        for number, line in enumerate(path.read_text(encoding="utf-8").split("\n"), 1):
            if not ROW.match(line):
                if re.match(r"^\|\s*[A-Z]+-\S*\d", line):
                    problems.append(f"{path.name}:{number}: malformed ID")
                continue
            row = cells(line)
            problems += [f"{path.name}:{number}: {row[0]}: {p}" for p in check_row(row, seen)]
            if len(row) == 7 and row[4] in counts:
                counts[row[4]] += 1
                if "--open" in sys.argv and row[4] in ("MISSING", "DIFFERENT", "ASK-WIN"):
                    print("\t".join(row[:5] + row[6:]))
        if not seen:
            problems.append(f"{path.name}: no ledger rows")
        for key, value in counts.items():
            totals[key] += value
        title = path.read_text(encoding="utf-8").split("\n", 1)[0].lstrip("# ")
        table.append((f"[{title}]({path.name})", counts))
    table.append(("**Total**", totals))
    head = ["| Menu | " + " | ".join(VERDICTS) + " | Rows |", "|---" * (len(VERDICTS) + 2) + "|"]
    body = [f"| {n} | " + " | ".join(str(c[v]) for v in VERDICTS) + f" | {sum(c.values())} |" for n, c in table]
    text = "\n".join(head + body)
    print(text)

    readme = HERE / "README.md"
    old = readme.read_text(encoding="utf-8")
    new = old.split(BEGIN)[0] + f"{BEGIN}\n\n{text}\n\n{END}" + old.split(END)[1]
    if new != old:
        if "--write" in sys.argv:
            readme.write_text(new, encoding="utf-8")
        else:
            problems.append("README.md: totals table is stale; run count.py --write")
    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
