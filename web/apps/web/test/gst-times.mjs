/** Measurement only, not for main. B436: every GST question of the year by main's code and by the new code, same shop. */
import { isDeepStrictEqual } from 'node:util';

const at = (name) => import(`../../api/dist/modules/reports/${name}.js`);

export async function gstTimes({ owner, app, tenant, start, today, log }) {
  const code = {
    main: { q: await at('gstReportQueriesMain'), p: await at('gstPrintDataMain') },
    new: { q: await at('gstReportQueries'), p: await at('gstPrintData') },
  };
  const [head] = await owner.$queryRawUnsafe(
    `SELECT "CO_CODE" c,"LC_CODE" l,"CO_YEAR" y FROM "SL_DATA" WHERE tenant_id=$1 ORDER BY "CO_YEAR" DESC LIMIT 1`,
    tenant,
  );
  const input = {
    ...{ tenantId: tenant, coCode: head.c, lcCode: head.l, coYear: head.y },
    ...{ fromDate: start, toDate: today, view: 'gstr1' },
  };
  const questions = {
    'HSN': ({ q }, tx) => q.gstHsnRowsTx(tx, { ...input, section: 'HSN' }),
    ...Object.fromEntries(
      ['B2B', 'B2CL', 'B2CS', 'CDNR', 'CDNUR'].map((section) => [
        section,
        ({ q }, tx) => q.gstTaxRowsTx(tx, { ...input, section }),
      ]),
    ),
    ...Object.fromEntries(
      ['gstr1', 'gstr2', 'gstr3'].map((doc) => [
        `print ${doc}`,
        ({ p }, tx) => p.loadGstTaxRecords(tx, input, doc),
      ]),
    ),
  };
  const cols = (
    await owner.$queryRawUnsafe(
      `SELECT column_name c FROM information_schema.columns
        WHERE table_schema='public' AND table_name='YEAR_MAST' AND column_name<>'row_id'`,
    )
  ).map(({ c }) => `"${c}"`);
  for (const closed of [false, true]) {
    const when = closed ? 'closed year, every party changed' : 'open year';
    await app
      .$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe(`SELECT set_config('app.tenant_id',$1,true)`, tenant);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout='200s'`);
          if (closed) {
            await tx.$executeRawUnsafe(
              `INSERT INTO "YEAR_MAST" (${cols.join(',')})
               SELECT ${cols.map((c) => (c === '"CO_YEAR"' ? `'2099'` : c)).join(',')} FROM "YEAR_MAST"
                WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
              ...[tenant, input.coCode, input.coYear],
            );
            const n = await tx.$executeRawUnsafe(
              `UPDATE "AC_MAST" SET "AC_GST_TYPE"=CASE WHEN "AC_GST_TYPE"='I' THEN 'L' ELSE 'I' END WHERE tenant_id=$1`,
              tenant,
            );
            log(`GST ${when}: ${n} parties`);
          }
          for (const [name, ask] of Object.entries(questions)) {
            const took = {};
            const rows = {};
            for (const which of ['main', 'new']) {
              await tx.$executeRawUnsafe(`SET LOCAL jit=${which === 'new' ? 'off' : 'on'}`);
              const begun = performance.now();
              rows[which] = await ask(code[which], tx);
              took[which] = Math.round(performance.now() - begun);
            }
            log(
              `GST ${when} | ${name} | ${rows.new.length} rows | main ${took.main} ms | new ${took.new} ms | ${isDeepStrictEqual(rows.main, rows.new) ? 'same rows' : 'DIFFERENT'}`,
            );
          }
          throw new Error('rolled back');
        },
        { timeout: 900_000, maxWait: 20_000 },
      )
      .catch((e) => log(`GST ${when}: ${e.message.split('\n').at(-1)}`));
  }
}

/** Every question of the year with PostgreSQL's compiler on and off, twice each, in turns. */
export async function jitTimes({ owner, asked, get, log }) {
  const seen = new Map([...asked].map((url) => [url, { on: [], off: [] }]));
  for (const mode of ['on', 'off', 'off', 'on']) {
    await owner.$executeRawUnsafe(`ALTER SYSTEM SET jit=${mode}`);
    await owner.$queryRawUnsafe('SELECT pg_reload_conf()');
    await new Promise((r) => setTimeout(r, 1000));
    for (const [url, took] of seen) {
      const begun = performance.now();
      const status = await get(url).catch((e) => e.message.split('\n')[0]);
      took[mode].push(Math.round(performance.now() - begun));
      if (status !== 200) took.status = status;
    }
  }
  await owner.$executeRawUnsafe('ALTER SYSTEM RESET jit');
  await owner.$queryRawUnsafe('SELECT pg_reload_conf()');
  for (const [url, { on, off, status }] of seen)
    log(`JIT | ${url} | on ${on.join(' ')} | off ${off.join(' ')} | ${status ?? 200}`);
}
