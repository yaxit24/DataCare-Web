import { describe, expect, it } from 'vitest';
import { loadReportSpec, renderReportLayout } from '../src/modules/reports/reportEngine.js';
import { printerPaper } from '../src/modules/reports/orderReportLayout.js';
import {
  resolveReportBinding,
  type ReportRow,
} from '../src/modules/reports/reportBindingContract.js';
import {
  completeOrderFields,
  orderFormulaValues,
  orderParentFormulaValues,
  orderWholeAmountWords,
  sumReportValues,
  suppressOrderField,
} from '../src/modules/reports/orderReportValues.js';

const prepare = (name = 'TourOrdVch', count = 2, overrides: ReportRow = {}) => {
  const spec = loadReportSpec(name)!;
  const contract = resolveReportBinding(spec);
  const parents = Array.from({ length: name === 'OrderVch' ? 0 : count }, (_, index) =>
    orderParentFormulaValues(spec, {
      'SL_ORD_DETL.SR_NO': String(index + 1),
      'SL_ORD_DETL.TAG_NO': index ? '' : 'TAG-001',
      'SL_ORD_DETL.DESIGN_NO': `DESIGN-${index}`,
      'ITEM_MAST.IT_NAME': `Parent ${index}`,
      'SL_ORD_DETL.ITM_GWT': index ? '2.2' : '1.1',
      'SL_ORD_DETL.NET_AMT': index ? '975.31' : '0',
      'SL_ORD_DETL.ITM_REMARK': index ? 'Keep clasp wide' : '',
    }),
  );
  const received = [
    {
      'SL_PR_DETL.IT_DESC': 'Received gold',
      'SL_PR_DETL.ITM_PCS': '2',
      'SL_PR_DETL.ITM_NWT': '1.1',
    },
    {
      'SL_PR_DETL.IT_DESC': 'Received silver',
      'SL_PR_DETL.ITM_PCS': '3',
      'SL_PR_DETL.ITM_NWT': '2.2',
    },
  ];
  const header = orderFormulaValues(
    spec,
    completeOrderFields(spec, {
      'SL_ORD_DATA.CO_YEAR': '2026-2027',
      'SL_ORD_DATA.CO_BOOK': 'Z09',
      'SL_ORD_DATA.VCH_NO': '00001',
      'SL_ORD_DATA.AC_NAME': 'Customer <one>',
      'SL_ORD_DATA.AC_CODE': 'PARTY',
      'SL_ORD_DATA.VCH_DATE': '2026-04-03',
      'SL_ORD_DATA.DEL_DATE': '2026-04-09',
      'SL_ORD_DATA.TOT_AMT': '1200',
      'SL_ORD_DATA.ADV_AMT': '105',
      'SL_ORD_DATA.CASH_AMT': '105',
      'SL_ORD_DATA.TAX_PRC': '3',
      'SL_ORD_DATA.TAX_AMT': '0',
      'CO_MAST.CO_NAME': 'Company',
      'CO_MAST.REP_ADD_TYPE': 'L',
      'LOCT_MAST.LC_NAME': 'Branch <name>',
      'LOCT_MAST.LC_CITY': 'Branch city',
      'LOCT_MAST.LC_MOBILE': '12345',
      'LOCT_MAST.LC_PHONE': '67890',
      ...overrides,
    }),
    parents,
    received,
    { opening: '-100.25', closing: '4.75' },
    'CUSTOMER',
  );
  return {
    spec,
    header,
    detailRows: parents,
    ...(contract.child
      ? {
          parentChild: {
            parentSections: contract.parentSections!,
            childSections: contract.childSections!,
            parentFooterSections: contract.parentFooterSections!,
            groups: parents.map((parent, index) => ({
              key: String(index + 1),
              parent,
              children:
                index === 0
                  ? [
                      {
                        'ITEM_MAST_IDTL.IT_NAME': 'Ruby component',
                        'SL_ORD_IDTL.IT_PCS': '1',
                        'SL_ORD_IDTL.IT_GWT': '0.101',
                      },
                      {
                        'ITEM_MAST_IDTL.IT_NAME': 'Diamond component',
                        'SL_ORD_IDTL.IT_PCS': '2',
                        'SL_ORD_IDTL.IT_GWT': '0',
                      },
                    ]
                  : [],
            })),
          },
        }
      : {}),
    subreports: {
      OrdRec: {
        detailRows: received,
        header: {
          ...completeOrderFields(spec.subreports!.OrdRec!, {}),
          'Sum ({SL_PR_DETL.ITM_PCS})': '5',
          'Sum ({SL_PR_DETL.ITM_NWT})': '3.3',
        },
      },
    },
  };
};

