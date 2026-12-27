#!/usr/bin/env python3
"""Build web/apps/api/src/modules/reports/rpAll/printForms.ts: the bands of the RP_ALL prints, read from the
extracted Crystal files (extraction_output/rpt_xml): where each heading, value and rule stands, its size and colour.

    python3 docs/tools/rpt_print_forms.py          # write the file
    python3 docs/tools/rpt_print_forms.py --check  # fail when the file is not what the sources give

SECTIONS says which Crystal section is which band of the web's layout (rpAll/*Layouts.ts); FIELDS which of its columns a
Crystal field is. A field without a column stops the script, so no printed value is lost without a word.
"""
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
XML = ROOT / 'extraction_output' / 'rpt_xml'
OUT = ROOT / 'web/apps/api/src/modules/reports/rpAll/printForms.ts'

# Bands: voucher / line / sub = a row of that level; rof = the bill's round-off, printed when it is not zero;
# vhead = the bill's first line, where its figures follow its items; g0, g1 = the header of that group level; f0, f1 = its footer; grand = the report footer.
BILL = {'Section12': 'g0', 'Section4': 'voucher', 'Section14': 'rof', 'Section5': 'line', 'Section6': 'sub', 'Section10': 'grand'}
ITEM = {'Section4': 'g0', 'Section5': 'g1', 'Section8': 'line', 'Section12': 'grand'}
PARTY = {'Section6': 'g0', 'Section5': 'g1', 'Section7': 'vhead', 'Section8': 'line', 'Section9': 'voucher',
         'Section12': 'f1', 'Section10': 'f0', 'Section11': 'grand'}
WH = {'Section12': 'g0', 'Section8': 'g2', 'Section6': 'g3', 'Section5': 'line', 'Section9': 'f2', 'Section13': 'f0'}
SECTIONS = {
    'SaleReport': BILL, 'SaleRtnReport': BILL, 'PurcReport': BILL,
    'SalesSumm': {'Section3': 'voucher', 'Section11': 'line', 'Section7': 'f0', 'Section8': 'grand'},
    'SalesRtnSumm': {'Section6': 'voucher', 'Section7': 'f0', 'Section8': 'grand'},
    'PurcSumm': {'Section6': 'voucher', 'Section7': 'f0', 'Section8': 'grand'},
    'SalesItem': ITEM, 'SalesRtnItem': ITEM, 'SalesGroupWise': ITEM, 'PurcGroupWise': ITEM,
    'EmpSaleReport': {'Section12': 'g0', 'Section4': 'voucher', 'Section6': 'sub', 'Section13': 'f0'},
    'SalesWithOrder': {'Section7': 'line', 'Section11': 'grand'},
    'WhSalesIsuRec': WH, 'WhSalesSumm': WH, 'LbrWorkRpt': WH,
    'WhSalesEmp': {'Section16': 'g1', 'Section6': 'g2', 'Section17': 'f1'},
    'CounterSale': {'Section5': 'g0', 'Section13': 'g1', 'Section7': 'line', 'Section11': 'grand'},
    'PurcItem': {'Section6': 'g0', 'Section7': 'g1', 'Section8': 'line', 'Section10': 'f0', 'Section11': 'grand'},
    'AcPurcRpt': PARTY, 'AcPurcSummRpt': {**PARTY, 'Section7': 'voucher'},
    'OrdDetlRpt': {'Section4': 'voucher', 'Section5': 'line', 'Section7': 'grand'},
    'OrdAdvRpt': {'Section4': 'g0', 'Section5': 'voucher'},
    'OrdAdvAdj': {'Section4': 'g0', 'Section7': 'grand'},
    'OrdAdjBillWise': {'Section4': 'g0', 'Section9': 'g1', 'Section5': 'line'},
    'OrdDetlPanding': {'Section4': 'voucher', 'Section5': 'line', 'Section7': 'grand'},
    'OrdDesignSumm': {'Section4': 'g0', 'Section5': 'line', 'Section7': 'grand'},
    'AprPartyWise': {'Section6': 'g0', 'Section7': 'g1', 'Section8': 'line', 'Section9': 'f1', 'Section10': 'f0'},
    # The tag footer is the printed line of these two; their detail section does not print (Q-appr-*-viewer-desk.png).
    'AprInOut': {'Section6': 'g0', 'Section12': 'g1', 'Section9': 'f3', 'Section10': 'f0', 'Section11': 'grand'},
    'AprPan': {'Section6': 'g0', 'Section15': 'g1', 'Section12': 'g2', 'Section9': 'f3', 'Section10': 'f0', 'Section11': 'grand'},
}

