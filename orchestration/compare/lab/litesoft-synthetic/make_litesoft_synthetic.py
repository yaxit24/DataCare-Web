"""Builds a synthetic "Lite Soft" .mdb (Jet 4 format, invented data only) for plan row G49 / lab lane M1.

Tables and columns are the ones desktop UT_IMPORT.cs BtnLite_Click (:8413-8445) and its five steps read, which is
also the web allow-list (web/apps/api/src/modules/utilities/dataImportSource.ts SOURCE_ALLOW_LIST).

Usage (lab venv, pywin32 + Microsoft.ACE.OLEDB.12.0):
  C:\\Users\\DELL\\datacare-lab\\venv\\Scripts\\python.exe make_litesoft_synthetic.py [--year 2026-2027] [--out PATH] [--overlong]
  --year      CO_YEAR of the import year (desktop MCo_year / web session year); every date follows it.
  --overlong  adds account 00114 with a 60-character address (target AC_MAST.AC_ADD1 is varchar(50)).
"""
import argparse
import os

import win32com.client

ap = argparse.ArgumentParser()
ap.add_argument('--year', default='2026-2027')
ap.add_argument('--out', default=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'litesoft-synthetic.mdb'))
ap.add_argument('--overlong', action='store_true')
a = ap.parse_args()
YEAR = a.year
Y1 = int(YEAR[:4])
PREV_YEAR = f'{Y1 - 1}-{Y1}'


class D(str):
    """An Access date literal #mm/dd/yyyy#."""


def d(yy, mm, dd):
    return D(f'#{mm:02d}/{dd:02d}/{yy}#')


BEFORE_OP = d(Y1, 3, 31)   # before the opening date, inside the closing date
MID_YEAR = d(Y1, 6, 10)
AFTER_CL = d(Y1 + 1, 5, 1)  # after the closing date: excluded
PREV_DATE = d(Y1 - 1, 9, 1)

if os.path.exists(a.out):
    os.remove(a.out)
cat = win32com.client.Dispatch('ADOX.Catalog')
cat.Create(f'Provider=Microsoft.ACE.OLEDB.12.0;Data Source={a.out};Jet OLEDB:Engine Type=5')
cn = cat.ActiveConnection


def x(sql):
    cn.Execute(sql)


def q(v):
    if v is None:
        return 'NULL'
    if isinstance(v, D):
        return str(v)
    if isinstance(v, str):
        return "'" + v.replace("'", "''") + "'"
    return repr(float(v))


def ins(table, cols, vals):
    x(f"INSERT INTO {table} ({','.join(cols)}) VALUES ({','.join(q(v) for v in vals)})")


# ---------- schema ----------
x('CREATE TABLE AREA_MAST (CO_CODE TEXT(2), AREA_CODE TEXT(5), AREA_NAME TEXT(50))')
x('CREATE TABLE AC_MAST (CO_CODE TEXT(2), AC_CODE TEXT(5), AC_NAME TEXT(60), AC_MAIN_GR TEXT(2), AC_GR TEXT(5), '
  'AC_ADD1 TEXT(80), AC_ADD2 TEXT(80), AC_ADD3 TEXT(80), AC_STATE TEXT(30), AC_CITY TEXT(20), AC_AREA TEXT(5), '
  'AC_PIN TEXT(10), AC_PHONE TEXT(20), AC_MOBILE TEXT(20), AC_MOBILE2 TEXT(20), AC_EMAIL TEXT(50), GST_NO TEXT(20), '
  'TAX_TYPE TEXT(2), AC_PANNO TEXT(15), BR_DATE DATETIME, AN_DATE DATETIME)')
x('CREATE TABLE PRODUCT_MAST (CO_CODE TEXT(2), PR_CODE TEXT(3), PR_NAME TEXT(40))')
x('CREATE TABLE GROUP_MAST (CO_CODE TEXT(2), GR_CODE TEXT(3), GR_NAME TEXT(40), GR_TYPE TEXT(1), GR_TOUCH DOUBLE, '
  'MELTING_PRC DOUBLE, GR_RATE DOUBLE, SALE_AC TEXT(8), PURC_AC TEXT(8), HSN_CODE TEXT(10))')
