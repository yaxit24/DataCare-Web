-- The employee of a purchase tag. TR_PURC saves its tag grid's EmpCod cell to BAR_DETL.EMP_CODE (TR_PURC.cs:13006) and reads
-- it back when the bill is opened (:12218); the web had no such column, so the cell of an imported tag was lost.
ALTER TABLE "BAR_DETL" ADD COLUMN IF NOT EXISTS "EMP_CODE" varchar(10);
