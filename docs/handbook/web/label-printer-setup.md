# Label printer setup

How to connect a label printer to the web version and check it, for Tag Print, Tag Opening and Only Tag Entry. The
labels are the desktop's own four label files, so stock that worked with the desktop is the right stock here.

There are two kinds of paper. **A4 page** is the desktop's and the default: sections 1 to 3. **Label roll** makes every page
exactly one label, for a printer whose driver knows the real size of the label: section 4. Use A4 when the shop's printer
already worked that way from the desktop, and the roll for a new printer.

The label files have been checked as printed pages and their codes read back at 203 and 300 dpi, but not yet on a
physical printer. The first shop to connect one should run the checklist at the end.

## 1. Printer driver

1. Install the maker's driver (TSC, Zebra, Argox, Citizen and others) and print the driver's own test page.
2. In the driver's printing preferences set the paper to **A4, 210 x 297 mm, portrait**, as all four files are A4 pages
   with labels down one column. If the desktop still runs on another PC, copy the paper and stock settings of its driver.
3. Set the gap or black mark and the darkness for the stock. Start at the middle darkness: too dark closes the thin gaps
   of the barcode, too light breaks its thin bars.
4. Turn off any "fit to page" or scaling in the driver.

| Print file | Height of one label | Labels on a page | First label starts (from left, from top) | Width used |
|---|---|---|---|---|
| BarPrint10, GhatTagPrnt | 13.8 mm | 12 | 55.9 mm, 8.4 mm | 55.3 mm |
| BarPrint13 | 11.1 mm | 15 | 43.2 mm, 1.8 mm | 60.5 mm |
| QrPrint10 | 17.6 mm | 9 | 55.9 mm, 8.4 mm | 56.6 mm |

A tag with more stone lines than its label holds (more than 3 on BarPrint10 and GhatTagPrnt, 4 on QrPrint10) makes that
label taller, as the desktop file does, and the labels after it move down.

## 2. Browser print settings

Use Chrome or Edge. In the print dialog, once (it remembers them):

- **Destination:** the label printer. **Copies:** 1. **Paper size**, if shown: A4.
- **Scale:** 100% (Default). Never "Fit to page".
- **Margins:** None. **Headers and footers:** off. **Pages per sheet:** 1.

## 3. Test Label and adjustment

1. Open **Tag Print**, choose the Print file, open **Label printer setup** below the grid and set **Printer dpi** to
   the printer's resolution: 203 (most label printers, 8 dots/mm) or 300 (12 dots/mm). The specification sheet or the
   driver names it. The bars are drawn on whole printer dots, so the wrong value makes the barcode harder to read.
2. Press **Test Label** and print it. It is one sample label with a frame at the label's edges, and below it a line that
   must measure **40 mm**. If it does not, something is scaling the page: go back to steps 1 and 2.
3. Measure how far the frame is from the label's edges. Enter the correction in **Move right (mm)** and **Move down
   (mm)**, with a minus sign for left and up, and print the Test Label again. A printer with a 4-inch (104 mm) head
   whose stock starts at its left edge needs about -50 for the 55.9 mm files.

The setting is kept in this browser on this computer, up to 60 mm either way, and is used for every tag label it prints.
0 and 0 is the desktop file's own position. Another computer or browser has its own setting.

## 4. Labels on a roll

1. In the driver's printing preferences make a paper (Zebra calls it a "stock") of the **whole label, tail included**, for
   example 100 mm wide and 15 mm high, portrait, no scaling. Choose the gap or black mark, then let the printer calibrate.
   A cut-out beside a tail can be taken for a gap: set the sensor over the widest part of the label.
2. In **Tag Print** open **Label printer setup**, set **Paper** to "Label roll" and choose the **Label size**, or type
   **Label width**, **Label height** and **Printed part**. The printed part is the width without the tail. Measure your own
   roll: the same 100 x 15 mm is sold with 55 and with 65 mm to print on. The title shows the size that is in use.
3. The labels fold in the middle of the printed part, and the code stands on one side of the fold. The print keeps the
   desktop's size where there is room and is made smaller as a whole where there is not. **Move right** and **Move down**
   move it, never over the label's edge. A tail on the left needs Move right by the length of the tail.
4. In the browser's print dialog, once: **Destination** the label printer, **Paper size** the label from step 1,
   **Margins** None, **Scale** 100%, **Headers and footers** off. If Chrome does not list the size, open the Windows dialog
   (Ctrl+Shift+P) and choose it there. If the preview stands on its side, change **Layout**.
5. Press **Test Label**: two labels. The first has a mark in each corner, which must be at the corners of the label; the
   second has a line of 40 mm (15 mm on a label narrower than 45 mm). Lable Skip leaves whole labels empty.

A label too small for the code is refused with a message, because a tag that cannot be scanned is worth nothing. At 300 dpi
the 66 x 10 mm label has no room for a bar code of 8 characters or more; use QrPrint10 there.