x('CREATE TABLE TABLE_MAST (CO_CODE TEXT(2), TABLE_CODE TEXT(3), TABLE_NAME TEXT(40))')
x('CREATE TABLE ITEM_MAST (CO_CODE TEXT(2), IT_CODE TEXT(5), IT_NAME TEXT(50), IT_TYPE TEXT(1), TAG_TYPE TEXT(1), '
  'PR_CODE TEXT(3), GR_CODE TEXT(3), UNIT_NAME TEXT(5), RATE_TYPE TEXT(1), HSN_CODE TEXT(10), ITEM_RATE DOUBLE, '
  'AVG_TOUCH DOUBLE, TABLE_CODE TEXT(3))')
x('CREATE TABLE AC_DATA (CO_CODE TEXT(2), AC_CODE TEXT(5), VCH_DATE DATETIME, CR_AMT DOUBLE, DR_AMT DOUBLE, '
  'IT_TYPE TEXT(1), SIGN TEXT(1), FINE_WT DOUBLE)')
x('CREATE TABLE MAIN_STOCK (CO_CODE TEXT(2), CO_YEAR TEXT(9), IT_CODE TEXT(5), TAG_NO TEXT(15), VCH_DATE DATETIME, '
  'SIGN TEXT(1), ITM_PCS DOUBLE, ITM_NWT DOUBLE, ITM_GWT DOUBLE)')
x('CREATE TABLE MAIN_TAG_DATA (CO_CODE TEXT(2), CO_YEAR TEXT(9), TAG_NO TEXT(15), IT_CODE TEXT(5))')
BD_NUM = ['ITM_PCS', 'ITM_GWT', 'ITM_NWT', 'ITM_GHAT', 'ITM_TOUCH', 'ITM_WEST', 'ITM_FINE', 'LBR_PRC', 'LBR_RATE',
          'LBR_AMT', 'OTH_AMT', 'ITM_RAT', 'ITM_AMT', 'NET_COST', 'MRP']
BD_KR = ['KR_ITM_NWT', 'KR_ITM_GHAT', 'KR_ITM_TOUCH', 'KR_ITM_WEST', 'KR_LBR_RATE', 'KR_LBR_AMT']
x('CREATE TABLE BAR_DETL (CO_CODE TEXT(2), CO_YEAR TEXT(9), CO_BOOK TEXT(3), VCH_NO TEXT(5), VCH_DATE DATETIME, '
  'VCH_TYPE TEXT(3), BOOK_NAME TEXT(10), CUST_AC TEXT(5), AC_CODE TEXT(5), IT_CODE TEXT(5), TAG_NO TEXT(15), '
  'DESIGN TEXT(30), ITM_SIZE TEXT(20), ' + ', '.join(f'{c} DOUBLE' for c in BD_NUM) + ', KR_NAME TEXT(5), '
  + ', '.join(f'{c} DOUBLE' for c in BD_KR) + ', RATE_TYPE TEXT(1), IT_TYPE TEXT(1), PR_CODE TEXT(3))')
BI_NUM = ['TAG_NWT', 'ISR_NO', 'ITM_PCS', 'PR_WT', 'ITM_GWT', 'CON_PRC', 'CON_WT', 'ITM_RATE', 'IT_AMT', 'LBR_RATE',
          'LBR_AMT', 'ITM_AMT', 'PR_CON_WT', 'PR_RATE', 'PR_AMT', 'PR_LBR_RATE', 'PR_LBR_AMT', 'PR_NET_AMT']
x('CREATE TABLE BAR_IDTL (CO_CODE TEXT(2), TAG_NO TEXT(15), IT_CODE TEXT(5), RATE_TYPE TEXT(1), '
  + ', '.join(f'{c} DOUBLE' for c in BI_NUM) + ')')
x('CREATE TABLE BOOK_DATA (CO_CODE TEXT(2), CO_BOOK TEXT(3), BOOK_SNAME TEXT(10), MAIN_BOOK TEXT(3))')

# ---------- AREA_MAST ----------
for r in [('01', 'A1', 'MANEK CHOWK'), ('01', 'A2', 'NEW NAVRANGPURA EAST EXTENSN'),  # 28 chars -> Mid 25
          ('02', 'A1', 'CO2 AREA')]:
    ins('AREA_MAST', ['CO_CODE', 'AREA_CODE', 'AREA_NAME'], r)

# ---------- AC_MAST ----------
AC_COLS = ['CO_CODE', 'AC_CODE', 'AC_NAME', 'AC_MAIN_GR', 'AC_GR', 'AC_ADD1', 'AC_ADD2', 'AC_ADD3', 'AC_STATE',
           'AC_CITY', 'AC_AREA', 'AC_PIN', 'AC_PHONE', 'AC_MOBILE', 'AC_MOBILE2', 'AC_EMAIL', 'GST_NO', 'TAX_TYPE',
           'AC_PANNO', 'BR_DATE', 'AN_DATE']


