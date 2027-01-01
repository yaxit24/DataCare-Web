#!/usr/bin/env python3
"""Build web/apps/api/src/modules/reports/rpAll/printForms.ts and listForms.ts: the bands of the RP_ALL and the list prints,
read from the extracted Crystal files (extraction_output/rpt_xml, number formats from extraction_output/rpt_formats.json): where each heading, value and rule stands, its size and colour.

    python3 docs/tools/rpt_print_forms.py          # write the file
    python3 docs/tools/rpt_print_forms.py --check  # fail when the file is not what the sources give

SECTIONS says which Crystal section is which band of the web's layout (rpAll/*Layouts.ts); FIELDS which of its columns a
Crystal field is. A field without a column stops the script, so no printed value is lost without a word.
"""
import json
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
    # Section6, the stones, is hidden for drill-down (U443).
    'EmpSaleReport': {'Section12': 'g0', 'Section4': 'voucher', 'Section13': 'f0'},
    'SalesWithOrder': {'Section7': 'line', 'Section11': 'grand'},
    'WhSalesIsuRec': WH, 'WhSalesSumm': WH, 'LbrWorkRpt': WH,
    'WhSalesEmp': {'Section16': 'g1', 'Section6': 'g2', 'Section17': 'f1'},
    'CounterSale': {'Section5': 'g0', 'Section13': 'g1', 'Section7': 'line', 'Section11': 'grand'},
    'PurcItem': {'Section6': 'g0', 'Section7': 'g1', 'Section8': 'line', 'Section10': 'f0', 'Section11': 'grand'},
    # AcPurcSummRpt hides Section8, the lines, for drill-down (U442); its voucher line is Section7, Section9 is suppressed (U473).
    'AcPurcRpt': PARTY,
    'AcPurcSummRpt': {**{k: v for k, v in PARTY.items() if v not in ('line', 'voucher')}, 'Section7': 'voucher'},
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

# The list prints outside RP_ALL (listForms.ts). `FIELD@x` tells two copies of one field in a band apart by their place.
STOCK = {'Section4': 'main', 'Section5': 'group', 'Section8': 'line', 'Section17': 'linePiece', 'Section9': 'groupTotal',
         'Section11': 'mainTotal', 'Section18': 'mainTotalPiece', 'Section12': 'end'}
WH_PARTY = {'Section6': 'party', 'Section7': 'voucher', 'Section8': 'line', 'Section9': 'voucherTotal',
            'Section10': 'partyTotal', 'Section11': 'grand'}
