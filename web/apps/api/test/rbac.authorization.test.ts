import { describe, expect, it, vi } from 'vitest';
import {
  authorizeForm,
  canonicalAllowedForms,
  FormForbiddenError,
  type Principal,
} from '../src/modules/rbac/authorization.js';
import { routePolicyFor } from '../src/modules/rbac/routePolicy.js';

const user: Principal = {
  loginName: 'USER1',
  loginCoCode: '01',
  role: 'USER',
  isAdmin: false,
  rights: { userUpdate: false, userDelete: false, userPrint: false },
  passwordResetRequired: false,
};
const admin: Principal = {
  ...user,
  loginName: 'ABC',
  role: 'ADMIN',
  isAdmin: true,
  rights: { userUpdate: true, userDelete: true, userPrint: true },
};

function db(rows: unknown[]) {
  const tx = {
    $executeRawUnsafe: vi.fn().mockResolvedValue(1),
    $queryRawUnsafe: vi.fn().mockResolvedValue(rows),
  };
  return { prisma: { $transaction: (fn: (arg: typeof tx) => unknown) => fn(tx) }, tx };
}

describe('per-form authorization', () => {
  it('fails closed for a non-admin with no USER_SET row', async () => {
    const { prisma } = db([]);
    await expect(
      authorizeForm(prisma, {
        tenantId: 't1',
        coCode: '01',
        lcCode: '02',
        principal: user,
        form: 'Sales/Sales Invoice',
        action: 'read',
      }),
    ).rejects.toBeInstanceOf(FormForbiddenError);
  });

  it('allows only an explicit administrator to bootstrap without USER_SET rows', async () => {
    const { prisma, tx } = db([]);
    await expect(
      authorizeForm(prisma, {
        tenantId: 't1',
        coCode: '01',
        lcCode: '02',
        principal: admin,
        form: 'Utilities/Users & Rights',
        action: 'update',
        adminOnly: true,
      }),
    ).resolves.toMatchObject({ form: 'Utilities/Users & Rights', action: 'update' });
    expect(tx.$queryRawUnsafe).not.toHaveBeenCalled();
  });

  // The desktop has no right for adding: MS_YEAR asks Edit for an existing year only (MS_YEAR.cs:1146-1151) and BtmSchm asks
  // none (BtmSchm.cs:1871-1881), so whoever may open the menu makes a year and runs a transfer.
  it.each([
    '/years',
    '/balance-transfer/ac-balance',
    '/balance-transfer/item-stock',
    '/balance-transfer/tag-stock',
    '/balance-transfer/sales-order',
    '/balance-transfer/approval',
    '/balance-transfer/bill-os',
    '/balance-transfer/bill-orna-isu',
    '/balance-transfer/item-lot',
  ])('POST %s needs the menu only', async (path) => {
    const policy = routePolicyFor('POST', path) as { action: 'create'; form: string };
    expect(policy.action).toBe('create');
    const { prisma } = db([{ FRM_VIEW: 'Y', FRM_EDIT: 'N', FRM_DELETE: 'N', FRM_PRINT: 'N' }]);
    const input = { tenantId: 't1', coCode: '01', lcCode: '02', principal: user };
    await expect(
      authorizeForm(prisma, { ...input, form: 'Company/Balance TrFr', action: policy.action }),
    ).resolves.toBeDefined();
  });

  it('uses View for new entry but requires Edit for modification, as desktop does', async () => {
    const { prisma, tx } = db([{ FRM_VIEW: 'Y', FRM_EDIT: 'N', FRM_DELETE: 'N', FRM_PRINT: 'Y' }]);
    await expect(
      authorizeForm(prisma, {
        tenantId: 't1',
        coCode: '01',
        lcCode: '02',
        principal: user,
        form: 'Sales/Sales Invoice',
        action: 'create',
      }),
    ).resolves.toBeDefined();
    await expect(
      authorizeForm(prisma, {
        tenantId: 't1',
        coCode: '01',
        lcCode: '02',
        principal: user,
        form: 'Sales/Sales Invoice',
        action: 'update',
      }),
    ).rejects.toBeInstanceOf(FormForbiddenError);
    const authCall = tx.$queryRawUnsafe.mock.calls.find((call) =>
      String(call[0]).includes('FROM "USER_SET"'),
    );
    expect(authCall?.[1]).toBe('02');
    expect(authCall?.[2]).toBe('USER1');
    expect(authCall?.[3]).toBe('01');
    expect(authCall).toContain('SALES'); // desktop alias for canonical Sales Invoice
  });

  it('requires admin role independently of a permissive row on admin-only routes', async () => {
    const { prisma } = db([{ FRM_VIEW: 'Y', FRM_EDIT: 'Y', FRM_DELETE: 'Y', FRM_PRINT: 'Y' }]);
    await expect(
      authorizeForm(prisma, {
        tenantId: 't1',
        coCode: '01',
        lcCode: '01',
        principal: user,
        form: 'Utilities/Users & Rights',
        action: 'read',
        adminOnly: true,
      }),
    ).rejects.toBeInstanceOf(FormForbiddenError);
  });

  it('canonicalizes desktop SUB_MENU aliases for navigation', () => {
    expect(canonicalAllowedForms([{ subMenu: 'Sales', view: true }])).toContain(
      'Sales/Sales Invoice',
    );
    expect(canonicalAllowedForms([{ subMenu: 'Sales', view: false }])).toEqual([]);
  });
});

it('session form actions honor desktop aliases, first row, view denial and non-Y grants like authorizeFormTx', async () => {
  const { resolveFormActions } = await import('../src/modules/rbac/formRights.js');
  const { prisma, tx } = db([
    { sm: 'Wh Sales', v: 'Y', d: 'N', p: 'TRUE' },
    { sm: 'Wholesale Sale', v: 'Y', d: 'Y', p: 'N' },
    { sm: 'Rate Cut', v: 'N', d: 'Y', p: 'Y' },
  ]);
  const actions = await resolveFormActions(
    prisma,
    { tenantId: 't1', coCode: '01', lcCode: '02' },
    'USER1',
  );
  expect(actions['Sales/Wholesale Sale']).toEqual({ canDelete: false, canPrint: true });
  expect(actions['Cash / Bank/Rate Cut (price fixing)']).toEqual({
    canDelete: false,
    canPrint: false,
  });
  const query = tx.$queryRawUnsafe.mock.calls.find((call) =>
    String(call[0]).includes('FROM "USER_SET"'),
  );
  expect(query?.slice(1)).toEqual(['02', 'USER1', '01']);
});
