/** The routes of the Sales Order form (TR_SALE_ORD), for routePolicy.ts. */
export const SALES_ORDER_ROUTES = [
  'GET /sales-orders/configuration',
  'GET /sales-orders/designs',
  'GET /sales-orders/settlement-accounts', // SOR-146, SOR-148: TR_SALE_ORD.cs:10930-10966
  'GET /sales-orders/design-image',
  'PUT /sales-orders/:vchNo',
  'GET /sales-orders/:vchNo/image',
  'POST /sales-orders/:vchNo/image',
  'POST /sales-orders/:vchNo/design-issue', // SOR-073: TR_SALE_ORD.cs:7297-7303
  'DELETE /sales-orders/:vchNo/image',
  'POST /sales-orders',
  'GET /sales-orders',
  'GET /sales-orders/:vchNo',
  'DELETE /sales-orders/:vchNo',
  'GET /sales/order-confirmation',
];