LISTS = {
    'AcSummLdr': {'Section4': 'group', 'Section6': 'line', 'Section8': 'groupTotal', 'Section9': 'grand'},
    'AcLedger': {'Section5': 'account', 'Section4': 'opening', 'Section6': 'line', 'Section8': 'desc', 'Section7': 'total',
                 'Section10': 'closing'},
    'TagHuIdRpt': {'Section4': 'product', 'Section5': 'group', 'Section8': 'line', 'Section11': 'groupTotal',
                   'Section13': 'productTotal', 'Section14': 'grand'},
    'TagStkRpt': {'Section4': 'product', 'Section5': 'group', 'Section8': 'line', 'Section11': 'groupTotal',
                  'Section13': 'productTotal', 'Section14': 'grand'},
    'TagItmSumm': {'Section5': 'group', 'Section8': 'line', 'Section14': 'grand'},
    'ItemStkRpt': STOCK,
    'GroupStkRpt': {k: v for k, v in STOCK.items() if k not in ('Section5', 'Section9')},
    'ProdStkRpt': {k: v for k, v in STOCK.items() if k not in ('Section5', 'Section9')},
    # Sections 11 and 18, the main group's total, are hidden for drill-down (U444).
    'TableStkGwtRpt': {'Section5': 'counter', 'Section8': 'line', 'Section9': 'counterTotal', 'Section12': 'end'},
    'SafeStkSumm': {'Section11': 'mainTotal', 'Section12': 'end'},
    'Gstr_3': {'Section9': 'set', 'Section4': 'line', 'Section11': 'setTotal', 'Section15': 'payable', 'Section3': 'balance',
               'Section7': 'declaration', 'Section18': 'sign'},
    # The tag lines of these are hidden or suppressed; Section10 is the one line of an item.
    'TagStkSummRpt': {'Section4': 'product', 'Section5': 'group', 'Section10': 'item', 'Section11': 'groupTotal',
                      'Section13': 'productTotal', 'Section14': 'grand'},
    'TagStkItemSumRpt': {'Section4': 'type', 'Section10': 'item', 'Section13': 'typeTotal', 'Section14': 'grand'},
    'CntrTagStkRpt': {'Section5': 'counter', 'Section4': 'product', 'Section8': 'line', 'Section13': 'productTotal',
                      'Section11': 'counterTotal', 'Section14': 'grand'},
    'CntrTagSumRpt': {'Section5': 'counter', 'Section4': 'product', 'Section11': 'counterTotal', 'Section14': 'grand'},
    'ItemLedger': {'Section5': 'item', 'Section4': 'opening', 'Section6': 'line', 'Section7': 'closing'},
    # Section19, the voucher line of AcWithWtGold, is hidden for drill-down; AcWithWtSumm suppresses Section6 instead.
    'AcWithWtGold': {'Section5': 'account', 'Section12': 'address', 'Section13': 'contact', 'Section4': 'opening',
                     'Section6': 'line', 'Section7': 'closing'},
    'AcWithWtSumm': {'Section5': 'account', 'Section12': 'address', 'Section13': 'contact', 'Section4': 'opening',
                     'Section19': 'voucher', 'Section7': 'closing'},
    'AcSaleWhRpt': WH_PARTY, 'AcPurcWhRpt': WH_PARTY,
    'AprBill': {'Section9': 'line', 'Section7': 'total', 'Section8': 'desc', 'Section2': 'sign'},
}
# The ledgers of two halves: 1.rpt (Jma) and 2.rpt (Udr) stand side by side in Section7 of the page, each with its own lines.
# `pair` holds the rules down that run past them.
HALF = {'Section3': 'Item', 'Section2': 'Line'}
PAIRS = {name: {'Section13': 'closing'} for name in ('JmUdFineHzSummVch', 'JmUdFineHzSumm', 'JmUdFineHz', 'JmUdFineSlHz', 'LedrInOut')}
# JmaUdr: the halves have captions and lines, and no total of their own.
PAIRS['JmUdAmt'] = {'Section5': 'account', 'Section4': 'opening', 'Section13': 'closing'}
AMT_HALF = {'Section6': 'Head', 'Section5': 'Line'}
LISTS.update(PAIRS)
# Gold and Silver, question No: one table, day by day.
DAYS = ('JmUdFine', 'JmUdFineSl')
LISTS.update({name: {'Section6': 'opening', 'Section4': 'day', 'Section8': 'line', 'Section9': 'stone', 'Section7': 'dayTotal',
                     'Section13': 'closing', 'Section15': 'foot'} for name in DAYS})
LISTS['JmUdFineSlSum'] = {'Section6': 'opening', 'Section10': 'voucher', 'Section13': 'closing', 'Section15': 'foot'}
FINE_FIELDS = {
    '@co_name': '@company', '@Co_Add1': '@address', '@RptTitel': '@title', 'AC_CODE': 'acCode', '@AcName': 'name', 'AC_NAME': 'name',
    'VCH_TYPE': 'type', 'VCH_NO': 'vchNo', 'VCH_DATE': 'date', '@ItDesc': 'name', '@GrWt': 'gross', '@NetWt': 'net',
    '@CrFine': 'fine', '@DrFine': 'fine', '#RTotal1': 'fine', '#RTotal0': 'amount', 'ITM_TOUCH': 'touch', 'ITM_WEST': 'west',
    '@CrAmt': 'amount', '@DrAmt': 'amount', '@NetAmt': 'amount', '@TotCr': 'amount', '@TotDr': 'amount',
    '@Rate_OthAmt': 'rate', 'LBR_AMT': 'lbr', 'OTH_AMT': 'oth',
    '@OpBal@6732': 'opFineJma', '@OpBal@14860': 'opFineUdr', '@OpAmtBal@7452': 'opAmtJma', '@OpAmtBal@7480': 'opAmtJma',
    '@OpAmtBal@15672': 'opAmtUdr', '@OpBal@5824': 'opFineJma', '@OpBal@9710': 'opFineUdr', '@OpAmtBal@6640': 'opAmtJma',
    '@OpAmtBal@10527': 'opAmtUdr', '@FilneCrTot': 'fineJma', '@FineDrTot': 'fineUdr', '@AmtCrTot': 'amtJma',
    '@AmtDrTot': 'amtUdr', '@ClBal': 'clFine', '@BalCrDr': 'clFineSide', '@ClAmtBal': 'clAmt', '@BalAmtCrDr': 'clAmtSide',
}
# The one table of JmUdFineSlSum has both sides in a line.
SL_SUM = {'@RecGrWt': 'recGross', '@RecNwt': 'recNet', '@CrOthAmt': 'recOth', '@CrFine': 'crFine', '@CrAmt': 'crAmt',
          '@IsuGrWt': 'isuGross', '@IsuNwt': 'isuNet', '@Rate_OthAmt': 'isuOth', '@DrFine': 'drFine', '@DrAmt': 'drAmt',
          '@CutRate': 'cut'}