def ac(code, name, a1='', a2='', a3='', mob='9800000000', area='A1', pan='', br=None, an=None, co='01', phone='',
       email='', gst='', tax='L'):
    # AC_MOBILE2 is always '' : a NULL there stops the desktop (Conversions.ToString(DBNull), UT_IMPORT.cs:8763)
    ins('AC_MAST', AC_COLS, [co, code, name, '2', '20', a1, a2, a3, 'GUJARAT', 'AHMEDABAD', area, '380001', phone,
                             mob, '', email, gst, tax, pan, br, an])


ac('00001', 'CASH', mob='')  # installer account: not imported as a master (AC_CODE > '00100')
ac('00101', 'M1 RAMESH SONI', '12, SHIVAM FLATS', 'C G ROAD', '', '9876543210', 'A1', 'AAAPS1234K',
   d(1980, 5, 10), d(2005, 11, 20))
ac('00102', 'M1 KIRAN PATEL', "OPP. PATEL'S WADI", 'RING ROAD', "NEAR SAI'S TEMPLE", '9825011111')
ac('00103', 'M1 NULL MOBILE', 'NO MOBILE LANE', mob=None)
ac('00104', 'M1 EMPTY MOBILE', 'EMPTY MOBILE LANE', mob='')
LONG50 = 'M1 LONGNAME ' + 'X' * 38                       # exactly 50 = target width
ADDR50 = ('BLOCK 7, ' + 'LONG ADDRESS ' * 4)[:50]        # exactly 50
ac('00105', LONG50, ADDR50, 'SECOND LINE', 'THIRD LINE', '+91 98250 12345', 'A2', 'ABCDE1234FXY',
   phone='079-2656-1234-99', email='m1.longname.synthetic@example.invalid', gst='24ABCDE1234F1Z5', tax='I')
for code, name in [('00106', 'M1 CR PARTY'), ('00107', 'M1 DR PARTY'), ('00108', 'M1 ZERO PARTY'),
                   ('00109', 'M1 GOLD FINE CR'), ('00110', 'M1 SILVER FINE DR'), ('00111', 'M1 MIXED NETZERO'),
                   ('00112', 'M1 LATE ENTRY'), ('00113', 'M1 MULTI ROW')]:
    ac(code, name)
if a.overlong:
    ac('00114', 'M1 OVERLONG ADDR', ('OVERLONG ADDRESS ' * 4)[:60])
ac('00101', 'M1 CO2 PARTY', 'SECOND COMPANY ROAD', co='02')


# ---------- AC_DATA (openings) ----------
def ad(code, cr, dr, it='', sign='+', fine=0, date=BEFORE_OP, co='01'):
    ins('AC_DATA', ['CO_CODE', 'AC_CODE', 'VCH_DATE', 'CR_AMT', 'DR_AMT', 'IT_TYPE', 'SIGN', 'FINE_WT'],
        [co, code, date, cr, dr, it, sign, fine])


ad('00001', 0, 5000)                      # installer cash Dr 5000
ad('00106', 12500.50, 0)                  # Cr opening
ad('00107', 0, 8400.25)                   # Dr opening
ad('00108', 1000, 0); ad('00108', 0, 1000)  # zero: not written
ad('00109', 0, 0, 'G', '+', 12.345)       # gold fine Cr, no money
ad('00110', 0, 0, 'S', '-', 250.5)        # silver fine Dr, no money
ad('00111', 500, 0); ad('00111', 0, 0, 'G', '-', 500)  # money Cr 500 + gold Dr 500: HAVING sum = 0 -> skipped
ad('00112', 700, 0, date=AFTER_CL)        # after the closing date
ad('00113', 1000, 0); ad('00113', 0, 250.10); ad('00113', 0, 0, 'G', '+', 5.5, date=MID_YEAR)
ad('00113', 0, 0, 'G', '-', 1.25); ad('00113', 0, 0, 'S', '+', 100)
ad('00150', 0, 300)                       # opening of an account missing from AC_MAST
ad('00101', 999, 0, co='02')              # second company

# ---------- PRODUCT / GROUP / TABLE / ITEM ----------
for r in [('01', 'P1', 'M1 RING'), ('01', 'P2', 'M1 CHAIN'), ('02', 'P1', 'M1 CO2 PRODUCT')]:
    ins('PRODUCT_MAST', ['CO_CODE', 'PR_CODE', 'PR_NAME'], r)