# A Crystal field (without its table) -> web columns; the renderer takes the first one its layout has.
# `@name` = the label of the group without its key, `@key` = the key, `@title` / `@company` / `@address` the heading.
FIELDS = {
    'CO_NAME': '@company', '@Company': '@company', '@CoAdd': '@address', '@co_add1': '@address', 'CO_ADD1': '@address',
    '@RptTitel': '@title',
    'VCH_DATE': 'vchDate', '@OpDate': 'vchDate', '@VchDate': 'vchDate', 'VCH_NO': 'vchNo', '@VchNo': 'vchNo',
    'AC_NAME': 'acName,partyName', 'CO_BOOK': 'coBook', 'BOOK_SNAME': 'bookSName', 'BOOK_NAME': 'bookName,bookParty',
    'BILL_NO': 'billNo', 'TAG_NO': 'tagNo', 'IT_CODE': 'itCode,itemCode', 'IT_NAME': 'itName,itemName', '@ItemName': 'itemName',
    'DESIGN_NO': 'designNo', '@Design': 'design', 'ITM_SIZE': 'itmSize', 'VCH_TYPE': 'vchType',
    'ITM_PCS': 'pcs', 'ITM_GWT': 'gwt,grossWt', 'ITM_NWT': 'nwt,netWt', '@NetWt': 'nwt,netWt', 'ITM_RATE': 'rate,itmRate',
    'ITM_AMT': 'itmAmtLine,itmAmt,itemAmount', 'LBR_RATE': 'lbrRate', 'LBR_AMT': 'lbrAmt,labourAmount',
    'OTH_AMT': 'othAmt,otherAmount', 'NET_AMT': 'lineNetAmt,netAmount,netAmt', 'ITM_MRP': 'mrp', '@ItmTotAmt': 'itmTotAmt',
    'ITM_TOUCH': 'touch', 'ITM_WEST_PRC': 'westPrc', 'ITM_FINE': 'fine', 'ROF_AMT': 'rofAmt',
    '@ItmAmt': 'itmAmt', '@DiscAmt': 'discAmt', '@TaxAmt': 'taxAmt', '@VchAmt': 'vchAmt',
    '#RTotal2': 'itmAmt', '#RTotal3': 'discAmt', '#RTotal0': 'lbrAmt', '#TotTaxAmt': 'taxAmt', '#TotBillAmt': 'vchAmt',
    '#TotPcs': 'pcs', '#GrossWt': 'gwt', '#NetWt': 'nwt',
    'AC_CITY': 'city', 'AC_MOBILE': 'mobile', 'AC_PANNO': 'panNo', 'AC_GSTNO': 'gstNo', 'CGST_TAX': 'cgstTax',
    'SGST_TAX': 'sgstTax', 'TOT_AMT': 'totAmt', '@CSH_AMT': 'cashAmt', '@Crd_amt': 'chqAmt', '@Card_amt': 'cardAmt',
    '@Advance': 'advAmt', 'OLD_GL_AMT': 'oldGlAmt', 'OLD_SL_AMT': 'oldSlAmt', 'KASAR_AMT': 'kasarAmt', 'BILL_OS': 'billOs',
    'RTN_TOT_AMT': 'rtnTotAmt', 'RTN_KASAR_AMT': 'rtnKasarAmt', 'RTN_BILL_OS': 'rtnBillOs',
    'CASH_AMT': 'cashAmt', 'CARD_AMT': 'cardAmt', 'CHQ_AMT': 'chqAmt', 'ADV_AMT': 'advAmt', 'DEL_DATE': 'delDate',
    '@RateFix': 'rateFix', 'OLD_GL': 'oldGl', '@LbrOthAmt': 'lbrOth',
    '@ItemType': '@name', '@Issue_Rec_Type': '@name', '@InOutName': '@name', '@InOutType': '@name', '@EmpName': '@name',
    'PR_NAME': '@name', 'GR_NAME': '@name', 'EMP_CODE': '@key', 'EMP_NAME': '@name', 'TABLE_NAME': '@name',
    '@VchGroup': '@name', '@OrdAmt': 'plusAmt', '@OrdAdjAmt': 'minusAmt', '@BalAmt': 'balAmt', '@AdjAmt': 'adjAmt',
    '@PandingTot': 'pendingAmt', '@AcName': 'billParty', '@ItemAmt': 'itemAmt', '@NetAmt': 'netAmt,lineNetAmt',
    '@TagPcs': 'pcs', '@TagGwt': 'grossWt', '@TagNwt': 'netWt', '@TagOth': 'otherAmount', '@OutPcs': 'outPcs',
    '@InPcs': 'inPcs', '@PanPcs': 'pendingPcs', '@Pcs': 'pcs', '@Grwt': 'gwt', '@Finewt': 'fine', '@OtherTot': 'lbrOth',
    'ORD_NO': 'ordNo', 'ORD_YRCD': 'ordYrcd', 'ORD_DBCD': 'ordDbcd',
    'IT_PCS': 'subPcs', 'IT_GWT': 'subGwt', 'IT_RATE': 'subRate', 'IT_NET_AMT': 'subNetAmt',
}
# Where one name means another column in one band of one layout.
PARTY_VOUCHER = {'BOOK_NAME': 'bookParty', 'ITM_PCS': 'vPcs', 'ITM_GWT': 'vGwt', 'ITM_NWT': 'vNwt', 'ITM_FINE': 'vFine',
                 '@LbrOthAmt': 'vLbrOth'}