DAY_FIELDS = {
    **SL_SUM, '@OpBal@7800': 'opFineJma', '@OpBal@8570': 'opFineUdr', '@OpAmtBal@9477': 'opAmtJma', '@OpAmtBal@10527': 'opAmtUdr',
    '@Rate_OthAmt': 'oth', 'ITM_RATE': 'cut', 'ITM_SIGN': 'sign', 'IT_NAME': 'name', 'AC_NAME': 'label',
    'IT_PCS': 'pcs', 'IT_GWT': 'gross', 'IT_CON_WT': 'net', 'IT_NET_AMT': 'amount',
    **{f'#RTotal{n}': k for n, k in ((0, 'crAmt'), (1, 'drAmt'), (2, 'drFine'), (3, 'crFine'), (5, 'oth'), (6, 'isuNet'),
                                     (7, 'isuGross'), (10, 'recGross'), (11, 'recNet'))},
}
AMT_FIELDS = {
    '@Company': '@company', '@CoAdd': '@address', '@OpBal@267': 'opAmtJma', '@OpBal@5880': 'opAmtUdr', '@CrAmt': 'amtJma',
    '@DrAmt': 'amtUdr', 'CR_AMT': 'amount', 'DR_AMT': 'amount', '@ClBal': 'clAmt', '@BalCrDr': 'clAmtSide',
}
OWN_FIELDS = {'JmUdFineSlSum': SL_SUM, 'JmUdAmt': AMT_FIELDS, **{name: DAY_FIELDS for name in DAYS}}
# rpt_formats.json has no field of the halves and none of the JmUd files. These are the formats of the desktop's prints
# (V-G111-silver-hz-desk.png, V9-G111-gold-hz-desk.png, V9-G111-gold-yes-desk.png), by the end of the name.
TEXTS = {'acCode', 'name', 'label', 'sign', 'type', 'vchNo', 'date', 'clFineSide', 'clAmtSide'}
# No picture of the desktop shows the day by day table. Its Receive and Issue weights stand in the same place, so a zero prints
# nothing; the same is taken for every other figure of its lines.
DAY_FORMATS = {'touch': '2b', 'west': '2b', 'cut': '2b', 'oth': '2b', 'crAmt': '2b', 'drAmt': '2b', 'amount': '2b', 'pcs': '0b'}
SEEN_FORMATS = (('Total', {'gross': '3b', 'net': '3b', 'fine': '3b', 'amount': '0b'}),
                ('', {'rate': '2b', 'lbr': '2b', 'oth': '2b', 'touch': '2b', 'west': '2b', 'amount': '2b', 'cut': '2',
                      'gross': '3b', 'net': '3b', 'fine': '3b'}))
# D2-inout-off-p1-desk.png: LedrInOut has formats of its own in the halves (U479).
IN_OUT_FORMATS = (('Total', {'gross': '3b', 'net': '3b', 'amount': '2b'}),
                  ('', {'lbr': '0-', 'oth': '0-', 'rate': '0b', 'fine': '3-', 'gross': '3', 'net': '3', 'amount': '2'}))
