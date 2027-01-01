-- B437: PostgreSQL 16 lets only a table's owner (or a superuser) ANALYZE it; for the runtime role it skips the table with a
-- warning, so Data Refresh counted nothing. This function runs as the tables' owner. It takes no argument, names no table
-- the caller could choose, returns only how many tables it counted, and does nothing but ANALYZE: no row is read out or changed.
CREATE OR REPLACE FUNCTION public.datacare_refresh_statistics()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
DECLARE
  v_table regclass;
  v_counted integer := 0;
BEGIN
  FOR v_table IN
    SELECT relation.oid::regclass
      FROM pg_catalog.pg_class relation
      JOIN pg_catalog.pg_namespace namespace ON namespace.oid=relation.relnamespace
     WHERE namespace.nspname='public'
       AND relation.relkind='r'
       AND pg_catalog.pg_get_userbyid(relation.relowner)=current_user
     ORDER BY relation.relname
  LOOP
    -- A table that a restore or another ANALYZE holds is left out: waiting for it could take minutes.
    BEGIN
      EXECUTE format('LOCK TABLE %s IN SHARE UPDATE EXCLUSIVE MODE NOWAIT',v_table);
      EXECUTE format('ANALYZE %s',v_table);
      v_counted := v_counted+1;
    EXCEPTION
      WHEN lock_not_available THEN NULL;
    END;
  END LOOP;
  RETURN v_counted;
END
$function$;

REVOKE ALL ON FUNCTION public.datacare_refresh_statistics() FROM PUBLIC;
DO $grant$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='app_user') THEN
    GRANT EXECUTE ON FUNCTION public.datacare_refresh_statistics() TO app_user;
  END IF;
END
$grant$;
