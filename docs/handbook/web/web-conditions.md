# Web conditions

The desktop runs on one computer, on its own database. The web has a line that can drop, a browser with a Back button,
a login that can end, and more than one user on the same company. This page says what holds under each of these
conditions, for every Lite menu that writes data, and where the rule lives.

## The rules, and where they are

| Condition                                 | Rule                                                                                                                                                                                                                                                                 | Code                                                                                        |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Save or Delete pressed twice              | The second press joins the first request; one request leaves the browser. A different entry sent while the first is under way is refused with a message                                                                                                              | `web/apps/web/lib/saveCommand.ts`                                                           |
| The request or its answer is lost         | The entry stays on the screen. The next Save sends the same `Idempotency-Key`; the server answers a request it already carried out from its receipt                                                                                                                  | `web/apps/web/lib/saveCommand.ts`, `web/apps/api/src/modules/shared/idempotency.ts`         |
| The entry is changed after a lost answer  | The server names the voucher that was saved; nothing is written until Save is pressed once more                                                                                                                                                                      | `web/apps/api/src/modules/shared/idempotency.ts`                                            |
| Which writes carry a key                  | One table for the browser and the server                                                                                                                                                                                                                             | `web/packages/core/src/guardedCommands.ts`                                                  |
| The login ended                           | The entry stays. After signing in again in another tab, to the same company, year and data type, Save goes through; to another one it is refused                                                                                                                     | `web/apps/web/lib/api.ts`                                                                   |
| The answer to a login refresh is lost     | The page asks again under the same number within a minute and stays signed in. Any other use of an exchanged token ends the session                                                                                                                                  | `web/apps/web/lib/refreshLock.ts`, `web/apps/api/src/modules/auth/sessionContextRefresh.ts` |
| A look-up answers late | On the desktop a key pressed while a code is looked up waits in the message queue. On the screens listed in `SCREENS` keys after Enter or Tab wait for that look-up and then go in their order; a sign shows it from 300 ms on, and Esc, a refusal or 5 seconds without an answer end it, with a line that says the waiting keys were not taken. Save waits until every look-up of the screen is answered. Each held key does in its box what the browser does with it, a paste keeps its place among them, and one that cannot be played is said, never dropped in silence. Letters of an input method at work (a Gujarati IME, a telephone's keyboard) are not held: the browser gives no single keys there. An item code left by a click and typed over before its answer gives Print Name the new item's name (after a quick answer it keeps the first one's, as on the desktop). An answer fills the row and bill it was asked for, or nothing, and leaves the cursor where the operator put it | `web/apps/web/lib/keyQueue.ts`, `web/apps/web/lib/playKey.ts`, `web/apps/web/lib/pendingLookups.ts` |
| Two users on one record                   | A change or a delete carries the version that was read; the second one gets `409` and a message                                                                                                                                                                      | `web/apps/api/src/modules/vouchers/version.ts`                                              |
| Two users on one tag, advance or number   | Locks inside the voucher's transaction; the second is refused, or gets the next number                                                                                                                                                                               | `web/apps/api/src/modules/vouchers/numbering.ts` and each writer                            |
| Two tabs on different companies or years  | Each request names the company its page was opened for; a page whose login moved to another company stops                                                                                                                                                            | `web/apps/web/lib/pageContext.ts`                                                           |
| The database refuses, or the server stops | One transaction for each command, the receipt included                                                                                                                                                                                                               | `web/apps/api/src/modules/shared/idempotencyContext.ts`                                     |
| Back, reload, close                       | The first Back stays and says so in a line, the second leaves; for reload and close the browser asks. The program's own keys (Esc, F-keys, menu) are not held up. On the entry forms of Lite the entry waits in its menu instead (`web/apps/web/lib/keptScreens.ts`) | `web/apps/web/components/UnsavedEntryGuard.tsx`                                             |
| A print in a new tab is refused           | The tab shows a plain page with the same status and the sentence the screens show (the list `PLAIN_TEXT` in `@datacare/core`), not the JSON; a signed-out tab links to sign in. The app's own calls keep the JSON                                                    | `web/apps/api/src/modules/shared/refusalPage.ts`                                            |

## Menu against condition

`key`: the write carries an Idempotency-Key. `version`: a stale change or delete is refused. `lock`: two at the same moment
run one after the other. `same`: doing it twice gives the same result. The columns "Lost login" and "Back, reload, close"
hold for every screen through the shared code above and are not repeated.

| Menu                                                       | Twice / lost answer                                  | Two users, one record                     | Two users, one source            | Database refuses                                      |
| ---------------------------------------------------------- | ---------------------------------------------------- | ----------------------------------------- | -------------------------------- | ----------------------------------------------------- |
| Sales                                                      | key                                                  | version                                   | tag, order advance, number: lock | nothing left                                          |
| Wh Sales                                                   | key                                                  | version                                   | tag, number: lock                | nothing left                                          |
| Sales Order                                                | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Sales Return                                               | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Purchase                                                   | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Purchase Rtn                                               | key                                                  | version                                   | tag, number: lock                | nothing left                                          |
| Approval Isu                                               | key                                                  | version                                   | tag, number: lock                | nothing left                                          |
| Approval Rtn                                               | key                                                  | version                                   | issue line, number: lock         | nothing left                                          |
| Fine Jv Entry                                              | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Cash Received, Bank Received                               | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Cash Payment, Bank Payment                                 | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Contra Entry                                               | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Order Cancel                                               | key                                                  | version                                   | advance, number: lock            | nothing left                                          |
| Tag Opening, Only Tag Entry                                | key                                                  | version                                   | number: lock                     | nothing left                                          |
| Tag Cancel                                                 | key                                                  | version                                   | tag, number: lock                | nothing left                                          |
| Stock Adjust                                               | key                                                  | version                                   | tag, number: lock                | nothing left                                          |
| Item Opening                                               | key                                                  | version                                   | one sheet for each metal         | nothing left                                          |
| Party Opening                                              | key                                                  | version                                   | one opening for each party       | nothing left                                          |
| Daily Rate                                                 | key                                                  | version                                   | one day for each location        | nothing left                                          |
| Party, Address, Item, Group, Product, Tax, Employee, Books | key                                                  | version                                   | code: refused if taken           | one transaction                                       |
| Data Import                                                | key                                                  | not applicable                            | lock                             | one transaction                                       |
| Company                                                    | same                                                 | version                                   | lock                             | one transaction                                       |
| Auto Item                                                  | same                                                 | not applicable                            | lock                             | one transaction                                       |
| Users                                                      | same; a second create is refused                     | the last save stays                       | lock                             | one transaction                                       |
| Users, rights per menu                                     | same                                                 | the last save stays, each right once      | lock                             | one transaction                                       |
| Settings                                                   | same                                                 | each keeps what it changed                | lock on the columns              | one transaction each for the settings and the columns |
| Balance Transfer                                           | same (the target is written again)                   | not applicable                            | lock                             | one transaction                                       |
| Data Refresh                                               | same (an applied check is answered again)            | refused if the data moved since the check | lock on each voucher             | one transaction                                       |
| Year Create                                                | same: the year is written again, as the desktop does | the last save stays                       | lock                             | one transaction                                       |

## Tests

- `web/apps/api/test/webConditions.routes.db.test.ts`: every voucher menu over its own route, for double saves, lost
  answers, two users, two numbers and a database that refuses each written table in turn; tags, advances, masters and
  openings; an account refresh beside a save.
- `web/apps/api/test/rightsAtOnce.db.test.ts`: two administrators on one user's rights and on Settings, and a save that stops in the
  middle there.
- `web/apps/web/test/saveCommand.test.ts`: the browser's side (joining, keys, versions, messages, sign-in, Back).
- `web/apps/web/test/features/modules/webConditions.mjs`: the same on a real screen, with the line cut in the browser.
- `web/apps/web/test/features/modules/webConditionsNew.mjs`: User Create, rights per menu, Settings, and a sale with its print for a
  user made on User Create and for one with the desktop's own rights rows.
- `web/apps/web/test/features/modules/lateAnswers.mjs`: one voucher entered with quick answers, then blindly with the same keys and
  every answer 60, 120, 300 ms and 2 s late and in the reverse order: the same rows each time (`late-answers.*`). With
  `FEATURE_E2E_LATE_MS=300` every case of a module runs with late answers.
- `web/apps/web/test/server-stop.real-stack.mjs`: the server process is killed twenty times while five menus save at once;
  each voucher is in the books whole or not at all, and the same saves sent again after the restart write nothing twice.
  A save of Update User Right, of the Settings and of their grid columns goes with them: all of it stands, or nothing.
- `web/apps/api/test/idempotencyRoutePolicy.test.ts`: which writes must carry a key.

A new voucher or master gets its create, change and delete in `guardedCommands.ts` and a row in
`webConditions.routes.db.test.ts`.

## Open points

- Users and Year Create: two administrators who change the same user or year at once are not told; the last save stays.
- The browsers' lock that lets one tab at a time renew the login works on `https` and `localhost` only. On a plain
  `http` address two tabs that renew at the same moment can both be signed out; the entry stays and can be saved after
  signing in again.
- The voucher number box and the search boxes do not count as an entry, so Back leaves at once after typing there.
- A page that is reloaded or closed after a lost answer has lost its key: look for the voucher in the list first.