GR = ['CO_CODE', 'GR_CODE', 'GR_NAME', 'GR_TYPE', 'GR_TOUCH', 'MELTING_PRC', 'GR_RATE', 'SALE_AC', 'PURC_AC', 'HSN_CODE']
for r in [('01', 'G1', 'M1 GOLD 22K', 'G', 91.6, 0, 5000, '00003', '00008', '7113'),
          ('01', 'S1', 'M1 SILVER', 'S', 92.5, 0, 75, '00004', '00009', '7113'),
          ('01', 'D1', 'M1 STONES', 'O', 0, 0, 0, '00007', '00012', '7102'),
          ('02', 'G1', 'M1 CO2 GOLD', 'G', 91.6, 0, 5000, '00003', '00008', '7113')]:
    ins('GROUP_MAST', GR, r)
for r in [('01', 'T1', 'M1 COUNTER ONE'), ('02', 'T1', 'M1 CO2 COUNTER')]:
    ins('TABLE_MAST', ['CO_CODE', 'TABLE_CODE', 'TABLE_NAME'], r)
IT = ['CO_CODE', 'IT_CODE', 'IT_NAME', 'IT_TYPE', 'TAG_TYPE', 'PR_CODE', 'GR_CODE', 'UNIT_NAME', 'RATE_TYPE',
      'HSN_CODE', 'ITEM_RATE', 'AVG_TOUCH', 'TABLE_CODE']
for r in [('01', 'M1GR', 'M1 GOLD RING TAGGED', 'G', 'G', 'P1', 'G1', 'GMS', 'G', '7113', 0, 91.6, 'T1'),
          ('01', 'M1GC', 'M1 GOLD CHAIN LOOSE', 'G', 'G', 'P2', 'G1', 'GMS', 'G', '7113', 0, 91.6, 'T1'),
          ('01', 'M1SL', 'M1 SILVER PAYAL LOOSE', 'S', 'S', 'P2', 'S1', 'GMS', 'G', '7113', 0, 70, 'T1'),
          ('01', 'M1ST', 'M1 SILVER TAGGED', 'S', 'S', 'P1', 'S1', 'GMS', 'G', '7113', 0, 92.5, 'T1'),
          ('01', 'M1DI', 'M1 DIAMOND', 'O', 'O', 'P1', 'D1', 'CT', 'P', '7102', 0, 0, 'T1'),
          ('01', 'M1CZ', 'M1 CZ STONE LOOSE PCS', 'O', 'O', 'P1', 'D1', 'PCS', 'P', '7102', 15, 0, 'T1'),
          ('02', 'C2GR', 'M1 CO2 GOLD ITEM', 'G', 'G', 'P1', 'G1', 'GMS', 'G', '7113', 0, 91.6, 'T1')]:
    ins('ITEM_MAST', IT, r)


# ---------- MAIN_STOCK (loose stock has a blank TAG_NO) ----------
def ms(it, sign, pcs, nwt, gwt, tag='', yr=YEAR, date=BEFORE_OP, co='01'):
    ins('MAIN_STOCK', ['CO_CODE', 'CO_YEAR', 'IT_CODE', 'TAG_NO', 'VCH_DATE', 'SIGN', 'ITM_PCS', 'ITM_NWT', 'ITM_GWT'],
        [co, yr, it, tag, date, sign, pcs, nwt, gwt])


ms('M1GC', '+', 2, 20.5, 21.0); ms('M1GC', '-', 1, 5.25, 5.3)
ms('M1SL', '+', 0, 1000, 1000); ms('M1SL', '-', 0, 250.75, 250.75)
ms('M1CZ', '+', 100, 0, 0)
ms('M1ST', '+', 1, 10, 10); ms('M1ST', '-', 1, 10, 10)    # nets to zero: not written
ms('M1GR', '+', 1, 7.95, 8.45, tag='M1T001')               # tagged: not a loose opening
ms('M1GC', '+', 10, 100, 100, yr=PREV_YEAR, date=PREV_DATE)  # other year
ms('M1GC', '+', 3, 30, 30, date=AFTER_CL)                  # after the closing date
ms('C2GR', '+', 5, 50, 50, co='02')                        # second company

