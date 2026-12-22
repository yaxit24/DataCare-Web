import {
  round,
  saleItemAmountWhole,
  saleReturnAmountBasis,
  saleReturnDiscountedNet,
  saleReturnLabourDiscount,
  saleReturnMrpTotal,
  type RoundingPolicy,
} from '@datacare/core';
import { isDesktopLabourType, desktopLabourTypeFor } from '../shared/labourDesktop.js';
import { withReturnLabour } from './saleReturnLabour.js';
import { computeLine, lineFine, type SaleLineInput, SaleValidationError } from './sales.js';

/**
 * An item taken back (MSG_PR, "Receive Item") as the return writer takes it.
 *
 * The screen works the row out cell by cell as CommPassTotal_Pr does (core saleReturnGrid.ts) and sends the cells the
 * desktop saves: `lineTotal` (column 35, TOT_AMT) and `lineNet` (column 37, NET_AMT) with the item amount, labour,
 * discount and Tax% beside them (TR_SALE_RTN.cs:14300-14475). They are written as they are, since a line copied from the
 * bill keeps the sold figures (:16474-16499). A caller that sends no `lineNet` gets them worked out here.
 */
export interface SaleReturnLineInput extends SaleLineInput {
  lineTotal?: number;
  lineNet?: number;
  /** Column 34 TagMrp, the MRP of the tag that goes back to stock (:14337, BAR_DETL :14099). */
  tagMrp?: number;
  /** Column 13 LCode, hidden in Lite (:14281). */
  lbrCode?: string;
}

export interface PricedReturnLine {
  in: SaleReturnLineInput;
  calc: ReturnType<typeof computeLine>;
  discount: number;
  total: number;
}

const num = (v: unknown): number => (v == null || v === '' ? 0 : Number(v));

function amount(value: unknown, field: string): number {
  const n = num(value);
  if (!Number.isFinite(n)) throw new SaleValidationError(`${field} must be a number`);
  return round(n, 2);
}

/** The company LType of a new row, G when CO_SET.LBR_TYPE is blank (CommPassAdd_Pr, :3777-3797). */
export function returnLabourCodeFor(line: SaleLineInput, company: string | undefined): string {
  return desktopLabourTypeFor(line.labourType, company) || 'G';
}

export function priceReturnedLine(
  line: SaleReturnLineInput,
  ctx: {
    policy: RoundingPolicy;
    returnPolicy: RoundingPolicy;
    amountType: 'N' | 'G' | 'F';
    /** COL_MAST shows the Fine column; Lite hides it and a Fine wise company then prices on the net (:4845-4859). */
    fineShown: boolean;
    labourWithGhat: boolean;
    companyLabourType: string | undefined;
  },
): PricedReturnLine {
  if (line.lineNet != null) {
    const net = amount(line.lineNet, 'lineNet');
    return {
      in: line,
      calc: {
        fine: line.fineWt == null ? lineFine(line) : num(line.fineWt),
        metal: amount(line.metalAmount, 'metalAmount'),
        labour: amount(line.labourFixed, 'labourFixed'),
        labourRate: amount(line.labourRate, 'labourRate'),
        net,
      } as ReturnType<typeof computeLine>,
      discount: amount(line.discountAmount, 'discountAmount'),
      total: line.lineTotal == null ? net : amount(line.lineTotal, 'lineTotal'),
    };
  }
  const code = isDesktopLabourType(ctx.companyLabourType) ? ctx.companyLabourType! : 'G';
  const rated: SaleReturnLineInput =
    line.rate == null ? line : { ...line, rate: ctx.policy.roundItemRate(line.rate) };
  // A typed labour amount, rate or percentage without a type is the company's LType (:3777-3797, :4884-4943).
  const typed =
    num(rated.labourFixed) !== 0 || num(rated.labourRate) !== 0 || num(rated.labourPct) !== 0;
  const priced: SaleReturnLineInput =
    rated.labourType || !typed
      ? rated
      : {
          ...rated,
          labourType: code as SaleLineInput['labourType'],
          labourRate:
            rated.labourRate ??
            ctx.policy.roundLabourRate((num(rated.rate) * num(rated.labourPct)) / 100),
        };
  const fine = lineFine(priced);
  const basis = saleReturnAmountBasis(
    { ...priced, fineWt: ctx.fineShown ? fine : num(priced.netWt) },
    ctx.amountType,
    priced.rateType,
  );
  const metalAmount =
    priced.metalAmount != null
      ? priced.metalAmount
      : basis.quantity > 0 && priced.rate != null
        ? saleItemAmountWhole(basis, priced.rate)
        : 0;
  const calc = computeLine(
    { ...withReturnLabour(priced, ctx.labourWithGhat), metalAmount },
    ctx.returnPolicy,
    ctx.amountType,
    ctx.labourWithGhat,
    {
      basis: desktopLabourTypeFor(priced.labourType, ctx.companyLabourType),
      rule: 'saleReturn',
    },
  );
  const discount = saleReturnLabourDiscount(
    {
      labour: calc.labour,
      discountPct: priced.discountPct,
      discountAmount: priced.discountAmount,
      mrp: priced.mrp,
    },
    ctx.policy,
  );
  // RtnMrp is the line's price (:4974-4990); without one the parts less the discount (:4993).
  const net =
    round(num(priced.mrp), 2) !== 0
      ? saleReturnMrpTotal(num(priced.mrp), discount, num(priced.taxPct))
      : saleReturnDiscountedNet(calc.net, discount, 0);
  return { in: priced, calc: { ...calc, net }, discount, total: net };
}