OVERRIDES = {
    ('EmpSaleReport', 'f0'): {'#RTotal3': 'totAmt', '#RTotal2': 'kasarAmt', '#RTotal1': 'vchAmt'},
    ('SalesSumm', None): {'NET_AMT': 'netAmt', 'AC_NAME': 'partyName'},
    ('SalesRtnSumm', None): {'@CSH_AMT': 'rtnCashAmt', '@Card_amt': 'rtnCardAmt', '@Crd_amt': 'rtnChqAmt'},
    ('PurcSumm', None): {'@Crd_amt': 'creditAmt'},
    ('PurcItem', 'g0'): {'BOOK_NAME': '@name'}, ('PurcItem', 'f0'): {'BOOK_NAME': '@name'},
    ('PurcItem', 'g1'): {'IT_CODE': '@key', 'IT_NAME': '@name'},
    ('AcPurcRpt', 'vhead'): PARTY_VOUCHER, ('AcPurcRpt', 'voucher'): PARTY_VOUCHER, ('AcPurcSummRpt', 'voucher'): PARTY_VOUCHER,
    ('OrdAdjBillWise', 'line'): {'CO_BOOK': 'adjBook', 'VCH_NO': 'adjVchNo', 'VCH_DATE': 'adjVchDate', 'TOT_AMT': 'billTotAmt'},
    ('OrdAdjBillWise', 'g1'): {'VCH_NO': '@key', 'VCH_DATE': '@name'},
}
for name in SECTIONS:
    for band in ('g0', 'g1', 'g2', 'g3'):
        given = OVERRIDES.setdefault((name, band), {})
        if name not in ('OrdAdvAdj',) and not (name == 'WhSalesEmp' and band == 'g2'):
            given.setdefault('AC_NAME', '@name')
    if SECTIONS[name] is BILL:
        OVERRIDES[(name, 'g0')].update({'CO_BOOK': '@key', 'BOOK_NAME': '@name'})
        OVERRIDES[(name, 'sub')] = {'IT_NAME': 'subItName'}

ALIGN = {'LeftAlign': 'l', 'RightAlign': 'r', 'HorizontalCenterAlign': 'c'}


def column(name, band, source):
    m = re.search(r'\{(?:[A-Z_0-9]+\.)?([#@]?\w+)\}', source)
    if not m:
        raise SystemExit(f'{name} {band}: no field in {source!r}')
    field = m.group(1)
    for scope in ((name, band), (name, None)):
        if field in OVERRIDES.get(scope, {}):
            return OVERRIDES[scope][field]
    if field not in FIELDS:
        raise SystemExit(f'{name} {band}: no column for {source!r}')
    return FIELDS[field]


def colour(e, tag='Color'):
    c = e.find(tag)
    rgb = ''.join(f'{int(c.get(k)):02x}' for k in 'RGB')
    return '' if rgb == '000000' else rgb


