/** Measurement only, not for main: the HSN question of the whole year, by main's query and by B433's, in the same shop. */
export async function hsnTimes({ owner, app, tenant, start, today, log }) {
  const queries = {
    main: (await import('../../api/dist/modules/reports/gstReportQueriesMain.js')).gstHsnRowsTx,
    b433: (await import('../../api/dist/modules/reports/gstReportQueries.js')).gstHsnRowsTx,
  };
  const [head] = await owner.$queryRawUnsafe(
    `SELECT "CO_CODE" c,"LC_CODE" l,"CO_YEAR" y FROM "SL_DATA" WHERE tenant_id=$1 ORDER BY "CO_YEAR" DESC LIMIT 1`,
    tenant,
  );
  const input = {
    ...{ tenantId: tenant, coCode: head.c, lcCode: head.l, coYear: head.y },
    ...{ fromDate: start, toDate: today, view: 'gstr1', section: 'HSN' },
  };
  const inTenant = (run) =>
    app.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`SELECT set_config('app.tenant_id',$1,true)`, tenant);
        await tx.$executeRawUnsafe(`SET LOCAL statement_timeout='90s'`);
        return run(tx);
      },
      { timeout: 120_000, maxWait: 20_000, isolationLevel: 'RepeatableRead' },
    );
  const measure = async (when) => {
    const stats = await owner.$queryRawUnsafe(
      `SELECT relname t,n_live_tup::int live,n_mod_since_analyze::int changed,last_analyze::text a,last_autoanalyze::text aa
         FROM pg_stat_user_tables WHERE relname IN ('SL_DATA','SL_DETL','SL_DETL_RTN','LBR_ISU_DETL','TAX_DATA') ORDER BY 1`,
    );
    for (const s of stats) log(`HSN ${when} statistics ${JSON.stringify(s)}`);
    for (const [name, ask] of Object.entries(queries)) {
      let asked;
      await ask({ $queryRawUnsafe: async (...all) => ((asked = all), []) }, input);
      const [sql, ...params] = asked;
      for (const how of ['EXPLAIN', 'EXPLAIN (ANALYZE, BUFFERS)']) {
        const at = performance.now();
        try {
          const plan = await inTenant((tx) => tx.$queryRawUnsafe(`${how} ${sql}`, ...params));
          log(`HSN ${when} ${name} ${how}: ${Math.round(performance.now() - at)} ms`);
          for (const row of plan) console.log(`PLAN ${when} ${name} | ${Object.values(row)[0]}`);
        } catch (error) {
          log(`HSN ${when} ${name} ${how}: failed after ${Math.round(performance.now() - at)} ms: ${error.message.split('\n').at(-1)}`);
        }
      }
      for (let i = 0; i < 2; i++) {
        const at = performance.now();
        const done = await inTenant((tx) => ask(tx, input)).then(
          (rows) => `${rows.length} rows`,
          (error) => `failed: ${error.message.split('\n').at(-1)}`,
        );
        log(`HSN ${when} ${name} plain ${i + 1}: ${Math.round(performance.now() - at)} ms, ${done}`);
      }
    }
  };
  await measure('as it stands');
  await owner.$executeRawUnsafe('ANALYZE');
  await measure('after ANALYZE');
  // The same question once a later year exists (B334 reads the Gst Type each bill was saved with). Rolled back.
  const cols = (
    await owner.$queryRawUnsafe(
      `SELECT column_name c FROM information_schema.columns
        WHERE table_schema='public' AND table_name='YEAR_MAST' AND column_name<>'row_id'`,
    )
  ).map(({ c }) => `"${c}"`);
  for (const [name, ask] of Object.entries(queries)) {
    const at = performance.now();
    await app
      .$transaction(
        async (tx) => {
          await tx.$executeRawUnsafe(`SELECT set_config('app.tenant_id',$1,true)`, tenant);
          await tx.$executeRawUnsafe(`SET LOCAL statement_timeout='90s'`);
          const made = await tx.$executeRawUnsafe(
            `INSERT INTO "YEAR_MAST" (${cols.join(',')})
             SELECT ${cols.map((c) => (c === '"CO_YEAR"' ? `'2099'` : c)).join(',')} FROM "YEAR_MAST"
              WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR"=$3`,
            ...[tenant, input.coCode, input.coYear],
          );
          let asked;
          await ask({ $queryRawUnsafe: async (...all) => ((asked = all), []) }, input);
          const [sql, ...params] = asked;
          const plan = await tx.$queryRawUnsafe(`EXPLAIN (ANALYZE, BUFFERS) ${sql}`, ...params);
          log(`HSN closed year ${name} (${made} later year): ${Math.round(performance.now() - at)} ms`);
          for (const row of plan) console.log(`PLAN closed ${name} | ${Object.values(row)[0]}`);
          throw new Error('rolled back');
        },
        { timeout: 120_000, maxWait: 20_000 },
      )
      .catch((e) =>
        log(`HSN closed year ${name}: ${Math.round(performance.now() - at)} ms, ${e.message.split('\n').at(-1)}`),
      );
  }
}