describe('recovered order document contract', () => {
  it.each([
    ['OrderVch', 58],
    ['OrderBill', 93],
    ['TourOrdVch', 92],
  ])('preserves %s main report and independent OrdRec', (name, objects) => {
    const spec = loadReportSpec(String(name))!;
    expect(spec.objectCount).toBe(objects);
    expect(spec.areas.some((area) => area.kind === 'PageHeader')).toBe(true);
    expect(spec.subreports?.OrdRec?.areas.some((area) => area.kind === 'Detail')).toBe(true);
    expect(spec.formulas.find((formula) => formula.name === 'CoCity')!.text).toContain(
      '{CO_MAST.CO_PHONE}',
    );
  });

  // Win(2): the pieces of a stone stood under Size. Its box starts there (left 4650) and ends with the Pcs column (5520),
  // and a DefaultAlign number stands at the right edge of its box.
  it.each(['OrderBill', 'TourOrdVch'])(
    'sets the numbers of %s to the right of their box',
    (name) => {
      const data = prepare(name);
      const html = renderReportLayout(data.spec, data);
      const aligns = (field: string) => [
        ...new Set(
          [...html.matchAll(/data-field="([^"]*)" style="([^"]*)"/g)]
            .filter((m) => m[1] === field)
            .map((m) => /text-align:(\w+)/.exec(m[2]!)![1]),
        ),
      ];
      expect(aligns('{SL_ORD_IDTL.IT_PCS}')).toEqual(['right']);
      expect(aligns('{SL_ORD_DETL.ITM_PCS}')).toEqual(['right']);
      expect(aligns('{SL_PR_DETL.ITM_NWT}')).toEqual(['right']);
      expect(aligns('{SL_ORD_DETL.ITM_SIZE}')).toEqual(['left']);
      expect(aligns('{ITEM_MAST_IDTL.IT_NAME}')).toEqual(['left']);
    },
  );

  it.each(['OrderVch', 'OrderBill', 'TourOrdVch'])(
    'renders %s with real main fields, received rows and source formulas',
    (name) => {
      const data = prepare(name);
      const html = renderReportLayout(data.spec, data);
      expect(html).toContain('Customer &lt;one&gt;');
      expect(html).toContain('Branch &lt;name&gt;');
      expect(html).toContain('Branch city   Mo : 12345  Ph : 67890');
      expect(html).toContain('CUSTOMER COPY');
      expect(html).toContain(name === 'OrderVch' ? 'ONE HUNDRED FIVE' : 'ONE THOUSAND TWO HUNDRED');
      expect(html.match(/>Received gold</g)).toHaveLength(1);
      expect(html.match(/>Received silver</g)).toHaveLength(1);
      expect(html).toContain('data-field="Sum ({SL_PR_DETL.ITM_NWT})"');
      expect(html.replace(/<[^>]+>/g, '')).not.toMatch(/\[IT_|ToWords|PageNumber|undefined/);
    },
  );

  it('renders distinct children between their parent and footer without duplicating parent totals', () => {
    const data = prepare();
    const html = renderReportLayout(data.spec, data);
    expect(html.indexOf('TAG-001 - Parent 0')).toBeLessThan(html.indexOf('Ruby component'));
    expect(html.indexOf('Diamond component')).toBeLessThan(
      html.indexOf('Parent 1 Dsgn : DESIGN-1'),
    );
    expect(html.match(/>975\.31</g)).toHaveLength(1);
    expect(data.header['#RTotal0']).toBe('3.3');
    expect(html).not.toContain('data-section="Section17"');
    expect(html).not.toContain('Tax :'); // zero-tax sections are suppressed, including their labels.
    expect(html.match(/data-kind="Detail"/g)).toHaveLength(4); // 2 components + 2 received-metal rows.
  });

  it.each([
    ['OrderBill', 'Parent 0 Dsgn : DESIGN-0', 'TAG-001 - Parent 0'],
    ['TourOrdVch', 'TAG-001 - Parent 0', 'Parent 0 Dsgn : DESIGN-0'],
  ])(
    'prints %s source item-name formula when both tag and design are present',
    (name, expected, absent) => {
      const data = prepare(name);
      expect(data.detailRows[0]?.['SL_ORD_DETL.TAG_NO']).toBe('TAG-001');
      expect(data.detailRows[0]?.['SL_ORD_DETL.DESIGN_NO']).toBe('DESIGN-0');
      expect(data.detailRows[0]?.['@ItemName']).toBe(expected);
      const html = renderReportLayout(data.spec, data);
      expect(html).toContain(`>${expected}</div>`);
      expect(html).not.toContain(`>${absent}</div>`);
      expect(html).toContain('>Parent 1 Dsgn : DESIGN-1</div>');
    },
  );

  it('retains NULL/zero distinction and suppresses walk-in ledger fields exactly where the XML does', () => {
    const data = prepare('OrderBill', 2, { 'SL_ORD_DATA.AC_CODE': '00020' });
    const html = renderReportLayout(data.spec, data);
    expect(html).not.toContain('Ledger Opening Bal');
    expect(html).not.toContain('>-100.25<');
    expect(html).toMatch(/data-field="\{SL_ORD_DETL.NET_AMT\}"[^>]*>0\.00</);
    expect(completeOrderFields(data.spec, {})['SL_ORD_DETL.NET_AMT']).toBe('');
  });

  it('paginates long documents with sequential page numbers and each line/component appearing once', () => {
    const data = prepare('TourOrdVch', 60);
    const html = renderReportLayout(data.spec, data);
    const pages = [...html.matchAll(/<article class="order-page" data-page="(\d+)"/g)].map(
      (match) => Number(match[1]),
    );
    expect(pages.length).toBeGreaterThan(2);
    expect(pages).toEqual(Array.from({ length: pages.length }, (_, index) => index + 1));
    for (let index = 0; index < 60; index++) {
      expect(
        html.match(
          new RegExp(
            index ? `>Parent ${index} Dsgn : DESIGN-${index}<` : '>TAG-001 - Parent 0<',
            'g',
          ),
        ),
      ).toHaveLength(1);
    }
    expect(html.match(/>Ruby component</g)).toHaveLength(1);
    expect(html).not.toContain('__ORDER_PAGE_NUMBER__');
  });

  it('fails explicitly if a recovered template changes or a required dataset/field is absent', () => {
    const data = prepare();
    const changed = structuredClone(data.spec);
    changed.formulas[0]!.text += ' + 123';
    expect(() => resolveReportBinding(changed)).toThrow('altered-order-report-spec');
    expect(() => renderReportLayout(data.spec, { header: data.header })).toThrow(
      'missing-order-render-datasets',
    );
    delete data.header['@CoCity'];
    expect(() => renderReportLayout(data.spec, data)).toThrow('missing-order-field:{@CoCity}');
  });

  it('uses decimal sums and whole-number words rather than floating-point or rupees/paise formatting', () => {
    expect(sumReportValues([{ x: '0.1' }, { x: '0.2' }, { x: '' }], 'x')).toBe('0.3');
    expect(orderWholeAmountWords('125.5')).toBe('ONE HUNDRED TWENTY-SIX');
    expect(orderWholeAmountWords('-1.5')).toBe('MINUS TWO');
    expect(orderWholeAmountWords('0')).toBe('ZERO');
    expect(suppressOrderField("{x} = ''", { x: '' })).toBe(true);
    expect(suppressOrderField('{x} = 0', { x: '0.00' })).toBe(true);
    expect(() => suppressOrderField('anything unknown', {})).toThrow(
      'Unsupported order suppression',
    );
  });

  // U500: DefaultPaperSize is the printer's own paper (A4 in India), not the xml's US Letter 816 x 1056 px page.
  it.each(['OrderVch', 'OrderBill', 'TourOrdVch', 'OrdVchImg', 'TourOrdImg'])(
    '%s says DefaultPaperSize, portrait',
    (name) => {
      const spec = loadReportSpec(name)!;
      expect(spec.source?.kind).toBe('order-xml-v1');
      expect(spec.printOptions).toMatchObject({
        PaperSize: 'DefaultPaperSize',
        PaperOrientation: 'Portrait',
      });
    },
  );

  it.each(['OrderVch', 'OrderBill', 'TourOrdVch'])('prints %s on an A4 sheet', (name) => {
    const data = prepare(name);
    const html = renderReportLayout(data.spec, data);
    expect(html).toContain('@page{size:A4;margin:0}');
    expect(html).not.toContain('816px 1056px');
    expect(html).toContain(
      '.order-page{width:210mm;padding-left:0;padding-right:0}.order-content{margin:0 auto}',
    );
  });

  it('keeps a landscape DefaultPaperSize file landscape, and a named paper its xml page', () => {
    const options = loadReportSpec('OrderBill')!.printOptions!;
    expect(printerPaper(options)).toMatchObject({ page: 'A4', size: '210mm' });
    expect(printerPaper({ ...options, PaperOrientation: 'Landscape' })).toMatchObject({
      page: 'A4 landscape',
      size: '297mm',
    });
    expect(printerPaper({ ...options, PaperSize: 'PaperLetter' })).toBeUndefined();
    expect(printerPaper({ ...options, PaperSize: 'PaperA4' })).toBeUndefined();
  });

  // G393 (decided by the Mac, 1 Jan 2027): the xml's 'print at bottom of page', its lines that end in another
  // section and its colours.
  const bands = (page: string) =>
    [
      ...page.matchAll(
        /<div class="order-band" data-section="(\w+)" data-kind="(\w+)"(?: data-subreport="\w+")? style="top:([\d.]+)px;left:[\d.]+px;width:[\d.]+px;height:([\d.]+)px;/g,
      ),
    ].map((m) => ({ section: m[1]!, kind: m[2]!, top: Number(m[3]), height: Number(m[4]) }));
  const footerTop = (page: string) =>
    Number(/<footer class="order-footer" style="top:([\d.]+)px/.exec(page)![1]);
  const span = (page: string, name: string) => {
    const m = new RegExp(
      `class="order-span" data-object="${name}" style="left:([\\d.]+)px;top:([\\d.]+)px;width:[\\d.]+px;height:([\\d.]+)px;`,
    ).exec(page)!;
    return { left: Number(m[1]), top: Number(m[2]), bottom: Number(m[2]) + Number(m[3]) };
  };
  const pagesOf = (html: string) => html.split('<article class="order-page"').slice(1);

  it.each(['OrderBill', 'OrderVch', 'TourOrdVch', 'OrdVchImg', 'TourOrdImg'])(
    '%s reads print at bottom of page, ending spans and colours from its xml',
    (name) => {
      const spec = loadReportSpec(name)!;
      const sections = spec.areas.flatMap((area) => area.sections);
      expect(sections.filter((s) => s.printAtBottom).map((s) => s.name)).toEqual(
        name === 'OrderVch'
          ? ['Section7', 'Section23', 'Section20', 'Section21', 'Section22']
          : [
              'Section7',
              'Section18',
              'Section19',
              'Section23',
              'Section20',
              'Section21',
              'Section22',
            ],
      );
      const frame = sections[1]!.objects.find((o) => o.name === 'Line20')!;
      expect(frame).toMatchObject({ endSection: 'Section2', bottom: 735, top: 375 });
      const rupees = sections
        .find((s) => s.name === 'Section2')!
        .objects.find((o) => o.name === 'Text20')!;
      if (name !== 'TourOrdImg') expect(rupees.colour).toBe('#000080');
      if (name !== 'OrderVch') {
        expect(sections[1]!.objects.find((o) => o.name === 'Box2')!.fill).toBe('#c0c0c0');
        expect(sections[1]!.objects.find((o) => o.name === 'Line7')).toMatchObject({
          endSection: 'Section7',
          bottom: 15,
        });
      }
    },
  );

  it.each(['OrderBill', 'TourOrdVch'])(
    '%s stands its totals at the foot of the page, above the page footer',
    (name) => {
      const data = prepare(name, 1);
      const [page] = pagesOf(renderReportLayout(data.spec, data));
      const all = bands(page!);
      const totals = all.find((b) => b.section === 'Section7')!;
      const cash = all.find((b) => b.section === 'Section20')!;
      const item = all.filter((b) => b.section === 'Section10').at(-1)!;
      // Net Amount, then the received-metal sub-report, then Cash Amount, the last band of the group footer.
      expect(cash.top + cash.height).toBeCloseTo(footerTop(page!), 3);
      expect(totals.top).toBeGreaterThan(item.top + item.height + 400);
      // On A4 the page footer stands at the foot of the A4 sheet: 1122 px less the 24 px margins.
      const footer = all.filter((b) => b.kind === 'PageFooter');
      expect(footerTop(page!) + footer.reduce((sum, b) => sum + b.height, 0)).toBe(1074);
    },
  );

  it('ends each spanning line in the section its xml names, whatever stands between', () => {
    const data = prepare('OrderBill', 1);
    const [page] = pagesOf(renderReportLayout(data.spec, data));
    const all = bands(page!);
    const totals = all.find((b) => b.section === 'Section7')!;
    // Item columns: from the head row (2775 twips) down to 15 twips into the Net Amount band, and no further.
    for (const name of ['Line7', 'Line12', 'Line6', 'Line8', 'Line9', 'Line14']) {
      expect(span(page!, name).top).toBe(185);
      expect(span(page!, name).bottom).toBeCloseTo(totals.top + 1, 3);
    }
    // Lbr Rate and Net Amount columns run on through the totals to the page footer; the frame to below Delevery.
    expect(span(page!, 'Line13').bottom).toBeCloseTo(footerTop(page!), 3);
    expect(span(page!, 'Line15').bottom).toBeCloseTo(footerTop(page!), 3);
    expect(span(page!, 'Line20').top).toBe(25);
    expect(span(page!, 'Line20').bottom).toBeCloseTo(footerTop(page!) + 49, 3);
    expect(span(page!, 'Line18').bottom).toBeCloseTo(footerTop(page!) + 49, 3);
    expect(page).not.toMatch(/data-object="Line7"[^>]*height:228px/); // the old 3420-twip stub
  });

  it('runs the item columns to the foot of the first page when the totals go to the next', () => {
    const data = prepare('OrderBill', 40);
    const pages = pagesOf(renderReportLayout(data.spec, data));
    expect(pages.length).toBeGreaterThan(1);
    expect(bands(pages[0]!).some((b) => b.section === 'Section7')).toBe(false);
    expect(span(pages[0]!, 'Line7').bottom).toBeCloseTo(footerTop(pages[0]!), 3);
    const last = pages.at(-1)!;
    const totals = bands(last).find((b) => b.section === 'Section7')!;
    expect(span(last, 'Line7').bottom).toBeCloseTo(totals.top + 1, 3);
    expect(bands(last).filter((b) => b.section === 'Section7')).toHaveLength(1);
  });

  it('prints the grey head row and the blue captions and balances of the xml', () => {
    const data = prepare('OrderBill', 1);
    const html = renderReportLayout(data.spec, data);
    expect(html).toMatch(/data-object="Box2"[^>]*background:#c0c0c0/);
    expect(html).toMatch(/data-object="Text13"[^>]*color:#000080/); // Net Amount :
    expect(html).toMatch(/data-object="Text20"[^>]*color:#000080/); // Rupees :
    expect(html).toMatch(/data-object="Text31"[^>]*color:#0000ff/); // Ledger Opening Bal :
    expect(html).toMatch(/data-object="Field20"[^>]*color:#0000ff/);
    expect(html).toMatch(/data-object="Line16"[^>]*border-top:1px solid #808080/);
    expect(html).toMatch(/data-object="Text6"[^>]*z-index:1/); // Item Name stands on the grey box
  });

  it('prints the grey head row without "Background graphics": print-color-adjust exact on the page (G394 mend)', () => {
    // One page template for all five order layouts; the image ones need their pictures bound.
    for (const name of ['OrderBill', 'OrderVch', 'TourOrdVch']) {
      const data = prepare(name, 1);
      expect(renderReportLayout(data.spec, data)).toMatch(
        /\.order-page\{[^}]*-webkit-print-color-adjust:exact;print-color-adjust:exact/,
      );
    }
  });

  it('keeps an explicitly unbound preview available and rejects inherited copy names', () => {
    const spec = loadReportSpec('OrderVch')!;
    expect(renderReportLayout(spec, {})).toContain('data placeholder');
    expect(() =>
      orderFormulaValues(spec, {}, [], [], { opening: '0', closing: '0' }, 'toString' as never),
    ).toThrow('invalid-order-copy');
    const zero = orderFormulaValues(spec, completeOrderFields(spec, {}), [], [], {
      opening: '0',
      closing: '0',
    });
    expect(zero['@OpAmtCrDr']).toBe('Dr');
    expect(zero['@ClAmtCrDr']).toBe('Dr'); // XML is `if amount > 0 then Cr else Dr`, including zero.
  });
});