| Label (tail included) | Printed part | Sold as | Read on the seller's page |
|---|---|---|---|
| 100 x 15 mm | 55 or 65 mm | the most usual size | [55 mm](https://www.amazon.in/Jewellery-Polyester-Barcode-Stickers-Labels/dp/B09BVTDZMG), [65 mm](https://www.amazon.in/BAR-CODING-TECH-Jewellery-Printable-Polyester/dp/B0BY226DY2): from the search result, the page did not open |
| 100 x 17 mm | 60 mm | tail 40 mm | [Indian Barcode Corporation](https://indianbarcodecorporation.com/d-gummed-jewelry-tail-labels-at-best-prices-in-indian-barcode-corporation): yes |
| 81 x 12 mm | 55 mm | also 80 x 12 and 83 x 12 | [ExportersIndia](https://www.exportersindia.com/product-detail/plain-printed-jewellery-barcode-labels-6956477648.htm): yes |
| 66 x 10 mm | 40 mm | the smallest found | Flipkart: from the search result, the page did not open |

### Printers

Figures from the makers' own pages, read on 27 December 2026. **None of these has been tested with a real printer.** All
print wide enough for the labels above. "Smallest label" is the height in the direction the roll moves; a printer that
needs more than the height of your label is the wrong one.

| Printer | dpi | Prints up to | Takes labels | Smallest label | Tested |
|---|---|---|---|---|---|
| [TSC TTP-244 Pro](https://fs.tscprinters.com/system/files/ttp-244_pro_en_datasheet_web_20251030.pdf) | 203 | 108 mm | 25.4-112 mm wide | 10 mm | not tested with a real printer |
| [TSC TTP-345](https://in.tscprinters.com/en/products/ttp-series-4-inch-performance-desktop-printers) | 300 | 106 mm | 20-112 mm | not stated | not tested with a real printer |
| [TSC TE200, TE210 / TE300, TE310](https://fs.tscprinters.com/system/files/te_series_en_web_20261016.pdf) | 203 / 300 | 108 / 105.7 mm | 20-112 mm | 5 mm | not tested with a real printer |
| [TSC DA210 / DA310](https://fs.tscprinters.com/system/files/da_series_en_web_20261016.pdf) (no ribbon) | 203 / 300 | 108 / 105.7 mm | 19-114 mm | 10 mm | not tested with a real printer |
| [Zebra ZD230](https://www.zebra.com/content/dam/zebra_dam/en/spec-sheets/zd230-spec-sheet-en-us.pdf) | 203 | 104 mm | 25.4-112 mm | not stated: ask the seller | not tested with a real printer |
| [Zebra ZD421](https://docs.zebra.com/us/en/printers/desktop/zd421-and-zd621-desktop-printers-user-guide/media/general-media-and-print-specifications.html) | 203 / 300 | 104 / 106 mm | 15-108 mm (ribbon roll: to 112) | 6.35 mm, 12.7 with cutter or peeler | not tested with a real printer |
| [Citizen CL-E321](https://www.citizen-systems.com/us/products/printer/label/cl-e321) | 203 | 104 mm | 25-118 mm | 6.35 mm | not tested with a real printer |
| [Citizen CL-S621II](https://www.citizen-systems.com/us/products/printer/label/cl-s621ii) | 203 | 104 mm | to 118 mm | 6.35 mm | not tested with a real printer |
| [Argox OS-214 Pro](https://argox.com/products-detail/os-214_pro/) | 203 | 105 mm | not found | not found | not tested with a real printer |
| [Argox CP-2140EX Pro](https://argox.com/products-detail/cp-2140ex_pro/) | 203 | 108 mm | not found | not found | not tested with a real printer |
| [Bixolon SLP-TX400 / TX403](https://bixoloneu.com/product/slp-tx400/) | 203 / 300 | 108 / 105.7 mm | 25-112 mm | not found | not tested with a real printer |

The TVS LP 46 is sold in India too, but its maker's page could not be read. Plastic (polyester) tags need a printer with a
ribbon.

## 5. Acceptance checklist (first real printer)

Write down the printer model, its dpi, the driver version, the stock size, the browser and the final adjustment.

- [ ] The 40 mm line of the Test Label measures 40 mm.
- [ ] The frame sits on the label; no text or bar is on the gap or cut at an edge.
- [ ] The shop's scanner reads the Test Label's code as `TEST00001`.
- [ ] A full page (12, 15 or 9 tags) prints one tag per label, and the last label is as well placed as the first.
- [ ] One tag more than a page prints on the next page in the right place, with no blank label or page after it.
- [ ] The scanner reads ten real tags, among them a 9-character number, into the TagNo column of Tag Print.
- [ ] Lable Skip 3 leaves three labels empty and starts on the fourth.
- [ ] The smallest text (stone lines, a long shop name) can be read.
- [ ] Label roll: each tag comes on its own label, none is skipped or turned, and the fold does not go through the code.
- [ ] Repeat for each print file the shop uses.
