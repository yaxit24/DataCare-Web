"""Generate orchestration/lite-finish/WP-*.md from orchestration/LITE-FINISH-PLAN.md.

Usage (repository root):  python3 orchestration/tools/gen-lite-briefs.py .

Reads the plan's item tables (rows `| [ ] <ID> | ... |`) and the work-package tables under `### Wave` headings
(`| WP-.. | scope | files owned | closes |`), and writes one brief per package. Edit the plan, then rerun.
"""
import re,sys,os
root=sys.argv[1]
plan=open(os.path.join(root,'orchestration/LITE-FINISH-PLAN.md')).read().split('\n')
# item rows
items={}
for l in plan:
    m=re.match(r'^\| \[( |x)\] ([BUGX]\d+) \|',l) or re.match(r'^\| ([BUGX]\d+) \|',l)
    if m:
        iid=m.group(2) if m.lastindex==2 else m.group(1)
        items[iid]=(l, m.group(1)=='x' if m.lastindex==2 else False)
# WP rows with wave
wps=[]; wave=None
for l in plan:
    h=re.match(r'^### Wave (−?\d+) — (.*)',l)
    if h: wave=h.group(1)+' — '+h.group(2)
    m=re.match(r'^\| (WP-[A-Z0-9]+) \|(.*)$',l)
    if m and wave:
        cells=[c.strip() for c in l.strip().strip('|').split('|')]
        if len(cells)==4: wp,scope,owns,closes=cells
        else: wp,scope,closes=cells; owns='(see scope)'
        wps.append(dict(id=wp,scope=scope,owns=owns,closes=closes,wave=wave))
def expand(closes):
    ids=[]
    for a,b,c in re.findall(r'([BUGX])(\d+)(?:–[BUGX]?(\d+))?',closes):
        if c: ids+= [f'{a}{n:02d}' for n in range(int(b),int(c)+1)]
        else: ids.append(f'{a}{b}')
    return [i for i in dict.fromkeys(ids)]
slots={w:i for i,w in enumerate(['WP-A1','WP-A2','WP-X1','WP-T1','WP-T2','WP-T3','WP-T4','WP-T5','WP-V1','WP-V2','WP-V3','WP-M1','WP-M2','WP-C1','WP-R1','WP-R2','WP-R3','WP-D1','WP-D2','WP-D3','WP-P1','WP-C3','WP-P2','WP-X2','WP-X3','WP-X1F','WP-V2F','WP-M1F','WP-A2F','WP-V1F','WP-X2F','WP-C1F','WP-T4F','WP-M1G','WP-V2G','WP-X3F','WP-D3F'],1)}
deps={'WP-A1':'none','WP-X1':'none','WP-A2':'none',
 'WP-T5':'WP-T3 merged first (both touch `modules/sales/sales.ts`); WP-A2 and WP-X1 merged',
 'WP-R2':'WP-T2 merged (the return variant reads the RTN_* columns)',
 'WP-D1':'WP-T1 and WP-T2 merged','WP-D2':'WP-T3, WP-T4 and WP-V2 merged',
 'WP-P1':'WP-T1, WP-T2, WP-T3 and WP-T4 merged','WP-P2':'everything else in wave 3'}
