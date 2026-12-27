/** Runs as a company whose CO_MAST.CO_SNAME is UAE (DC_Main.MCo_SName), which offers Rate UnFix, and puts it back. */
export async function inUae(ctx, run) {
  const [was] = await ctx.rows(
    `SELECT "CO_SNAME"::text s FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
  );
  const write = (name) =>
    ctx.owner.$executeRawUnsafe(
      `UPDATE "CO_MAST" SET "CO_SNAME"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
      ctx.tenantId,
      name,
    );
  await write('UAE');
  try {
    return await run();
  } finally {
    await write(was.s);
  }
}