def section(name, band, s, top=0):
    """`T` text and `F` field: x y width size bold align colour content; `L` rule: x y width colour."""
    rows = []
    for e in s.iter():
        if e.tag not in ('TextObject', 'FieldObject', 'LineObject'):
            continue
        fmt = e.find('ObjectFormat')
        if fmt is not None and fmt.get('EnableSuppress') == 'True':
            continue
        x, y, w = int(e.get('Left')), int(e.get('Top')) + top, int(e.get('Width'))
        if e.tag == 'LineObject':
            if w > 0:
                rows.append((y, x, f"L|{x}|{y}|{w}|{colour(e, 'LineColor')}"))
            continue
        source = e.get('DataSource') or ''
        if source.startswith('GroupName'):
            continue  # it repeats the day the lines print
        page = 'CurPag' in source or source == 'PageNumber'
        content = '@page' if page else column(name, band, source) if e.tag == 'FieldObject' else (e.findtext('Text') or '').strip().split('\n')[0]
        if not content:
            continue
        font = e.find('Font')
        align = ALIGN.get(fmt.get('HorizontalAlignment') if fmt is not None else '', 'd')
        rows.append((y, x, '|'.join(map(str, (
            'F' if e.tag == 'FieldObject' else 'T', x, y, w, f"{float(font.get('SizeinPoints')):g}",
            'b' if font.get('Bold') == 'True' else '', align, colour(e), content)))))
    return [r for _, _, r in sorted(rows)]


def form(name):
    root = ET.parse(XML / f'{name}.xml').getroot()
    options = root.find('.//PrintOptions')
    bands, top, head, pages, depth = {}, 0, [], [], -1
    known = SECTIONS[name]
    for area in root.iter('Area'):
        if area.get('Kind') == 'GroupHeader':
            depth += 1
            formats = [area.find('AreaFormat')] + [s.find('SectionFormat') for s in area.iter('Section')]
            if any(f is not None and f.get('EnableNewPageBefore') == 'True' for f in formats):
                pages.append(depth)
        for s in area.iter('Section'):
            fmt = s.find('SectionFormat')
            if area.get('Kind') == 'PageHeader' and fmt.get('EnableSuppress') != 'True':
                head += section(name, 'head', s, top)
                top += int(s.get('Height'))
            elif s.get('Name') in known:
                bands[known[s.get('Name')]] = (int(s.get('Height')), section(name, known[s.get('Name')], s))
    missing = set(known.values()) - set(bands) - {'rof'}
    if missing:
        raise SystemExit(f'{name}: no section for {missing}')
    return int(options.get('PageContentWidth')), options.get('PaperOrientation') == 'Landscape', {'head': (top, head), **bands}, pages


def render():
    out = ['// Written by docs/tools/rpt_print_forms.py from extraction_output/rpt_xml. Do not edit by hand.', '',
           '/** One band: its height and its items (T text, F field, L rule), all in twips (1/20 pt); see printHtml.ts. */',
           'export type PrintBand = readonly [height: number, ...items: string[]];', '',
           'export interface PrintForm {', '  width: number;', '  landscape: boolean;',
           '  /** The groups (by depth) that each start on a new page: EnableNewPageBefore of the group header. */',
           '  newPage?: readonly number[];',
           '  bands: Readonly<Record<string, PrintBand>>;', '}', '',
           '// prettier-ignore', 'export const PRINT_FORMS: Readonly<Record<string, PrintForm>> = {']
    for name in SECTIONS:
        width, landscape, bands, pages = form(name)
        out.append(f"  {name}: {{ width: {width}, landscape: {str(landscape).lower()},{f' newPage: {pages},' if pages else ''} bands: {{")
        for band, (height, items) in bands.items():
            quoted = ', '.join("'" + i.replace('\\', '\\\\').replace("'", "\\'") + "'" for i in items)
            out.append(f"    {band}: [{height}{', ' if quoted else ''}{quoted}],")
        out.append('  } },')
    return '\n'.join(out + ['};', ''])


if __name__ == '__main__':
    text = render()
    if '--check' in sys.argv:
        if not OUT.exists() or OUT.read_text(encoding='utf-8') != text:
            raise SystemExit('printForms.ts is not what the Crystal files give: run docs/tools/rpt_print_forms.py')
    else:
        OUT.write_text(text, encoding='utf-8')
        print(f'{len(SECTIONS)} forms, {len(text)} characters')