# ---------- tags ----------
for r in [('01', YEAR, 'M1T001', 'M1GR'), ('01', YEAR, 'M1T002', 'M1GR'), ('01', YEAR, 'M1T003', 'M1ST'),
          ('01', YEAR, 'M1T004', 'M1GR'), ('01', PREV_YEAR, 'M1T099', 'M1GR'), ('02', YEAR, 'C2T001', 'C2GR')]:
    ins('MAIN_TAG_DATA', ['CO_CODE', 'CO_YEAR', 'TAG_NO', 'IT_CODE'], r)
BD = ['CO_CODE', 'CO_YEAR', 'CO_BOOK', 'VCH_NO', 'VCH_DATE', 'VCH_TYPE', 'BOOK_NAME', 'CUST_AC', 'AC_CODE', 'IT_CODE',
      'TAG_NO', 'DESIGN', 'ITM_SIZE'] + BD_NUM + ['KR_NAME'] + BD_KR + ['RATE_TYPE', 'IT_TYPE', 'PR_CODE']


def bd(tag, it, vno, date, vtype, pcs, gwt, nwt, touch, west, fine, lbr, mrp, netcost, design='M1 PLAIN', size='',
       kr='', rt='G', itype='G', yr=YEAR, co='01'):
    nums = [pcs, gwt, nwt, 0, touch, west, fine, 0, 0, lbr, 0, 0, 0, netcost, mrp]
    ins('BAR_DETL', BD, [co, yr, '001', vno, date, vtype, 'TAG', '', '00101', it, tag, design, size] + nums
        + [kr] + [0] * 6 + [rt, itype, 'P1'])


bd('M1T001', 'M1GR', 'OP001', BEFORE_OP, 'TO', 1, 8.45, 7.95, 91.6, 2, 7.441, 1200, 0, 45000,
   design='M1 DESIGN LONG NAME 0001', size='12')            # design 24 chars -> Mid 15
bd('M1T002', 'M1GR', 'OP002', BEFORE_OP, 'TO', 1, 5.0, 5.0, 91.6, 0, 4.58, 500, 0, 0)
bd('M1T003', 'M1ST', 'OP003', BEFORE_OP, 'TO', 1, 52.3, 50.0, 92.5, 0, 46.25, 0, 3500, 0, kr='KR01', rt='P', itype='S')
bd('M1T004', 'M1GR', 'OP004', BEFORE_OP, 'TO', 1, 3.2, 3.0, 91.6, 0, 2.748, 300, 0, 0)
bd('M1T004', 'M1GR', 'SL010', MID_YEAR, 'SL', 1, 3.2, 3.0, 91.6, 0, 2.748, 300, 0, 0)   # a later row of the same tag
bd('M1T099', 'M1GR', 'OP099', PREV_DATE, 'TO', 1, 9.0, 9.0, 91.6, 0, 8.244, 0, 0, 0, yr=PREV_YEAR)  # other year
bd('C2T001', 'C2GR', 'OP001', BEFORE_OP, 'TO', 1, 6.0, 6.0, 91.6, 0, 5.496, 0, 0, 0, co='02')      # second company
BI = ['CO_CODE', 'TAG_NO', 'IT_CODE', 'RATE_TYPE'] + BI_NUM


def bi(co, tag, it, tag_nwt, isr, pcs, wt, rate, amt, pr_rate, pr_amt):
    ins('BAR_IDTL', BI, [co, tag, it, 'P', tag_nwt, isr, pcs, wt, wt, 0, 0, rate, amt, 0, 0, amt, 0, pr_rate, pr_amt,
                         0, 0, pr_amt])


bi('01', 'M1T001', 'M1DI', 7.95, 1, 3, 0.15, 45000, 6750, 40000, 6000)
bi('01', 'M1T001', 'M1CZ', 7.95, 2, 10, 0.35, 15, 150, 10, 100)
bi('01', 'M1T002', 'M1CZ', 4.9, 1, 4, 0.10, 15, 60, 10, 40)     # TAG_NWT 4.9 <> tag NWT 5.0: not matched
bi('01', 'M1T003', 'M1CZ', 50.0, 1, 20, 2.30, 15, 300, 10, 200)
bi('02', 'C2T001', 'C2GR', 6.0, 1, 1, 0.10, 100, 100, 0, 0)
for r in [('01', '001', 'TAG', '015'), ('02', '001', 'TAG', '015')]:
    ins('BOOK_DATA', ['CO_CODE', 'CO_BOOK', 'BOOK_SNAME', 'MAIN_BOOK'], r)

cn.Close()
print(f'written {a.out} (year {YEAR}{", overlong" if a.overlong else ""})')