# The heading of Gstr_3 is its report header: the whole return is one page.
HEAD_SECTION = {'Gstr_3': 'Section1'}
# A tag number or a HUID prints whole in its own box, smaller until it fits, else on a second line (`~`; WEB-CHANGE,
# decided by the Mac, 1 Jan 2027, G397): a cut one is the number of another tag (Z20-aprp-print-web.png: ORG100009VD1).
WHOLE = {'tagNo', 'huId', 'huId2', 'huId3', 'huId4'}
# The text fields the desktop cuts at their box, where the web would print a long value in smaller letters (U399).
# G398b (decided by the Mac, 1 Jan 2027): the party of a bill shrank to a tiny font; W1-sr-print-desk.png cuts it.
CUT = {
    ('SaleReport', 'acName,partyName'),
    ('SaleRtnReport', 'acName,partyName'),
    ('PurcReport', 'acName,partyName'),
}
# The fill of a box, which the extracted files leave out (AprBill: C4-ai-view-desk.png).
FILL = {('AprBill', 'Section1'): 'c0c0c0'}
LIST_FIELDS = {
    **{k: FIELDS[k] for k in ('CO_NAME', '@Company', '@CoAdd', '@RptTitel')}, '@CoAdd1': '@address',
    'AC_GR': 'code', 'PR_CODE': 'code', 'GR_CODE': 'code', 'AC_GR_NAME': 'name', 'AC_NAME': 'name', '@AcName': 'name',
    '@DrRs': 'dr', '@CrRs': 'cr', '@DrGold': 'drGold', '@CrGold': 'crGold', '@DrSl': 'drSilver', '@CrSl': 'crSilver',
    '@AcOpAmt@6616': 'dr', '@AcOpAmt@8101': 'cr', '@DrTotAmt': 'dr', '@CrTotAmt': 'cr', '@BalDiff@6616': 'dr',
    '@BalDiff@8101': 'cr', '@BalDiff@9420': 'balance', '@AcBalance': 'balance', '@RsCrDr': 'side',
    'VCH_TYPE': 'type', 'VCH_NO': 'vchNo', 'VCH_DATE': 'date', 'IT_DESC': 'desc',
    'PR_NAME': 'name', 'GR_NAME': 'name', 'TAG_NO': 'tagNo', 'DESIGN_NO': 'design', 'ITM_SIZE': 'size', 'IT_NAME': 'name',
    'IT_CODE': 'code', '@TagQty': 'pcs', '@TagPcs': 'tags', '@TagGwt': 'gross', '@TagNwt': 'net', '@ItType': 'name',
    **{f'HM_ID{n}': f'huId{n}' for n in ('', 2, 3, 4)}, **{f'HM_ID{n}_WT': f'huWt{n}' for n in ('', 2, 3, 4)},
    '@MainGrName': 'name', '@ItemMainGr': 'name', 'TABLE_NAME': 'name', 'SAFE_NAME': 'name', '@SafeName': 'name',
    **{f'@{p}{f}': f'{k}{q}' for f, k in (('Pcs', 'pcs'), ('Qty', 'pcs'), ('Net', 'net'), ('Gwt', 'gwt'))
       for p, q in (('Op', 'Op'), ('In', 'In'), ('Out', 'Out'), ('Cl', 'Cl'))},
    'CO_GST_NO': 'gstNo', '@TaxTypeName': 'name', '@PartyType': 'name', '@SrNo': 'srNo', '@GrossVal': 'taxable',
    '@IGST': 'igst', '@CGST': 'cgst', '@SGST': 'sgst',
    '@RptTitle': '@title', '@CoName': '@company', '@CoAdd2': 'address2', '@CoCity': 'city', '@InVoiceType': 'copy',
    '@RefNo': 'refNo', '@AcAdd1': 'add1', '@AcAdd2': 'add2', '@AcMobile': 'mobile', 'SR_NO': 'srNo', '@ItemName': 'name',
    'ITM_PCS': 'pcs', 'ITM_GWT': 'gross', 'ITM_NWT': 'net', 'ITM_RATE': 'rate', 'ITM_AMT': 'amount', 'OTH_AMT': 'other',
    'NET_AMT': 'total', 'VCH_DESC': 'desc', '@for': 'for',
    **{f'#RTotal{i}': k for i, k in enumerate(('pcs', 'gross', 'net', 'amount', 'other', 'total'), 1)},
    '@DrGold': 'drGold', '@CrGold': 'crGold', '@DrSilver': 'drSilver', '@CrSilver': 'crSilver', '@AcAdd': 'add',
    '@AcMo': 'contact', 'BILL_NO': 'billNo', '@BalAmt': 'balance', '@BalGold': 'balGold', '@GoldBalance': 'balGold',
    '@BalSilver': 'balSilver', '@SilverBalance': 'balSilver', '@GoldCrDr': 'sideGold', '@LdrAmtDr': 'dr',
    '@LdrAmtCr': 'cr', '@AcClBalRs': 'balance', '@AcClCrDdr': 'side', '@AcClBalGold': 'balGold',
    '@GoldClCrDr': 'sideGold', '@AcClBalSilver': 'balSilver', '@SilverClBalDr': 'sideSilver',
    '@AcOpAmt@6128': 'dr', '@AcOpAmt@7312': 'cr', '@AcOpGold@9584': 'drGold', '@AcOpGold@9720': 'drGold',
    '@AcOpGold@10640': 'crGold', '@AcOpSilver@12720': 'drSilver', '@AcOpSilver@12870': 'drSilver',
    '@AcOpSilver@13792': 'crSilver', '@AcOpSilver@13927': 'crSilver',
    '@IsuGrWt': 'isuGross', '@RecGrwt': 'recGross', '@AcBalanceGwt': 'balGross', '@ResetGrWt': 'balGross',
    '@ItOpCr': 'dr', '@ItOpIsuGwt': 'isuGross', '@ItemClosing': 'balance',
    '@co_add1': '@address', 'BOOK_NAME': 'bookName', '@LbrOthAmt': 'other', '@OtherTot': 'other', 'ITM_FINE': 'fine',
    '@Finewt': 'fine', 'ITM_WEST': 'west', 'ITM_TOUCH': 'touch', '@Pcs': 'pcs', '@Grwt': 'gross', '@NetWt': 'net',
    '@NetAmt': 'total',
    '@OutGWt': 'gwtOut', **{f'@Pcs{p}Amt': f'amt{p}' for p in ('Op', 'In', 'Out', 'Cl')},
}
FORMATS = {(f['report'], f['section'], f['source'], f['left']): f.get('number')
           for f in json.loads((XML.parent / 'rpt_formats.json').read_text(encoding='utf-8-sig'))['fieldObjects']}

