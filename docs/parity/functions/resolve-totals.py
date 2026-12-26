#!/usr/bin/env python3
"""Resolve a merge conflict in docs/parity/functions/README.md when it lies only inside the generated totals table.
Run in the worktree with the merge in progress. Exit 1 (nothing written) if a conflict is anywhere else."""
import re, subprocess, sys
from pathlib import Path
p = Path('docs/parity/functions/README.md'); s = p.read_text()
b, e = s.find('<!-- totals:begin -->'), s.find('<!-- totals:end -->')
hunks = list(re.finditer(r'<<<<<<< [^\n]*\n(.*?)=======\n.*?>>>>>>> [^\n]*\n', s, re.S))
if not hunks or b < 0 or any(h.start() < b or h.end() > e for h in hunks): sys.exit(1)
p.write_text(re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n.*?>>>>>>> [^\n]*\n', r'\1', s, flags=re.S))
subprocess.run([sys.executable, 'docs/parity/functions/count.py', '--write'], check=False, stdout=subprocess.DEVNULL)
sys.exit(subprocess.run([sys.executable, 'docs/parity/functions/count.py'], stdout=subprocess.DEVNULL).returncode)
