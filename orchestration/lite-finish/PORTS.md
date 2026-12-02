# Port slots for parallel sessions

Every session that runs database or browser tests needs its own isolated Postgres project and ports, or two
sessions collide. The main agent assigns one slot per work package and writes it into the brief it hands over.

Slot `n` (0–34) uses:

| Variable | Value |
|---|---|
| `PARITY_TEST_PORT` (isolated Postgres) | `55600 + 10·n` |
| `PARITY_API_PORT` (API under test) | `55601 + 10·n` |
| `PARITY_WEB_PORT` (web under test) | `55602 + 10·n` |
| `PARITY_TEST_PROJECT` (docker compose project) | the work package id in lower case, e.g. `wp-t1` |
| `API_ORIGIN` for `pnpm --filter @datacare/web build` | `http://127.0.0.1:<PARITY_API_PORT>` |

| Slot | Work package | `PARITY_TEST_PORT` | API | Web |
|---|---|---|---|---|
| 0 | main agent, wave 4 | 55600 | 55601 | 55602 |
| 1 | WP-A1 | 55610 | 55611 | 55612 |
| 2 | WP-A2 | 55620 | 55621 | 55622 |
| 3 | WP-X1 | 55630 | 55631 | 55632 |
| 4 | WP-T1 | 55640 | 55641 | 55642 |
| 5 | WP-T2 | 55650 | 55651 | 55652 |
| 6 | WP-T3 | 55660 | 55661 | 55662 |
| 7 | WP-T4 | 55670 | 55671 | 55672 |
| 8 | WP-T5 | 55680 | 55681 | 55682 |
| 9 | WP-V1 | 55690 | 55691 | 55692 |
| 10 | WP-V2 | 55700 | 55701 | 55702 |
| 11 | WP-V3 | 55710 | 55711 | 55712 |
| 12 | WP-M1 | 55720 | 55721 | 55722 |
| 13 | WP-M2 | 55730 | 55731 | 55732 |
| 14 | WP-C1 | 55740 | 55741 | 55742 |
| 15 | WP-R1 | 55750 | 55751 | 55752 |
| 16 | WP-R2 | 55760 | 55761 | 55762 |
| 17 | WP-R3 | 55770 | 55771 | 55772 |
| 18 | WP-D1 | 55780 | 55781 | 55782 |
| 19 | WP-D2 | 55790 | 55791 | 55792 |
| 20 | WP-D3 | 55800 | 55801 | 55802 |
| 21 | WP-P1 | 55810 | 55811 | 55812 |
| 22 | WP-C3 | 55820 | 55821 | 55822 |
| 23 | WP-P2 | 55830 | 55831 | 55832 |
| 24 | WP-X2 | 55840 | 55841 | 55842 |
| 25 | WP-X3 | 55850 | 55851 | 55852 |
| 26 | WP-X1F | 55860 | 55861 | 55862 |
| 27 | WP-V2F | 55870 | 55871 | 55872 |
| 28 | WP-M1F | 55880 | 55881 | 55882 |
| 29 | WP-A2F | 55890 | 55891 | 55892 |
| 30 | WP-V1F | 55900 | 55901 | 55902 |
| 31 | WP-X2F | 55910 | 55911 | 55912 |
| 32 | WP-C1F | 55920 | 55921 | 55922 |
| 33 | WP-T4F | 55930 | 55931 | 55932 |
| 34 | WP-M1G | 55940 | 55941 | 55942 |
| 35 | WP-V2G | 55950 | 55951 | 55952 |
| 36 | WP-X3F | 55960 | 55961 | 55962 |
| 37 | WP-D3F | 55970 | 55971 | 55972 |

Example (PowerShell, slot 4, WP-T1):

```powershell
$env:PARITY_TEST_PORT='55640'; $env:PARITY_API_PORT='55641'; $env:PARITY_WEB_PORT='55642'; $env:PARITY_TEST_PROJECT='wp-t1'
```

The local fast lane (`web/scripts/ci-local.mjs`, [`../CI.md`](../CI.md)) uses its own range, `56000 + 10·n`, so it
never collides with these slots.

Before the first run on Windows, check the range is not reserved: `netsh int ipv4 show excludedportrange
protocol=tcp`. If 55600–55900 overlaps a reserved range, move the base (e.g. 45600) and update this file. Each
running stack holds roughly 1–1.5 GB of RAM (Postgres container, API, Next.js, Chromium): size the number of
parallel test runs to the machine, not the number of sessions — sessions can code in parallel and queue their test
runs.