ALIGN = {'LeftAlign': 'l', 'RightAlign': 'r', 'HorizontalCenterAlign': 'c'}


def column(name, band, source, x=0):
    m = re.search(r'\{(?:[A-Z_0-9]+\.)?([#@]?\w+)\}', source)
    if not m:
        raise SystemExit(f'{name} {band}: no field in {source!r}')
    field = m.group(1)
    if name.startswith('JmUd') or name in PAIRS:
        given = {**FINE_FIELDS, **OWN_FIELDS.get(name, {})}
        content = given.get(f'{field}@{x}') or given.get(field)
        if not content:
            raise SystemExit(f'{name} {band}: no value for {source!r} at {x}')
        return content
    if name in LISTS:
        content = LIST_FIELDS.get(f'{field}@{x}') or LIST_FIELDS.get(field)
        if not content:
            raise SystemExit(f'{name} {band}: no value for {source!r} at {x}')
        return content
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


def number_format(name, s, source, x):
    """Decimals, then `b` (a zero prints nothing) or `-` (a zero prints a dash), then `,` (thousands); '' for a text."""
    if (name, s.get('Name'), source, x) not in FORMATS:
        raise SystemExit(f'{name} {s.get("Name")}: no format for {source!r} at {x}')
    n = FORMATS[(name, s.get('Name'), source, x)]
    if not n:
        return ''
    # AprInOut and AprPan print it without the comma of the stored format (P4-aprpt-inout, P4-aprpt-pend: 1200.00).
    comma = n['useThousandsSeparator'] and source != '{@TagOth}'
    zero = 'b' if n['suppressIfZero'] else '-' if n['zeroValueText'] == '-' else ''
    return f":{n['decimalPlaces']}{zero}{',' if comma else ''}"