lane_shared={'U13':'only the messages of your screens','U14':'only the F1 keys of your screens','U02':'only your screens\' overflow, after WP-A2'}
out=os.path.join(root,'orchestration/lite-finish'); index=[]
for w in wps:
    ids=expand(w['closes']); slot=slots.get(w['id'])
    port=55600+10*slot if slot is not None else None
    rows=[]; missing=[]
    for i in ids:
        if i in items:
            l,done=items[i]
            rows.append(l + ('' if not done else ''))
        else: missing.append(i)
    dep=deps.get(w['id'],'WP-A2 and WP-X1 merged (adopt the shared shell and save guards)')
    slug=re.sub(r'[^a-z0-9]+','-',w['scope'].lower()).strip('-')[:40].strip('-')
    branch=f"agent/{w['id'].lower()}-{slug}"
    notes=' '.join(f"`{k}`: {v}." for k,v in lane_shared.items() if k in w['closes'] or k in ' '.join(ids))
    body=f"""# {w['id']} — {w['scope']}

Wave {w['wave']}. Generated from [`../LITE-FINISH-PLAN.md`](../LITE-FINISH-PLAN.md) on 30 November 2026; the plan is the
source of truth — if they differ, the plan wins.

| | |
|---|---|
| Branch | `{branch}` (own worktree, from `origin/main`) |
| Port slot | {slot} — `PARITY_TEST_PORT={port}`, `PARITY_API_PORT={port+1}`, `PARITY_WEB_PORT={port+2}`, `PARITY_TEST_PROJECT={w['id'].lower()}` |
| Depends on | {dep} ([`ORDER.md`](ORDER.md)) |
| Files you own | {w['owns']} |
| Closes | {w['closes']} |

## Context (read once)

- Goal and adaptation rule: [`../../START-HERE.md`](../../START-HERE.md) §1 and the plan §1. Calculations, postings,
  workflow rules, message texts and report figures stay identical to the desktop; layout may adapt for the web
  (fit 1366×768, keep fields, order and keyboard flow). Record every deliberate difference in
  `docs/handbook/web/desktop-adaptations.md`.
- Owner decisions already made: plan §3 (never re-ask). Open questions with defaults: plan §4.
- The desktop source `unified/src/csharp/DataCareNext/` is the authority; every row below cites where to read.

## Your items

| ID | Item | Evidence | Size | Lane |
|---|---|---|---|---|
""" + '\n'.join('| '+'|'.join(r.split('|')[1:]) if r.startswith('| [') else r for r in rows) + ("""

Shared items: """+notes if notes else '') + ("""

Not found in the plan's item tables (check the plan): """+', '.join(missing) if missing else '') + f"""

Items marked `[x]` are already settled (kept for context). Ignore them.

## How to do it

1. Read each item's desktop lines and the web code it names. If the desktop does not say what the item claims, or
   the item needs a decision the plan does not record, stop and report it — do not guess.
2. Test first (`datacare-test-first`): a write-set DB test for every writer change; a browser case in
   `web/apps/web/test/features/modules/<module>.mjs` for every screen change, run at 1366×768.
3. Implement in the files you own only. Use the shared shell (WP-A2) and save guards (WP-X1) once they are merged.
4. Run the gates (PowerShell, from `web/`):

```powershell
$env:PARITY_TEST_PORT='{port}'; $env:PARITY_API_PORT='{port+1}'; $env:PARITY_WEB_PORT='{port+2}'; $env:PARITY_TEST_PROJECT='{w['id'].lower()}'
pnpm lint; pnpm typecheck; pnpm typecheck:tests; pnpm format:check
pnpm exec turbo run build --filter=@datacare/api...
node scripts/check-size-budget.mjs; node scripts/check-kernel-conformance.mjs
node scripts/parity-test-env.mjs -- pnpm --filter @datacare/api exec vitest run <your test files>
$env:API_ORIGIN="http://127.0.0.1:{port+1}"; pnpm --filter @datacare/web build
$env:FEATURE_E2E_MODULES='<your modules>'; node scripts/parity-test-env.mjs -- node apps/web/test/features/run-features.mjs
node scripts/ci-local.mjs --only static,api --shards <the shard holding your module, see apps/web/test/features/shards.json>
cd ..; python3 docs/tools/docs_check.py
```

5. Tick your items in `orchestration/LITE-FINISH-PLAN.md`, update the affected `docs/handbook/menu-catalog.jsonl` rows
   (then `python3 docs/tools/docs_check.py --write`), commit with specific files staged, push the branch, and open
   a pull request titled `<type>(<area>): <summary> ({w['id']})` with `Closes: <IDs>`, the desktop citations, the
   commands you ran and their output, and what you did not verify. Do not merge; the main agent does.

## Prompt to paste into the Kiro session

```
You are implementing {w['id']} of orchestration/LITE-FINISH-PLAN.md in DataCare-Web.
Read START-HERE.md, AGENTS.md and orchestration/lite-finish/{w['id']}.md (this brief) first.
Work only in this worktree on branch {branch}; use port slot {slot} (PARITY_TEST_PORT={port}, API {port+1}, web {port+2}).
Do exactly the items in the brief, test-first, citing the desktop source for every behaviour.
Do not edit files owned by other work packages; if you must, stop and report.
Never push to main, force-push, reset hard, clean, or use --no-verify. Open a pull request when the gates pass; do not merge.
```
"""
    open(os.path.join(out,w['id']+'.md'),'w').write(body)
    index.append((w,slot,ids,missing))
for w,slot,ids,missing in index:
    print(w['id'], len(ids), 'items', 'missing:'+','.join(missing) if missing else '')
