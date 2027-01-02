import { APP_NAME } from '@datacare/core';

/** The pages of our own console: plain HTML with forms, no script. */
export const escape = (value: unknown): string =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

export const STYLE = `body{font:15px/1.5 system-ui,sans-serif;margin:0;color:#1c2430;background:#f4f6fa}
header{background:#16264a;color:#fff;padding:10px 24px;display:flex;gap:16px;align-items:center}
header b{flex:1}header a{color:#fff}main{max-width:1100px;margin:0 auto;padding:20px 24px}
table{border-collapse:collapse;width:100%;background:#fff}th,td{text-align:left;padding:7px 10px;border-bottom:1px solid #dde3ec;vertical-align:top}
td.n,th.n{text-align:right}input{font:inherit;padding:6px 8px;border:1px solid #b9c3d3;border-radius:4px}
button{font:inherit;padding:6px 12px;border:1px solid #1f4e9e;border-radius:4px;background:#1f4e9e;color:#fff;cursor:pointer}
label{display:block;margin:10px 0}label input{display:block;width:320px;max-width:100%}
.note{background:#fff6dd;padding:10px 14px;border-radius:4px}.bad{background:#fbe9e7;color:#8f1d12;padding:10px 14px;border-radius:4px}
.secret{font:20px/1.6 ui-monospace,Consolas,monospace;background:#fff;padding:8px 14px;border:1px solid #b9c3d3;display:inline-block}`;

export const STATE_NAMES: Readonly<Record<string, string>> = {
  trialing: 'Open',
  active: 'Open',
  grace: 'Open',
  read_only: 'Only reading',
  suspended: 'Suspended',
  closed: 'Closed',
};
const ACTION_NAMES: Readonly<Record<string, string>> = {
  'shop-signed-up': 'Shop made on the sign-up page',
  'shop-suspended': 'Suspended',
  'shop-reopened': 'Opened again',
  'password-reset': 'New password given',
};

const moment = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});
const at = (value: Date | null): string => (value ? moment.format(value) : 'never');

const page = (title: string, body: string, operator?: string): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escape(title)} - ${escape(APP_NAME)} console</title><style>${STYLE}</style></head><body>
<header><b>${escape(APP_NAME)} console</b>${
  operator
    ? `<a href="/">Shops</a><span>${escape(operator)}</span><form method="post" action="/sign-out"><button>Sign out</button></form>`
    : ''
}</header><main><h1>${escape(title)}</h1>${body}</main></body></html>`;

const problem = (text?: string): string =>
  text ? `<p class="bad" role="alert">${escape(text)}</p>` : '';

export const signInPage = (error?: string): string =>
  page(
    'Sign in',
    `${problem(error)}<form method="post" action="/sign-in">
<label>Name <input name="name" autocomplete="username" required autofocus></label>
<label>Password <input name="password" type="password" autocomplete="current-password" required></label>
<button>Sign in</button></form>`,
  );

export interface ShopRow {
  tenantId: string;
  shopName: string;
  status: string;
  createdAt: Date;
  companies: number;
  users: number;
  lastUsedAt: Date | null;
  daysUsed: number;
}

export const shopsPage = (
  operator: string,
  shops: readonly ShopRow[],
  look: { search: string; page: number; more: boolean; total: number },
): string => {
  const to = (number: number) =>
    `/?${escape(new URLSearchParams({ search: look.search, page: String(number) }))}`;
  return page(
    'Shops',
    `<form method="get" action="/"><input name="search" aria-label="Search" placeholder="Shop, user name, mobile or e-mail" size="40" value="${escape(look.search)}"> <button>Search</button></form>
<p>${look.total} ${look.total === 1 ? 'shop' : 'shops'}</p>
<table><thead><tr><th>Shop</th><th>State</th><th>Since</th><th class="n">Companies</th><th class="n">Users</th><th>Last used</th><th class="n">Days used of the last 30</th></tr></thead><tbody>${shops
      .map(
        (s) =>
          `<tr><td><a href="/shops/${escape(encodeURIComponent(s.tenantId))}">${escape(s.shopName)}</a></td><td>${escape(STATE_NAMES[s.status] ?? s.status)}</td><td>${at(s.createdAt)}</td><td class="n">${s.companies}</td><td class="n">${s.users}</td><td>${at(s.lastUsedAt)}</td><td class="n">${s.daysUsed}</td></tr>`,
      )
      .join('')}</tbody></table>