def seen_format(name, band, content):
    """The format of a field that rpt_formats.json does not have."""
    if content in TEXTS or content.startswith('@'):
        return ''
    if name in DAYS and band in ('line', 'stone', 'dayTotal'):
        return ':' + DAY_FORMATS.get(content, '3b')
    if name == 'JmUdAmt' and content == 'clAmt':
        return ':3'  # D2-jmaudr-off-p1-desk.png: 2750.000
    for end, formats in IN_OUT_FORMATS if name == 'LedrInOut' else SEEN_FORMATS:
        if band.endswith(end) and content in formats:
            return ':' + formats[content]
    if content in ('amtJma', 'amtUdr'):
        return ':0' if name.startswith('JmUdFineHz') else ':2'
    return ':2' if content.endswith(('Amt', 'Oth')) or content.startswith('opAmt') else ':3'


def section(name, band, s, top=0, left=0):
    """`T` text and `F` field: x y width size bold align colour content; `L` rule: x y width colour; `V` rule down: x y
    height (0 = to the end of the band) colour; `B` box: x y width height fill. The align of a number carries its format (number_format)."""
    rows = []
    for e in s.iter():
        if e.tag not in ('TextObject', 'FieldObject', 'LineObject') and not (e.tag == 'BoxObject' and name in LISTS):
            continue
        fmt = e.find('ObjectFormat')
        if fmt is not None and fmt.get('EnableSuppress') == 'True':
            continue
        at = int(e.get('Left'))
        x, y, w = at + left, int(e.get('Top')) + top, int(e.get('Width'))
        if e.tag == 'BoxObject':
            rows.append((y, x, f"B|{x}|{y}|{w}|{int(e.get('Height'))}|{FILL.get((name, s.get('Name')), '')}"))
            continue
        if e.tag == 'LineObject':
            if w > 0:
                rows.append((y, x, f"L|{x}|{y}|{w}|{colour(e, 'LineColor')}"))
            elif name in LISTS:
                own = e.get('EndSectionName') == s.get('Name')
                rows.append((y, x, f"V|{x}|{y}|{int(e.get('Height')) if own else 0}|{colour(e, 'LineColor')}"))
            continue
        source = e.get('DataSource') or ''
        if source.startswith('GroupName') and name not in LISTS:
            continue  # it repeats the day the lines print
        page = 'CurPag' in source or source == 'PageNumber'
        content = '@page' if page else column(name, band, source, at) if e.tag == 'FieldObject' else (e.findtext('Text') or '').strip().split('\n')[0]
        if not content:
            continue
        font = e.find('Font')
        align = ALIGN.get(fmt.get('HorizontalAlignment') if fmt is not None else '', 'd')
        if e.tag == 'FieldObject' and not page:
            stored = (name, s.get('Name'), source, at) in FORMATS and band[:3] not in ('jma', 'udr')
            seen = name.startswith('JmUd') or name in PAIRS
            align += number_format(name, s, source, at) if stored or not seen else seen_format(name, band, content)
        if content == 'type' and band[:3] in ('jma', 'udr') and name != 'JmUdAmt':
            align += '!'  # cut at its box: GLUR for GLURD (V-G111-silver-hz-desk.png)
        if e.tag == 'FieldObject' and content in WHOLE:
            align += '~'
        if (name, content) in CUT:
            align += '!'
        rows.append((y, x, '|'.join(map(str, (
            'F' if e.tag == 'FieldObject' else 'T', x, y, w, f"{float(font.get('SizeinPoints')):g}",
            'b' if font.get('Bold') == 'True' else '', align, colour(e), content)))))
    if name in LISTS and band != 'head':
        rows.sort(key=lambda row: (row[1], row[0]))  # one line each: its columns from left to right
    else:
        rows.sort()
    return [r for _, _, r in rows]


