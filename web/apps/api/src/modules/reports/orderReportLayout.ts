import type { RptObject, RptSection, RptSpec } from './reportEngine.js';
import type { ParentChildBands, ReportRow } from './reportBindingContract.js';
import { UnsupportedReportBindingError, resolveReportBinding } from './reportBindingContract.js';
import { orderNumberText, suppressOrderField, type BoundSubreport } from './orderReportValues.js';
import { orderReportImageUri, type OrderReportImages } from './orderReportImages.js';

export interface OrderLayoutOptions {
  header?: ReportRow;
  detailRows?: ReportRow[];
  parentChild?: ParentChildBands;
  subreports?: Record<string, BoundSubreport>;
  orderImages?: OrderReportImages;
  company?: string;
}
const esc = (value: unknown) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
const px = (twips: number) => twips / 15;

/**
 * The fields Crystal's DefaultAlign sets to the right: numbers. The stone pieces box is wide enough to start under the Size
 * heading (left 4650) and ends where the Pcs column ends (5520), so only the right edge puts its figure under Pcs.
 */
function numericFields(spec: RptSpec): ReadonlySet<string> {
  const numeric = /(Number|Currency|Int\d+[su])Field$/;
  const specs = [spec, ...Object.values(spec.subreports ?? {})];
  return new Set(
    specs.flatMap((s) => [
      ...Object.entries(s.databaseFields ?? {})
        .filter(([, type]) => numeric.test(type))
        .map(([name]) => `{${name}}`),
      ...(s.formulas ?? []).filter((f) => numeric.test(f.type)).map((f) => f.ref),
      ...(s.runningTotals ?? [])
        .filter((t) => numeric.test(t.ValueType ?? ''))
        .map((t) => t.FormulaName ?? ''),
    ]),
  );
}
/**
 * U500 (proposed by Win(2), agreed by the Mac, 1 Jan 2027): an xml whose PaperSize is DefaultPaperSize prints on the
 * printer's own paper, A4 in India. Its PageContentWidth / PageContentHeight describe the US Letter page of the machine
 * the file was saved on, so the web's own page would save as Letter. Such a file prints on A4, in its own orientation.
 * A file that names its paper keeps the xml's page.
 */
export function printerPaper(
  printOptions: Record<string, string>,
): { page: string; size: string; width: number; height: number } | undefined {
  if (printOptions.PaperSize !== 'DefaultPaperSize') return undefined;
  const landscape = printOptions.PaperOrientation === 'Landscape';
  const mm = (value: number) => (value / 25.4) * 96;
  return landscape
    ? { page: 'A4 landscape', size: '297mm', width: mm(297), height: mm(210) }
    : { page: 'A4', size: '210mm', width: mm(210), height: mm(297) };
}

/** A printed section inside a block: where it stands in the block, and the lines/boxes that end in another section. */
interface Part {
  section: string;
  scope: string;
  y: number;
  x: number;
  spans: RptObject[];
}
interface Block {
  height: number;
  parts: Part[];
  html: (top: number) => string;
}