<p>${look.page > 1 ? `<a href="${to(look.page - 1)}">Earlier page</a> ` : ''}${look.more ? `<a href="${to(look.page + 1)}">Next page</a>` : ''}</p>`,
    operator,
  );
};

export interface ShopDetail {
  shop: ShopRow;
  contacts: Array<{ kind: string; value: string }>;
  administrators: Array<{ login: string; companies: string; paused: boolean; mustChange: boolean }>;
  events: Array<{ at: Date; actor: string; action: string; detail: Record<string, unknown> }>;
}

export const shopPage = (operator: string, detail: ShopDetail, error?: string): string => {
  const { shop } = detail;
  const here = `/shops/${escape(encodeURIComponent(shop.tenantId))}`;
  const shut = shop.status === 'suspended' || shop.status === 'closed';
  const seen = `<input type="hidden" name="seen" value="${escape(shop.status)}">`;
  return page(
    shop.shopName,
    `${problem(error)}<p>State: <b>${escape(STATE_NAMES[shop.status] ?? shop.status)}</b>. Made ${at(shop.createdAt)}, last used ${at(shop.lastUsedAt)}, used on ${shop.daysUsed} of the last 30 days. Companies: ${shop.companies}, users: ${shop.users}.</p>
<p>${detail.contacts.map((c) => `${c.kind === 'mobile' ? 'Mobile' : 'E-mail'}: ${escape(c.value)}`).join('<br>')}</p>
${
  shut || shop.status === 'read_only'
    ? `<form method="post" action="${here}/reopen">${seen}<button>Open again</button></form>`
    : ''
}${
      shut
        ? ''
        : `<h2>Suspend</h2><p>Only an administrator of the shop can then sign in, and only to take a backup. Nothing is deleted.</p>
<form method="post" action="${here}/suspend">${seen}<label>Reason (kept in the history) <input name="reason" required maxlength="200"></label><button>Suspend</button></form>`
    }
<h2>Administrators</h2>
<p>A new password is for somebody who is locked out. Be sure who is asking: call the number above. The old password and every open session of the name end at once.</p>
<table><thead><tr><th>User name</th><th>Companies</th><th></th><th></th></tr></thead><tbody>${detail.administrators
      .map(
        (a) =>
          `<tr><td>${escape(a.login)}</td><td>${escape(a.companies)}</td><td>${[a.paused ? 'paused in the shop' : '', a.mustChange ? 'must set a password' : ''].filter(Boolean).join(', ')}</td><td><form method="post" action="${here}/password"><input type="hidden" name="login" value="${escape(a.login)}"><label>Who asked, and how you made sure (kept in the history) <input name="reason" required maxlength="200" size="40"></label> <button>New password</button></form></td></tr>`,
      )
      .join('')}</tbody></table>
<h2>History</h2>
<table><thead><tr><th>When</th><th>Who</th><th>What</th></tr></thead><tbody>${detail.events
      .map(
        (e) =>
          `<tr><td>${at(e.at)}</td><td>${escape(e.actor)}</td><td>${escape(ACTION_NAMES[e.action] ?? e.action)}${[
            e.detail.login,
            e.detail.reason,
          ]
            .filter((value) => typeof value === 'string')
            .map((value) => `: ${escape(value)}`)
            .join('')}</td></tr>`,
      )
      .join('')}</tbody></table>`,
    operator,
  );
};

export const newPasswordPage = (
  operator: string,
  made: { tenantId: string; login: string; password: string },
): string =>
  page(
    'New password',
    `<p>For <b>${escape(made.login)}</b>:</p><p class="secret" data-testid="new-password">${escape(made.password)}</p>
<p class="note">It is shown this once and kept nowhere. The user must set an own password at the next sign-in.</p>
<p><a href="/shops/${escape(encodeURIComponent(made.tenantId))}">Back to the shop</a></p>`,
    operator,
  );

export const plainPage = (title: string, text: string, operator?: string): string =>
  page(title, `<p>${escape(text)}</p><p><a href="/">Shops</a></p>`, operator);