def form(name):
    report = ET.parse(XML / f'{name}.xml').getroot()
    options = report.find('PrintOptions')
    root = report.find('ReportDefinition')
    bands, top, head, pages, depth = {}, 0, [], [], -1
    known = SECTIONS.get(name) or LISTS[name]
    heads = set()
    for area in root.iter('Area'):
        if area.get('Kind') == 'GroupHeader':
            depth += 1
            formats = [area.find('AreaFormat')] + [s.find('SectionFormat') for s in area.iter('Section')]
            if any(f is not None and f.get('EnableNewPageBefore') == 'True' for f in formats):
                pages.append(depth)
        for s in area.iter('Section'):
            fmt = s.find('SectionFormat')
            is_head = s.get('Name') == HEAD_SECTION[name] if name in HEAD_SECTION else area.get('Kind') == 'PageHeader'
            if is_head and fmt.get('EnableSuppress') != 'True':
                heads.add(s.get('Name'))
                head += section(name, 'head', s, top)
                top += int(s.get('Height'))
            elif s.get('Name') in known:
                bands[known[s.get('Name')]] = (int(s.get('Height')), section(name, known[s.get('Name')], s))
    # A rule down runs from its own section through those that follow to the one it ends in.
    order = [s for s in root.iter('Section')]
    names = [s.get('Name') for s in order]
    for at, s in enumerate(order if name in LISTS else []):
        for e in s.iter('LineObject'):
            if e.get('Width') != '0' or s.get('Name') not in {*known, *heads}:
                continue
            last = names.index(e.get('EndSectionName'))
            for k in range(at + 1, last + 1):
                height = int(e.get('Bottom')) if k == last else 0
                if names[k] in known and (k < last or height):
                    bands[known[names[k]]][1].append(f"V|{e.get('Left')}|0|{height}|{colour(e, 'LineColor')}")
    if name in PAIRS:
        bands['pair'] = (0, [f"V|{i.split('|')[1]}|0|0|" for i in head if i[0] == 'V'])
        lefts = [int(o.get('Left')) for o in sorted(root.iter('SubreportObject'), key=lambda o: o.get('SubreportName'))]
        for half, sub, left in zip(('jma', 'udr'), report.find('SubReports'), lefts):
            foot = {'jma': 'Section5', 'udr': 'Section14'}[half] if name != 'JmUdAmt' else None
            for s in sub.iter('Section'):
                band = 'Total' if s.get('Name') == foot else (AMT_HALF if name == 'JmUdAmt' else HALF).get(s.get('Name'))
                if band:
                    bands[half + band] = (int(s.get('Height')), section(name, half + band, s, 0, left))
    missing = set(known.values()) - set(bands) - {'rof'}
    if missing:
        raise SystemExit(f'{name}: no section for {missing}')
    return int(options.get('PageContentWidth')), options.get('PaperOrientation') == 'Landscape', {'head': (top, head), **bands}, pages


HEADER = '// Written by docs/tools/rpt_print_forms.py from extraction_output/rpt_xml. Do not edit by hand.'
TYPES = [
    '/** One band: its height and its items (T text, F field, L rule, V rule down), all in twips; see crystalPage.ts. */',
    'export type PrintBand = readonly [height: number, ...items: string[]];', '',
    'export interface PrintForm {', '  width: number;', '  landscape: boolean;',
    '  /** The groups (by depth) that each start on a new page: EnableNewPageBefore of the group header. */',
    '  newPage?: readonly number[];',
    '  bands: Readonly<Record<string, PrintBand>>;', '}', '']


def render(names, const, top):
    out = [HEADER, '', *top, '// prettier-ignore',
           f'export const {const}: Readonly<Record<string, PrintForm>> = {{']
    for name in names:
        width, landscape, bands, pages = form(name)
        out.append(f"  {name}: {{ width: {width}, landscape: {str(landscape).lower()},{f' newPage: {pages},' if pages else ''} bands: {{")
        for band, (height, items) in bands.items():
            quoted = ', '.join("'" + i.replace('\\', '\\\\').replace("'", "\\'") + "'" for i in items)
            out.append(f"    {band}: [{height}{', ' if quoted else ''}{quoted}],")
        out.append('  } },')
    return '\n'.join(out + ['};', ''])


if __name__ == '__main__':
    files = {
        OUT: render(SECTIONS, 'PRINT_FORMS', TYPES),
        OUT.parent.parent / 'listForms.ts':
            render(LISTS, 'LIST_FORMS', ["import type { PrintForm } from './rpAll/printForms.js';", '']),
    }
    for path, text in files.items():
        if '--check' in sys.argv:
            if not path.exists() or path.read_text(encoding='utf-8') != text:
                raise SystemExit(f'{path.name} is not what the Crystal files give: run docs/tools/rpt_print_forms.py')
        else:
            path.write_text(text, encoding='utf-8')
            print(path.name, len(text), 'characters')
