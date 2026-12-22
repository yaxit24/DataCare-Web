/**
 * The Approval Isu / Approval Rtn routes (TR_APR_ISU), kept beside routePolicy.ts, which is at its size budget.
 * Each list is the routes of one desktop menu right (MDI_FORM.cs:8300-8317).
 */
export const APPROVAL_ISSUE_ROUTES = [
  'POST /tour/issue',
  'GET /tour/:vchNo',
  'PUT /tour/:vchNo',
  'DELETE /tour/:vchNo',
  'GET /tour/:vchNo/print',
  // F1 voucher list (TR_APR_ISU.cs:6906), Excel export (:8194) and the line picture (:7135).
  'GET /tour/list',
  'POST /tour/excel',
  'GET /tour/image',
  // B249: the tag pick's ItRate from the rate master (TR_APR_ISU.cs:5073-5111).
  'GET /tour/tag-rate',
  // The grids' column setup and the user's employee (:3287-3311, :5754-5758), and F1 in the Design cell (:4403-4473).
  'GET /tour/entry-helps',
  'GET /tour/design-help',
] as const;

export const APPROVAL_RETURN_ROUTES = [
  'GET /tour/:vchNo/lines',
  'POST /tour/return',
  'GET /tour/return/:vchNo',
  'PUT /tour/return/:vchNo',
  'DELETE /tour/return/:vchNo',
  'GET /tour/return/:vchNo/print',
  // F1 voucher list (TR_APR_ISU.cs:6906), the Isu No picker (:7572) and import (:7599), the Tag No scan across
  // the party's issues (:4741), Excel export (:8194) and the line picture (:7135).
  'GET /tour/return/list',
  'GET /tour/return/pending-issues',
  'GET /tour/return/source',
  'GET /tour/return/pending-tags',
  'POST /tour/return/excel',
  'GET /tour/return/image',
  'GET /tour/return/entry-helps',
  'GET /tour/return/design-help',
] as const;

/** AprBill needs the selected menu's print right (TR_APR_ISU.cs:6712-6717), and so does btnExel (:8197-8199). */
export const APPROVAL_PRINT_ROUTES = [
  'GET /tour/:vchNo/print',
  'GET /tour/return/:vchNo/print',
  'POST /tour/excel',
  'POST /tour/return/excel',
] as const;
