"""Copy the screenshots cited by the repo findings docs into orchestration/compare/evidence/<lane>/ (PNG reduced to
a 256-colour palette, which keeps UI text sharp at ~1/3 the size) and turn each cited name into a markdown link.
Usage (from the worktree root): python publish_evidence.py orchestration/compare/findings/WIN2-BATCH-3.md [...]
"""
import os
import re
import sys

from PIL import Image

LAB = r'C:\Users\DELL\datacare-lab\evidence'
OUT = 'orchestration/compare/evidence'
index = {}
for root, _, files in os.walk(LAB):
    for f in files:
        if f.lower().endswith('.png'):
            index.setdefault(f.lower(), []).append(os.path.join(root, f))

missing, copied, total = set(), 0, 0
for doc in sys.argv[1:]:
    text = open(doc, encoding='utf-8').read()
    rel_root = os.path.relpath(OUT, os.path.dirname(doc)).replace('\\', '/')

    def link(m):
        global copied, total
        name = m.group(1)
        src = index.get(name.lower())
        if not src:
            missing.add(name)
            return m.group(0)
        src = src[0]
        lane = os.path.basename(os.path.dirname(src))
        dst = os.path.join(OUT, lane, os.path.basename(src))
        if not os.path.exists(dst):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            im = Image.open(src).convert('RGB').quantize(colors=256, method=Image.Quantize.MEDIANCUT)
            im.save(dst, optimize=True)
            copied += 1
            total += os.path.getsize(dst)
        return '[`%s`](%s/%s/%s)' % (name, rel_root, lane, os.path.basename(src))

    # backticked names not already inside a link
    new = re.sub(r'(?<!\[)`([\w.\-]+\.png)`(?!\]\()', link, text)
    open(doc, 'w', encoding='utf-8', newline='\n').write(new)

print('copied %d files, %.1f MB' % (copied, total / 1e6))
if missing:
    print('not found (%d): %s' % (len(missing), ', '.join(sorted(missing))))
