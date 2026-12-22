-- Cash Received, Bank Received, Cash Payment and Bank Payment each get a right of their own (CPY-116, CRC-119, BPY-132,
-- BRC-129), as the desktop reads USER_SET under each menu's caption (MDI_FORM.cs:13963, :13992, :15882, :15911).
--
-- Until now one right covered the cash and the bank menu of a direction: the first row (lowest row_id) a user had at a
-- location under the web's name (Receipt, Payment) or either desktop caption. That row is copied to both menus, so every
-- user keeps the access of today; a rights grid can then separate them.
--
-- A user's rows are split only while one of them still has the old web name or the desktop's own main menu. After the copy
-- both rows stand under the main menu 'Cash / Bank', so a second run matches nothing and keeps what was separated since.
-- The migration role must see every tenant despite FORCE ROW LEVEL SECURITY.
BEGIN;

DO $preflight$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)
  ) THEN
    RAISE EXCEPTION 'cash and bank menu rights backfill requires a migration role with complete tenant visibility';
  END IF;
END
$preflight$;

SET LOCAL row_security=off;

CREATE TEMP TABLE cash_bank_right_names(old_name text, side text) ON COMMIT DROP;
INSERT INTO cash_bank_right_names VALUES
  ('RECEIPT','R'),('CASH RECEIVED','R'),('BANK RECEIVED','R'),
  ('PAYMENT','P'),('CASH PAYMENT','P'),('BANK PAYMENT','P');

CREATE TEMP TABLE cash_bank_shared_right ON COMMIT DROP AS
SELECT DISTINCT ON (u.tenant_id,u."CO_CODE",u."LC_CODE",u."USER_NAME",n.side) n.side,u.*
  FROM "USER_SET" u
  JOIN cash_bank_right_names n ON n.old_name=upper(btrim(coalesce(u."SUB_MENU",'')))
 WHERE EXISTS (
         SELECT 1 FROM "USER_SET" o
           JOIN cash_bank_right_names m ON m.old_name=upper(btrim(coalesce(o."SUB_MENU",''))) AND m.side=n.side
          WHERE o.tenant_id=u.tenant_id AND o."CO_CODE" IS NOT DISTINCT FROM u."CO_CODE"
            AND o."LC_CODE" IS NOT DISTINCT FROM u."LC_CODE" AND o."USER_NAME" IS NOT DISTINCT FROM u."USER_NAME"
            AND (m.old_name IN ('RECEIPT','PAYMENT') OR coalesce(o."MAIN_MENU",'')<>'Cash / Bank'))
 ORDER BY u.tenant_id,u."CO_CODE",u."LC_CODE",u."USER_NAME",n.side,u.row_id;

DELETE FROM "USER_SET" u
 USING cash_bank_shared_right s, cash_bank_right_names n
 WHERE n.old_name=upper(btrim(coalesce(u."SUB_MENU",''))) AND n.side=s.side AND u.tenant_id=s.tenant_id
   AND u."CO_CODE" IS NOT DISTINCT FROM s."CO_CODE" AND u."LC_CODE" IS NOT DISTINCT FROM s."LC_CODE"
   AND u."USER_NAME" IS NOT DISTINCT FROM s."USER_NAME";

INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","MAIN_SRNO","SUB_SRNO","USER_NAME","MAIN_MENU","SUB_MENU",
                       "FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
SELECT s.tenant_id,s."CO_CODE",s."LC_CODE",s."MAIN_SRNO",s."SUB_SRNO",s."USER_NAME",'Cash / Bank',c.caption,
       s."FRM_VIEW",s."FRM_EDIT",s."FRM_DELETE",s."FRM_PRINT"
  FROM cash_bank_shared_right s
  JOIN (VALUES ('R','Cash Received',1),('R','Bank Received',2),('P','Cash Payment',1),('P','Bank Payment',2))
       AS c(side,caption,at) ON c.side=s.side
 ORDER BY s.row_id,c.at;

COMMIT;
