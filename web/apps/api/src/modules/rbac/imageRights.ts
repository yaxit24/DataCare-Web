const TAG_FORMS = [
  'Inventory/Tag Print',
  'Inventory/Tag Opening',
  'Purchase/Purchase Invoice',
  'Purchase/Purchase Return',
  'Inventory/Tag Cancel',
  'Inventory/Tag Split',
];

/**
 * B287: the forms whose right opens the shared photograph routes. The desktop's image buttons sit on each form and ask
 * for no other form's right (TR_TAG_OPBL.cs:11742, :11803, :11924; TR_PURC.cs, TR_KR_ISU.cs, TR_TAG_CAN.cs, TR_TAG_SPLIT.cs),
 * so a tag's photograph opens with the right of any form that shows it, for the same action. Purchase Return only shows a
 * design's photograph. Every other record keeps the Tag Print right.
 */
export function imageForms(entityType: unknown, action: string): string[] {
  const type = String(entityType ?? 'TAG')
    .trim()
    .toUpperCase();
  if (type === 'TAG') return TAG_FORMS;
  if (type === 'DESIGN' && action === 'read')
    return ['Inventory/Tag Print', 'Purchase/Purchase Return'];
  return ['Inventory/Tag Print'];
}

export const isImageRoute = (routeUrl: string | undefined): boolean =>
  /^\/stock\/tag-image(\/(state|list))?$/.test(routeUrl ?? '');
