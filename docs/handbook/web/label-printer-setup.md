# Label printer setup

How to connect a label printer to the web version and check it, for Tag Print, Tag Opening and Only Tag Entry. The
labels are the desktop's own four label files, so stock that worked with the desktop is the right stock here.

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

1. Open **Tag Print**, choose the Print file, open **Label printer setup** under the buttons and set **Printer dpi** to
   the printer's resolution: 203 (most label printers, 8 dots/mm) or 300 (12 dots/mm). The specification sheet or the
   driver names it. The bars are drawn on whole printer dots, so the wrong value makes the barcode harder to read.
2. Press **Test Label** and print it. It is one sample label with a frame at the label's edges, and below it a line that
   must measure **40 mm**. If it does not, something is scaling the page: go back to steps 1 and 2.
3. Measure how far the frame is from the label's edges. Enter the correction in **Move right (mm)** and **Move down
   (mm)**, with a minus sign for left and up, and print the Test Label again. A printer with a 4-inch (104 mm) head
   whose stock starts at its left edge needs about -50 for the 55.9 mm files.

The setting is kept in this browser on this computer, up to 60 mm either way, and is used for every tag label it prints.
0 and 0 is the desktop file's own position. Another computer or browser has its own setting.

## 4. Acceptance checklist (first real printer)

Write down the printer model, its dpi, the driver version, the stock size, the browser and the final adjustment.

- [ ] The 40 mm line of the Test Label measures 40 mm.
- [ ] The frame sits on the label; no text or bar is on the gap or cut at an edge.
- [ ] The shop's scanner reads the Test Label's code as `TEST00001`.
- [ ] A full page (12, 15 or 9 tags) prints one tag per label, and the last label is as well placed as the first.
- [ ] One tag more than a page prints on the next page in the right place, with no blank label or page after it.
- [ ] The scanner reads ten real tags, among them a 9-character number, into the TagNo column of Tag Print.
- [ ] Lable Skip 3 leaves three labels empty and starts on the fourth.
- [ ] The smallest text (stone lines, a long shop name) can be read.
- [ ] Repeat for each print file the shop uses.