/** Bounded order layout: independently scoped OrdRec, typed precomputed formulas and real pages. */
export function renderOrderReportLayout(spec: RptSpec, options: OrderLayoutOptions): string {
  const contract = resolveReportBinding(spec);
  const fail = (reason: string): never => {
    throw new UnsupportedReportBindingError(spec.report, reason);
  };
  if (!options.header || !options.subreports?.OrdRec) return fail('missing-order-render-datasets');
  const sections = spec.areas.flatMap((area) => area.sections);
  const header = options.header;
  const field = (source: string, row: ReportRow): string => {
    if (source === '{@CurPag}') return '__ORDER_PAGE_NUMBER__';
    if (source in row) return row[source]!;
    const key = source.replace(/^\{|\}$/g, '');
    if (key in row) return row[key]!;
    return fail(`missing-order-field:${source}`);
  };
  const numbers = numericFields(spec);
  const object = (
    o: RptObject,
    row: ReportRow,
    section: RptSection,
  ): { html: string; bottom: number; span?: RptObject } => {
    if (o.suppressed || suppressOrderField(o.suppressWhen, row)) return { html: '', bottom: 0 };
    const value =
      o.type === 'TextObject'
        ? (o.text ?? '')
        : o.type === 'FieldObject'
          ? orderNumberText(spec.report, o.dataSource ?? '', field(o.dataSource ?? '', row))
          : '';
    const font = o.font;
    const fontPx = ((font?.points ?? 9) * 4) / 3;
    // Reserve conservative growth space before page allocation; content is never clipped for CanGrow.
    const textLines = value
      .split('\n')
      .reduce(
        (sum, line) =>
          sum + Math.max(1, Math.ceil(line.length / Math.max(1, Math.floor(px(o.width) / fontPx)))),
        0,
      );
    const height = o.canGrow ? Math.max(px(o.height), textLines * fontPx * 1.2) : px(o.height);
    const align =
      o.alignment === 'RightAlign' ||
      ((o.alignment ?? 'DefaultAlign') === 'DefaultAlign' && numbers.has(o.dataSource ?? ''))
        ? 'right'
        : o.alignment === 'HorizontalCenterAlign'
          ? 'center'
          : 'left';
    const style =
      `position:absolute;left:${px(o.left)}px;top:${px(o.top)}px;width:${px(o.width)}px;height:${height}px;` +
      `font-size:${fontPx}px;font-family:${esc(font?.name ?? 'Arial')},sans-serif;font-weight:${font?.bold ? 700 : 400};` +
      `font-style:${font?.italic ? 'italic' : 'normal'};text-align:${align};` +
      (o.colour ? `color:${o.colour};` : '');
    if (o.type === 'BlobFieldObject') {
      if (
        !contract.orderDocument?.images ||
        o.name !== 'Field22' ||
        o.dataSource !== '{IMAGE_DATA.TAG_IMAGE}'
      )
        return fail('unsupported-order-blob-field');
      const parentKey = row['SL_ORD_DETL.SR_NO'] ?? '';
      if (!options.orderImages || !Object.hasOwn(options.orderImages, parentKey))
        return fail(`missing-order-parent-image-state:${parentKey}`);
      const uri = orderReportImageUri(spec.report, options.orderImages[parentKey]!);
      return {
        html: uri
          ? `<img class="order-object order-image" data-object="${esc(o.name)}" data-field="${esc(o.dataSource)}" data-parent="${esc(parentKey)}" alt="${esc(row['@ItemName'] ?? 'Item image')}" src="${uri}" style="${style}object-fit:contain;">`
          : `<div class="order-object order-image-absent" data-parent="${esc(parentKey)}" style="${style}"></div>`,
        bottom: px(o.top) + height,
      };
    }
    if (o.type === 'LineObject' || o.type === 'BoxObject') {
      // G393: a line down or a box that ends in another section (EndSectionName) is drawn over the page once the
      // page's sections stand. Neither inflates the owning band, or the half-page advance voucher loses its space.
      if (
        o.endSection &&
        o.endSection !== section.name &&
        (o.type === 'BoxObject' || o.width === 0)
      )
        return { html: '', bottom: 0, span: o };
      return {
        html: `<div data-object="${esc(o.name)}" style="${style}${lineStyle(o)}"></div>`,
        bottom: 0,
      };
    }
    if (!['TextObject', 'FieldObject'].includes(o.type))
      return fail(`unsupported-visible-order-object:${o.type}`);
    return {
      html: `<div class="order-object" data-object="${esc(o.name)}" data-field="${esc(o.dataSource ?? '')}" style="${style}z-index:1;">${esc(value)}</div>`,
      bottom: px(o.top) + height,
    };
  };
  const band = (
    section: RptSection,
    row: ReportRow,
    subreport?: { name: string; left: number; width: number },
  ): Block | null => {
    if (section.suppressed || suppressOrderField(section.suppressWhen, row)) return null;
    const objects = section.objects.map((o) => object(o, row, section));
    const height = Math.max(px(section.height), ...objects.map((o) => o.bottom));
    const x = subreport ? px(subreport.left) : 0;
    const width = subreport ? px(subreport.width) : px(Number(spec.printOptions!.PageContentWidth));
    const inner = objects.map((o) => o.html).join('');
    return {
      height,
      parts: [
        {
          section: section.name,
          scope: subreport?.name ?? 'main',
          y: 0,
          x,
          spans: objects.flatMap((o) => (o.span ? [o.span] : [])),
        },
      ],
      html: (top) =>
        `<div class="order-band" data-section="${esc(section.name)}" data-kind="${esc(section.kind)}"${subreport ? ` data-subreport="${esc(subreport.name)}"` : ''} style="top:${top}px;left:${x}px;width:${width}px;height:${height}px;${section.background ? `background:${section.background};` : ''}">${inner}</div>`,
    };
  };
  const flow: Block[] = [];
  const atBottom: Block[] = [];
  let blocks = flow;
  const emit = (section: RptSection, row: ReportRow) => {
    if (section.suppressed || suppressOrderField(section.suppressWhen, row)) return;
    const sub = section.objects.find((o) => o.type === 'SubreportObject');
    if (sub) {
      if (section.objects.length !== 1 || sub.subreportName !== 'OrdRec')
        return fail('unsupported-order-subreport-placement');
      const childSpec = spec.subreports!.OrdRec!;
      const data = options.subreports!.OrdRec!;
      // The XML's independently linked voucher-level received-metal rows must never join to SR_NO.
      for (const childSection of childSpec.areas.flatMap((area) => area.sections)) {
        for (const childRow of childSection.kind === 'Detail' ? data.detailRows : [{}]) {
          const childBand = band(
            childSection,
            { ...data.header, ...childRow },
            {
              name: 'OrdRec',
              left: sub.left,
              width: sub.width,
            },
          );
          if (childBand) blocks.push(childBand);
        }
      }
    } else {
      const result = band(section, row);
      if (result) blocks.push(result);
    }
  };
  const grouped = options.parentChild;
  const groupNames = grouped
    ? [...grouped.parentSections, ...grouped.childSections, ...grouped.parentFooterSections]
    : [];
  if (spec.report !== 'OrderVch' && !grouped) return fail('missing-order-parent-child-bands');
  if (contract.orderDocument?.images) {
    if (!options.orderImages) return fail('missing-order-render-images');
    const parentKeys = new Set(grouped!.groups.map((group) => group.key));
    if (Object.keys(options.orderImages).some((key) => !parentKeys.has(key)))
      return fail('orphan-order-render-image');
  }
  for (const section of sections) {
    if (section.kind === 'PageHeader' || section.kind === 'PageFooter') continue;
    // G393: the xml's 'print at bottom of page' sections (the order's totals, Area8) stand at the foot of the
    // order's last page, directly above the page footer, in their own order.
    blocks = section.printAtBottom ? atBottom : flow;
    if (groupNames.includes(section.name)) {
      if (section.printAtBottom) return fail('unsupported-order-print-at-bottom-in-group');
      if (section.name !== groupNames[0]) continue;
      for (const group of grouped!.groups) {
        const start = blocks.length;
        for (const name of groupNames) {
          const groupSection = sections.find((s) => s.name === name)!;
          for (const row of grouped!.childSections.includes(name) ? group.children : [{}])
            emit(groupSection, { ...header, ...group.parent, ...row });
        }
        if (contract.orderDocument?.images) {
          // A photo and the line it belongs to must stay together. Oversized image groups are
          // refused by the page allocator rather than placing an unlabelled image on another page.
          const groupBlocks = blocks.splice(start);
          let offset = 0;
          const placed = groupBlocks.map((block) => {
            const at = offset;
            offset += block.height;
            return { block, at };
          });
          const height = offset;
          blocks.push({
            height,
            parts: placed.flatMap(({ block, at }) =>
              block.parts.map((part) => ({ ...part, y: part.y + at })),
            ),
            html: (top) =>
              `<div class="order-image-group" data-parent="${esc(group.key)}" style="top:${top}px;height:${height}px;">${placed.map(({ block, at }) => block.html(at)).join('')}</div>`,
          });
        }
      }
    } else emit(section, header);
  }
  const repeated = (kind: string) =>
    sections
      .filter((s) => s.kind === kind)
      .map((s) => band(s, header))
      .filter((b): b is Block => b != null);
  const pageHeader = repeated('PageHeader'),
    pageFooter = repeated('PageFooter');
  const margin = (edge: string) => px(Number(spec.printOptions![`margin${edge}`] ?? 0));
  const a4 = printerPaper(spec.printOptions!);
  const contentWidth = px(Number(spec.printOptions!.PageContentWidth));
  // G393: on the printer's A4 the page is A4's height less the xml's margins (the xml's own height is its US Letter
  // page), so the page footer and the 'print at bottom' totals stand at the foot of the A4 sheet.
  const contentHeight = a4
    ? Math.floor(a4.height - margin('Top') - margin('Bottom'))
    : px(Number(spec.printOptions!.PageContentHeight));
  const paperWidth = contentWidth + margin('Left') + margin('Right');
  const paperHeight = contentHeight + margin('Top') + margin('Bottom');
  // On A4 the xml's side margins may not fit beside the content (768 px in 794): the content stands in the middle.
  const a4Fit =
    a4 && paperWidth > a4.width
      ? `.order-page{width:${a4.size};padding-left:0;padding-right:0}.order-content{margin:0 auto}`
      : '';
  const total = (list: Block[]) => list.reduce((sum, b) => sum + b.height, 0);
  const headerHeight = total(pageHeader);
  const footerHeight = total(pageFooter);
  const footerTop = contentHeight - footerHeight;
  const capacity = footerTop - headerHeight;
  const bottomHeight = total(atBottom);
  if (bottomHeight > capacity) return fail('order-band-exceeds-page-capacity');
  const pages: Block[][] = [[]];
  let used = 0;
  for (const block of flow) {
    if (block.height > capacity) return fail('order-band-exceeds-page-capacity');
    if (used + block.height > capacity) {
      pages.push([]);
      used = 0;
    }
    pages.at(-1)!.push(block);
    used += block.height;
  }
  if (atBottom.length && used + bottomHeight > capacity) pages.push([]);

  /** Sections placed top-down on one page: each block's html at its y, and where each section stands. */
  interface Placed {
    part: Part;
    y: number;
    zone: 'header' | 'body' | 'footer';
  }
  const stack = (list: Block[], from: number, zone: Placed['zone'], placed: Placed[]) => {
    let y = from;
    const html = list
      .map((block) => {
        const top = y;
        y += block.height;
        placed.push(...block.parts.map((part) => ({ part, y: top + part.y, zone })));
        return block.html(zone === 'footer' ? top - footerTop : top);
      })
      .join('');
    return html;
  };
  const spanHtml = (o: RptObject, x: number, top: number, bottom: number) =>
    `<div class="order-span" data-object="${esc(o.name)}" style="left:${x + px(o.left)}px;top:${top}px;width:${o.type === 'BoxObject' ? px(o.width) : 0}px;height:${Math.max(0, bottom - top)}px;${lineStyle(o)}"></div>`;
  // A span whose end section is on a later page runs to the foot of the page's body and on from the top of the next.
  let carried: { o: RptObject; scope: string; x: number }[] = [];
  const renderPage = (rows: Block[], last: boolean) => {
    const placed: Placed[] = [];
    const head = stack(pageHeader, 0, 'header', placed);
    const body =
      stack(rows, headerHeight, 'body', placed) +
      (last ? stack(atBottom, footerTop - bottomHeight, 'body', placed) : '');
    const foot = stack(pageFooter, footerTop, 'footer', placed);
    const order = [...placed].sort((a, b) => a.y - b.y);
    const spans: string[] = [];
    const next: typeof carried = [];
    const end = (o: RptObject, scope: string, after: number) =>
      order.find(
        (p, index) => index > after && p.part.scope === scope && p.part.section === o.endSection,
      );
    const firstBody = order.findIndex((p) => p.zone !== 'header') - 1;
    for (const c of carried) {
      const found = end(c.o, c.scope, firstBody);
      spans.push(
        spanHtml(c.o, c.x, headerHeight, found ? found.y + px(c.o.bottom ?? 0) : footerTop),
      );
      if (!found) next.push(c);
    }
    order.forEach((p, index) => {
      for (const o of p.part.spans) {
        const found = end(o, p.part.scope, index);
        const top = p.y + px(o.top);
        spans.push(
          spanHtml(
            o,
            p.part.x,
            top,
            found ? found.y + px(o.bottom ?? 0) : p.zone === 'footer' ? contentHeight : footerTop,
          ),
        );
        if (!found && p.zone === 'body') next.push({ o, scope: p.part.scope, x: p.part.x });
      }
    });
    carried = next;
    return `<div class="order-header">${head}</div><main class="order-main">${body}</main><footer class="order-footer" style="top:${footerTop}px;height:${footerHeight}px;">${foot}</footer><div class="order-spans">${spans.join('')}</div>`;
  };
  // G394 (the Mac's mend, 1 Jan 2027): the page keeps its grey head row and blue pieces on paper when the clerk has
  // not ticked 'Background graphics' (print-color-adjust:exact).
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(spec.report)}</title><style>
    *{box-sizing:border-box}body{margin:0;background:#eee;color:#111}.order-page{background:white;margin:12px auto;padding:${margin('Top')}px ${margin('Right')}px ${margin('Bottom')}px ${margin('Left')}px;break-after:page;width:${paperWidth}px;-webkit-print-color-adjust:exact;print-color-adjust:exact}
    .order-content{position:relative;width:${contentWidth}px;height:${contentHeight}px;overflow:hidden}.order-header,.order-main,.order-spans{position:absolute;left:0;top:0;width:100%;height:100%}.order-spans{z-index:1}.order-footer{position:absolute;left:0;width:100%}.order-band,.order-image-group{position:absolute;left:0;width:100%}.order-band{break-inside:avoid}.order-span{position:absolute}.order-object{white-space:pre-wrap;overflow:hidden;line-height:1.2}
    .noprint{margin:12px auto;width:${contentWidth}px;font:13px Arial} @page{size:${a4 ? a4.page : `${paperWidth}px ${paperHeight}px`};margin:0}
    @media print{body{background:white}.order-page{margin:0}${a4Fit}.order-page:last-child{break-after:auto}.noprint{display:none}}
    </style></head><body><div class="noprint"><button onclick="window.print()">Print</button> ${esc(spec.report)}</div>${pages
      .map((rows, index) =>
        `<article class="order-page" data-page="${index + 1}"><div class="order-content">${renderPage(rows, index === pages.length - 1)}</div></article>`.replaceAll(
          '__ORDER_PAGE_NUMBER__',
          String(index + 1),
        ),
      )
      .join('')}</body></html>`;
}

/** A line's or box's border, in the xml's line colour; a box's fill. */
function lineStyle(o: RptObject): string {
  const colour = o.lineColour ?? '#333';
  if (o.type === 'BoxObject')
    return `border:1px solid ${colour};${o.fill ? `background:${o.fill};` : ''}`;
  return o.width === 0 ? `border-left:1px solid ${colour};` : `border-top:1px solid ${colour};`;
}
