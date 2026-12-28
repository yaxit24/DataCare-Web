# Win(2) D2: desktop print pictures for #480 (28 Dec 2026)

The Mac asked for these desktop pictures in #480. They come from lane D2's run on 28 Dec 2026, from 18:25 to 19:55 local time.
Desktop NextDm Lite, July 2025 build, user abc, company 01, location 00, year 2023-24. Prints were opened with View only
(Crystal preview, nothing printed). The desktop ran on a vendor-agreed trial extension that the owner confirmed. Lab data
only: the names are lane-prefixed invented names (F1 ...). The company header is the lab company's own. Each picture is
the screen cropped above the taskbar (y < 728) and palette-reduced. The web side of each comparison and the findings
D2-01 to D2-09 are in the lane's notes (`findings\D2.md` on Win(2)). This page only publishes the desktop pictures and answers the
Mac's question below.

Ledger pictures: Ledger Report, account 000224 F1 WHOLESALER ONE, dates 01/04/2023 - 28/12/2026 (the screen's defaults,
see [Vch Summ ON question](#gold--silver-with-vch-summ-on-what-the-desktop-run-used)).

| Picture | What it shows |
|---|---|
| [`D2-gold-yes-off-p1-desk.png`](../evidence/round2/D2-gold-yes-off-p1-desk.png) | Ledger > **Gold**, Vch Summ off, box `Hz Jama Udhar Gold Report` **Yes** (`JmUdFineHz`). The Jama and Udhar sides are printed next to each other: Jma 6.500 / 12800, Udr 26.393 / 15550, Net Fine `19.893 Udhar`. Empty cells on the FJV and RATE CUT lines are blank. West `1.00`. Udhar Opening `10.000` with no sign (D2-05) |
| [`D2-gold-no-off-p1-desk.png`](../evidence/round2/D2-gold-no-off-p1-desk.png) | Ledger > **Gold**, Vch Summ off, **No** (`JmUdFine`). Lines grouped by date, Opening Dr Fine `10.000`, dates `27/12/2023` (D2-05). Desktop oddities not to copy: Closing Cr Fine shows `2750.000`, one FJV line is missing, and the stone sub-row repeats under every line |
| [`D2-silver-Yes-off-p1-desk.png`](../evidence/round2/D2-silver-Yes-off-p1-desk.png) | Ledger > **Silver**, Vch Summ off, box `Hz Jama Udhar Silver Report` **Yes** (`JmUdFineSlHz`). FJV 00008 0.500 Udr, Net Fine `0.500 Udhar` |
| [`D2-silver-No-off-p1-desk.png`](../evidence/round2/D2-silver-No-off-p1-desk.png) | Ledger > **Silver**, Vch Summ off, **No** (`JmUdFineSl`). Lines grouped by date, Dr Fine 0.500, Net Fine `0.500 Udhar` |
| [`D2-gold-Yes-on-p1-desk.png`](../evidence/round2/D2-gold-Yes-on-p1-desk.png) | Ledger > **Gold**, **Vch Summ ON**, box `Hz Jama Udhar Gold Voucher Wise Summ Report` **Yes**. The viewer shows `Total:0` and `0 of 0`. **No lines** print, and there is no company header. Only Opening `10.000` and Net Fine `19.890 Udhar` / Closing `2750.00 Udhar` (D2-06) |
| [`D2-jmaudr-off-p1-desk.png`](../evidence/round2/D2-jmaudr-off-p1-desk.png) | Ledger > **JmaUdr**, Vch Summ off (`JmUdAmt`). Jama 12800.00, Udhar 12600 / 200 / 2750, `Net Closing Balance 2750.000 Udhar` (3 decimals on money, D2-07) |
| [`D2-jmaudr-on-p1-desk.png`](../evidence/round2/D2-jmaudr-on-p1-desk.png) | Ledger > **JmaUdr**, Vch Summ **ON**. Identical to the off print: Vch Summ does not change this report |
| [`D2-inout-off-p1-desk.png`](../evidence/round2/D2-inout-off-p1-desk.png) | Ledger > **In Out**, Vch Summ off (`LedrInOut`). The ring line of WSAL 00008 has Lbr `-`, Oth `-`, Udr Amt `0.00`. The 200 prints once, on `OTHER CHARGES`. The approval lines APRT / APISU are included (D2-01) |
| [`D2-stk-group-p1-desk.png`](../evidence/round2/D2-stk-group-p1-desk.png) | Stock Report > **Group**, Gold, 01/04/2023 - 28/12/2026. 4 rows (Q4 / FN / OR / OG), `Item Group Total 12 99.500 129 905.973 117 701.073 24 304.400`, zero Out `-`, red double rule above the total (D2-04). There is no picture named `D2-stk-group-yes-p1`, so this is the one used |
| [`D2-stk-safe-yes-p1-desk.png`](../evidence/round2/D2-stk-safe-yes-p1-desk.png) | Stock Report > **Safe**, box `Safe Wise Summ Report` **Yes** (summary). One MAIN row with the same totals, red double rule under the header (D2-04) |
| [`D2-bill-whs8-p1-desk.png`](../evidence/round2/D2-bill-whs8-p1-desk.png) | Voucher bill **WhSalesBill** (RateCutBill family), Wh Sales 034/00008, 27/12/2023, F1 WHOLESALER ONE, Print Menu > View. Title `Wh Sales`, `Vch Date / Vch No / Ref No` on one line, balances block below the totals across the page (D2-08). No thousands separator (U415). `Closing Silver : 0.000 Dr` (U418) |
| [`D2-aprpan-p1-desk.png`](../evidence/round2/D2-aprpan-p1-desk.png) | Approval Rpt > **Panding**, party F1 CUSTOMER ONE (000222). Title `Approval In Out Report From 01/01/2010 To 28/12/2026` (D2-02). Party > ORNAMENTS > line, no voucher band (D2-03). Oth Amt `1500.00` without a comma |

**Covered:** in `D2-bill-whs8-p1-desk.png` the company mobile number and the party mobile number are each covered by a
white box marked "(masked)". No other picture shows a realistic personal name, a GST or registration number, or a phone
number: every picture was opened and looked at.

## Gold / Silver with Vch Summ ON: what the desktop run used

The Mac asked about the Gold / Silver runs with Vch Summ ON that printed no lines (D2-06). The answers below come from D2's
driver commands (`lanes\D2\d.py`, `pv.py`), the box texts the driver printed, D2's ledger screen picture and
`RP_LEDR.cs` (`unified/src/csharp_nextdm/DataCareNext/`).

- **Steps D2 took:** opened Ledger Report, typed account `000224` and opened F1 WHOLESALER ONE, then ran the Vch Summ off
  prints. D2 then ticked **Vch Summ** and clicked Gold (box answered Yes), Silver (Yes), Gold (No) and Silver (No) in that
  order. **D2 did not type any date.**
- **From / To date:** **01/04/2023 - 28/12/2026**, the screen's defaults. They show in the date boxes on D2's screen
  picture taken right after Vch Summ was ticked (`D2-led-f1-summ-desk.png`, not published). The print title says `As On 28/12/2026`.
  `Gold_Summ` and `Silver_Summ` put only the From date into the selection (`{FINE_DATA.VCH_DATE} >= #04/01/2023#`). The To
  date goes in only as the `ToDate` formula (`RP_LEDR.cs:8633`, `:8644`; Silver `:8845`).
- **Location box:** the Ledger screen had **no location box on view** (`tLcCode` is visible only when `MsLcBoxShow` is set;
  `RP_LEDR.cs:4638-4641`). Its value is set to the login location `DC_Main.MLc_code` and was not shown. The session was
  logged in at location **00**, so the value is taken to be `00`, but it was not seen on screen. `Gold_Summ` does not read the box
  at all: it uses `DC_Main.MLc_code` both to read AC_DATA and in the selection (`:8449`, `:8633`). `Silver_Summ` uses
  `tLcCode.Text` and stops with `Please Select Lc Code and Try...` if the box is empty (`:8664-8668`). That message did not
  appear, so the box was not empty.
- **Data type:** **not recorded.** D2 did not note `MsDataType` and pressed no data-type key. The selection adds
  `{FINE_DATA.DATA_TYPE} = '<type>'` only when the type is A or B (`:8634-8641`). A later read-only check
  (14:31 UTC, after more prints) found FINE_DATA for 000224 holding 9 rows, all `CO_YEAR 2023-2024`, `DATA_TYPE A`, from
  27/12/2023.
- **Report file opened:**
  - Gold, box `Hz Jama Udhar Gold Voucher Wise Summ Report` **Yes** -> **`JmUdFineHzSummVch.RPT`** (`D2-gold-Yes-on-p1-desk.png`)
  - Gold, same box **No** -> **`JmUdFineHzSumm.RPT`** (`D2-gold-No-on-p1-desk.png`, not in this PR)
  - Silver, box `Silver Report Summery` **Yes** -> `JmUdFineSlSum.RPT`. **No** -> `JmUdFineSlHz.RPT` (`RP_LEDR.cs:8625-8632`, `:8837-8844`).

  All four files are installed in `C:\DataCareNextS\Report`. The box texts above are the ones the D2 driver printed while
  answering them.
- **Still NOT-PROVEN:** why these four prints come out empty. The viewer reports 0 records although FINE_DATA has rows for
  the account. D2-06 stays open until the rpt XML (`extraction_output/rpt_xml/JmUdFineHzSummVch.xml` and the others) is checked.
