/**
 * B433, B435: the returned lines of `SL_DETL_RTN`, each with its part of its credit note's tax (`note_tax`). The desktop's
 * reports read RTN_IT_TAX_AMT (RP_GST.cs:2719), which its Sales Return never fills (WEB-CHANGE, decided by the Mac,
 * 1 Jan 2027). The note's stored tax is shared by the value of the lines; each takes the difference of two rounded running
 * sums, so they add up to it exactly. `igst` says whether the note's tax is IGST, `saved_type` the Gst Type it was saved with.
 *
 * Lines and heads go through one sorted pass: the heads have no index on the voucher (docs/handbook/web/speed.md, B436).
 * `columns` are the line's columns the caller needs beside them, `lines` and `heads` the conditions on the two tables as `l`
 * and `s`, and `key` the columns that tell one note from another within them.
 */
export function returnedLinesSql({
  columns,
  lines,
  heads,
  key = ['CO_BOOK', 'VCH_NO'],
}: {
  columns: readonly string[];
  lines: string;
  heads: string;
  key?: readonly string[];
}): string {
  const list = (names: readonly string[], of: (name: string) => string) => names.map(of).join(',');
  const note = `PARTITION BY ${list(key, (name) => `u."${name}"`)}`;
  const upTo = (last: string) =>
    `COALESCE(round(MAX(u.tax) OVER (${note})*SUM(u.net) OVER (${note} ORDER BY u.sr
       ROWS BETWEEN UNBOUNDED PRECEDING AND ${last})/NULLIF(SUM(u.net) OVER (${note}),0),2),0)`;
  return `SELECT * FROM (
         SELECT u.*,bool_or(u.header_igst) OVER (${note}) AS igst,max(u.head_type) OVER (${note}) AS saved_type,
                CASE WHEN u.own_tax<>0 THEN u.own_tax
                     ELSE ${upTo('CURRENT ROW')}-${upTo('1 PRECEDING')} END AS note_tax
           FROM (
             SELECT TRUE AS is_line,l."SR_NO"::numeric AS sr,${list(key, (name) => `l."${name}"`)},
                    ${list(columns, (name) => `l."${name}"`)},
                    COALESCE(l."NET_AMT",0)::numeric AS net,COALESCE(l."RTN_IT_TAX_AMT",0)::numeric AS own_tax,
                    NULL::numeric AS tax,NULL::boolean AS header_igst,NULL::text AS head_type
               FROM "SL_DETL_RTN" l WHERE ${lines}
             UNION ALL
             SELECT NULL,0,${list(key, (name) => `s."${name}"`)},${list(columns, () => 'NULL')},0,0,
                    COALESCE(s."TAX_AMT",0)::numeric,COALESCE(s."IGST_TAX",0)<>0,s."AC_GST_TYPE"::text
               FROM "SL_DATA" s WHERE ${heads}
           ) u
       ) n WHERE n.is_line IS NOT NULL`;
}
