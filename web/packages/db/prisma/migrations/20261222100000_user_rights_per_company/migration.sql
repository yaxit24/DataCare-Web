-- USER_SET rights are read per company: a login gets its own company's rows (rbac/authorization.ts, rbac/formRights.ts).
--
-- The desktop writes every USER_SET row with the literal company '01', whichever company the user belongs to
-- (MS_USER.cs:2012-2036, :2431; MS_UPDATE.cs:8657-8757), and reads it by location and user name only (MDI_FORM.cs:7041).
-- Rows loaded from a desktop database therefore name '01' (or no company) for the users of every company, and the web used
-- them for all of them. Each active login that has no rights of its own in its company at a location receives a copy of the
-- rights it was using there: for every menu the row that was read first (lowest row_id), in the same order.
--
-- No row is changed or removed. A login that already has rights in its company keeps exactly those. A second run matches
-- nothing. The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'user rights per company backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","MAIN_SRNO","SUB_SRNO","USER_NAME","MAIN_MENU","SUB_MENU",
                       "FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
SELECT c.tenant_id,c.co,c."LC_CODE",c."MAIN_SRNO",c."SUB_SRNO",c."USER_NAME",c."MAIN_MENU",c."SUB_MENU",
       c."FRM_VIEW",c."FRM_EDIT",c."FRM_DELETE",c."FRM_PRINT"
  FROM (SELECT DISTINCT ON (l.tenant_id,l."CO_CODE",u."USER_NAME",u."LC_CODE",
                            upper(btrim(coalesce(u."MAIN_MENU",''))),upper(btrim(coalesce(u."SUB_MENU",''))))
               l."CO_CODE" AS co,u.*
          FROM "LOGIN_MAST" l
          JOIN "USER_SET" u ON u.tenant_id=l.tenant_id AND u."USER_NAME"=l."LOGIN_NAME"
         WHERE l."LOGIN_ACTIVE"='Y' AND coalesce(btrim(l."CO_CODE"),'')<>'' AND u."LC_CODE" IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM "USER_SET" own
                            WHERE own.tenant_id=l.tenant_id AND own."CO_CODE"=l."CO_CODE"
                              AND own."LC_CODE"=u."LC_CODE" AND own."USER_NAME"=l."LOGIN_NAME")
         ORDER BY l.tenant_id,l."CO_CODE",u."USER_NAME",u."LC_CODE",
                  upper(btrim(coalesce(u."MAIN_MENU",''))),upper(btrim(coalesce(u."SUB_MENU",''))),u.row_id) c
 ORDER BY c.tenant_id,c.co,c.row_id;

COMMIT;
