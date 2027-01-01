export const EXPECTED_MIGRATIONS: ReadonlyArray<{
  name: string;
  checksum: string;
}> = [
  {
    name: '20260627200423_init',
    checksum: 'c390ab923703889a96e87d08adb5e020cce8b210cf7cc2437969fa3e94ea3097',
  },
  {
    name: '20260714010000_schema_parity',
    checksum: '41f0641b86606851f2a48870c98136f6604fae850b7feff7447e15e5d2a6b1f4',
  },
  {
    name: '20260715010000_runtime_schema_security',
    checksum: '82a7fd3af8ac3259c3df66de4a1e9a154ed65957d3fcecbd3d3d46e2b99923e6',
  },
  {
    name: '20260715020000_schema_model_convergence',
    checksum: '776c66fee6407799fa2393fd9e4aee81461dca9dfefba4e1f56b479a1842901a',
  },
  {
    name: '20260715030000_authoritative_scope_rbac_sessions',
    checksum: '4d011ad562511873982957325ffc47b62ca5d824a25b312495c531c185ae873c',
  },
  {
    name: '20260715040000_transaction_integrity',
    checksum: '91f95a7af1ee8fa41b56cc4ed068e0107b91965d9db45912bc5ea2f4eb364545',
  },
  {
    name: '20260727010000_repair_image',
    checksum: '273493f985ce821a128ee6d2b10f91129ae78242cdf8873e8148eee168a39ef8',
  },
  {
    name: '20260727020000_melting_detail_parity',
    checksum: 'ea6d2267d2cf202f63445b33f9afa2b8cd8e42c9fd44031391b66524f529493e',
  },
  {
    name: '20260727030000_melting_mfg_linkage',
    checksum: '0557c5f869957e2edffaf09b014551613e7e63d99c170d520bfca8e1c7031428',
  },
  {
    name: '20260728010000_message_attempt_log',
    checksum: '6ace8aeaa4d29640e9e33c0505ea4dc95a2d153159143ebfcb258af59d1d2512',
  },
  // Added 2026-07-30. These four were applied but never pinned here, so the drift detector was blind to
  // them — a gap in the gate itself rather than in the schema. Checksums read from _prisma_migrations.
  {
    name: '20260730010000_data_repair_console',
    checksum: '6c5a23844987a9909a9ff0de90c6f3b9b4bc9d402ef2ef56c52c37e8c66bc06a',
  },
  {
    name: '20260730020000_tag_image_store',
    checksum: '1d33bffff5724307457d685bf6e7f7a6db7b0c07060f655cc4095aaa74a225bc',
  },
  {
    name: '20260730030000_entity_image_store',
    checksum: '772f68dec65312887af32c511b6f4278e1a81f1779788fcbc989cc44dca31ec3',
  },
  {
    name: '20260730040000_gold_mast_bank_account',
    checksum: '014e9928425e3b6d4f535022524f15abcdf4b77942c327e8a5c70b862ce142a5',
  },
  {
    name: '20260730050000_message_log_rls',
    checksum: '298e2dd8f3b511ae27c2302e8d3d546b06baf13346b6dabbe84a261bdf3449c6',
  },
  {
    // LEDR_KEY uniqueness the desktop enforces via PK_AC_DATA and the web lacked.
    name: '20260801160000_ledger_key_uniqueness',
    checksum: 'a5233b5115ef855e2bec6999e37fd4a59c58b563dacc27a69f75c0c7a6c7612b',
  },
  {
    // Corrects 226 columns that were varchar in Postgres while the desktop holds them as float or int.
    name: '20260801120000_column_type_parity',
    checksum: 'd90f7313519b2cd7a158a6ce55728e1d181807bfe2d8dc41506efffe55373413',
  },
  {
    // Provides least-privilege, transactional global sequence advancement for same-company restore.
    name: '20260829010000_company_restore_sequence_guard',
    checksum: '84afef22c62860d9227f6643e537aa5bd393ac93374f69a3b45d23374e609512',
  },
  {
    // Append-only company backup ledger plus the authority evidence a destructive data repair records.
    name: '20260830000000_data_repair_authority',
    checksum: 'ede47cc4821cf4c0aaf28f948788df8b900ecf2e753bb483c9b79d9878650ced',
  },
  {
    // UPI_DATA split identity uses the desktop SR_NO + ISR_NO key so one member line can carry multiple UPI tenders.
    name: '20260910010000_upi_data_split_key',
    checksum: '27a70022e5f51673fa2f1f086d1fd90723254f49ce74e3fdec31166cb4c18e7a',
  },
  {
    // MFG_ISU_REC.ITM_LOT preserves the item-lot column used by manufacturing issue/receive rows.
    name: '20260910020000_mfg_isu_rec_item_lot',
    checksum: '27f5ee541cd03769e2e1c4de4ba80f936414f9ea964e05dc0ea0eafb4ae788d4',
  },
  {
    // Desktop design-book style specification (MS_UPDATE.cs:6721).
    name: '20260911010000_design_detail_style',
    checksum: 'be9000ba6025d5623759473d1218e9e168eacc1229a46ef618c9bbed0682e2cb',
  },
  {
    // AC_DATA.ENTRY_TIME retains the voucher wall clock used by desktop balance cutoffs.
    name: '20260911020000_ledger_entry_timestamp',
    checksum: 'b6dd19d5450d9c9a6ddfe12521bfbfed1e327979f0d67b4d980e3d1c6e3a2061',
  },
  {
    // Preserve full saved order image identity without truncating existing keys.
    name: '20260911030000_order_image_identity',
    checksum: 'af42c4466169c9d325249855737870e404398ce69fbda486aaf3eafe307f5129',
  },
  {
    // Primary desktop component material-lot identity and owner, independently confirmed in EXE.
    name: '20260911040000_mfg_component_lot',
    checksum: 'd34052b7e193a51366dfbcd137e6b70dbaebc2d75a01e665d0d5a5fdf1e1f575',
  },
  {
    // MS_OPNCOMP sale/e-credit-note header ledger override.
    name: '20260911050000_sale_header_ledger',
    checksum: '2b94e2e048952bf2e3e9daaa7c0bf6c9e65713a3e55f84e9b862bd11f8f4a4e6',
  },
  {
    // Persist web photo revisions across replacement/deletion for concurrent saved-order clients.
    name: '20260911060000_image_revision',
    checksum: 'a18e61bcd3460005986fdca31ec8ff63bc010130f2fe73b838228f8850d29570',
  },
  {
    // MS_OPNCOMP:5844, incoming Return tag labour code retained independently from LBR_CODE.
    name: '20260911070000_sale_return_tag_labour_code',
    checksum: '585051aaa5d30794ff5248f3c370050cada7edfc2632cbd107dacac8353a9218',
  },
  {
    // Server context generations and explicit unknown ledger state; runtime lifecycle is separate.
    name: '20260912004500_session_context_epoch',
    checksum: 'b2ebec67672c219db30e547cb1b6b7346f49e94cc3c621a12610e1e54bf35b7d',
  },
  {
    // N18: web-provisioned Tag Transfer books move to the desktop's MAIN_BOOK 'TAG TRFR' / TAGTR (MDI_FORM.cs:8664).
    name: '20260929010000_tag_transfer_book',
    checksum: '2d2b1093737686d734ed7ae6117cba3cfefc3b48b5a55ea4d7cf8d3e3395c344',
  },
  {
    // Ac_Stock.Dm_PrRtn_Detl persists the counter code on each Purchase Return diamond/detail row.
    name: '20261001090000_dm_data_tbl_code',
    checksum: 'c09e3409f0c7cbd7cb6f6cc590ca829802280ba92f5eb26ca2fc2ec028eb5f19',
  },
  {
    // G82: repair web-provisioned GST tax masters to the desktop parent (SR_NO 0) + SGST/CGST/IGST shape.
    name: '20261002010000_tax_mast_parent_row',
    checksum: '444662274047749756cb5538c58167945a996169bdec550c65f37e00ba914b68',
  },
  {
    name: '20261031090000_book_tables_and_advance_slots',
    checksum: '289966d3b25b66efd6f6957f6ec58fcea91edbd6df6ff8bb014dd43a09e07849',
  },
  {
    name: '20261101090000_stock_adjust_book',
    checksum: 'd91d5f73bea67965575f00fa87969322f4c509c1cff9a210b5cf1f43b19ce87d',
  },
  {
    name: '20261102090000_ac_mast_party_columns',
    checksum: '149bbbfb4059aabb5d9020a352cc6bafb34ffd7b6d568a00181d508d9bf57f0e',
  },
  {
    name: '20261102120000_stock_adjust_legacy_numbering',
    checksum: '60a75cf235a57b858d637400c0617603a69937b4399aea7e57e5f9493fb95be2',
  },
  {
    // N229/G242: old web Approval names/links become desktop identity only with one BAR instance.
    name: '20261109090000_approval_book_identity',
    checksum: 'fb0eca467115825e7752b47ab3a0981cab8fe209e76042e5670c4afab525ef39',
  },
  {
    // TR_APR_ISU.cs:6223-6225 stores per-line approval discount percentage and amount.
    name: '20261109091500_approval_detail_discount',
    checksum: 'dc1b07c946d648de4210505936186b1c0c8b825fa0de2dd7c9da143218c689b1',
  },
  {
    // N52 (D18): Idempotency-Key receipts written in the voucher's own transaction.
    name: '20261109120000_api_command_receipt',
    checksum: '65761595951988799d746fdd0c1020fab5d16ff20ef11000153f50602f0cfec2',
  },
  {
    // WP-06 D34/D35: LOGIN_MAST active flag and per-account login back-off.
    name: '20261109150000_login_mast_active_backoff',
    checksum: 'b13f8ce87226403aa889cc662246a7dcdf64d9844cf3cf51ae2d253c5582d910',
  },
  {
    // WP-23 Balance TrFr: ITM_OPBL.CARRIED_FROM marks an Item Stock carry, which no stock reader adds.
    name: '20261122090000_itm_opbl_carried_from',
    checksum: 'd93584d312de4c25abd3cbde8ae75088a0116620392647d448fbb30d29c31116',
  },
  {
    // WP-23: legacy Year-End Close openings (ACOP / OPENING / voucher 1) carry the carried-opening marker.
    name: '20261122100000_legacy_year_end_openings_carried',
    checksum: '705c320177c899478749ca679fb5233e6dd265f26c46a53cc65bfc3f045b5b80',
  },
  {
    // WP-19: LBR_ISU_DETL per-line GST shares (TR_SALE_LBR.cs:9748-9830) the Gst Report HSN section sums.
    name: '20261122110000_labour_detail_gst_shares',
    checksum: '0ae86f271fca6186af52f18eed2d877969838c2f53452d1d905e90218a4a0984',
  },
  {
    // N240/G252: existing companies' web-seeded books get the desktop template slots (TAG SPLIT 6-9 sale/purchase).
    name: '20261122120000_book_template_slots',
    checksum: '5d31ad3136d6d02a24da51d789e3ad3ef30724303756b3921b549df2bfb735ca',
  },
  {
    // WP-26 (N243, G255): SL_DATA member-commission and RE_TRFR columns, SL_PR_DETL.PR_COST.
    name: '20261122200000_sale_desktop_residual_columns',
    checksum: '77b3225983a5fd8f9b41b682896a8154090960796d5af6b66aba915e6f80343c',
  },
  {
    // WP-36: ITEM_MAST TAX_FREE_ITEM / APP_ITEM / EMP_COM_PRC / AC_MEMB_COM_PRC with the desktop defaults.
    name: '20261123100000_item_mast_desktop_flags',
    checksum: '71a4dcc133ca035479477651c22a8a3c7769990a295150256c005b45e5b99c15',
  },
  {
    // WP-36: web-seeded sale/purchase/tax ledgers move to desktop groups 25/30/12 (MS_GROUP / MS_TAX helps).
    name: '20261123110000_seeded_ledger_groups',
    checksum: '6cd6616573b270a1ab2dc87b8f3c3b5a8b5dcc2cafa31dca5827b6f420edb52b',
  },
  {
    // WP-33 Daily Rate: per-company entitlement for the location-00 copy (MS_RATE.cs:1937), operator-provisioned.
    name: '20261123090000_daily_rate_copy_entitlement',
    checksum: '003ab85656b77e4b3a64220ab0c6a2e30704dd849d0d1f2df8578042e4e6662d',
  },
  {
    // WP-07 Company: soft delete (OD-5/D38) — nullable CO_MAST.deleted_at plus a partial index.
    name: '20261125120000_company_soft_delete',
    checksum: '37964a30d01d481c5c13a4b3468d4c4b058b78accd48ac1fb20453c109aeadf4',
  },
  {
    name: '20261125130000_data_type_access',
    checksum: '9da9643b3b34a7889a0ec18c9f2454d9a286f5d765ad6b0670c0199b75c04f15',
  },
  {
    name: '20261126100000_opening_detail_data_type',
    checksum: 'bdfff53db903f05275a594331e1193e526c961d68a257083673e5b656069dfb2',
  },
  {
    // The web-provisioned sale book SL takes BOOK_TYPE 'T' / ITM_TYPE 'A' (MS_UPDATE.cs:7320; Ac_Tax.cs:92-98).
    name: '20261126120000_web_sales_book_type',
    checksum: 'fcc99b11a5ff2b354a4f732b9e33e2c24f9863c027d36235777a5f9621c43227',
  },
  {
    // The web-provisioned sale book SL gets BOOK_DETL slot 5 DISCOUNT, the 33/34 pair's account (Ac_Ledr.cs:155-157).
    name: '20261126130000_web_sales_discount_slot',
    checksum: '0b03c0f4df60db19780ee5ece79b5439141e06260d72102bbbbd4146be789367',
  },
  {
    // Web-provisioned companies get the TDS ledger the sale's 13/14 pair falls back to (Ac_Ledr.cs:112-114).
    name: '20261126140000_web_tds_ledger',
    checksum: 'bbad5418ec64dcfca04dd3150c7795bfc807783555418c13476ddad5ec3560b5',
  },
  {
    // The web-provisioned purchase books PR and TPR take ITM_TYPE 'A', the all-metal book (Ac_Ledr.cs:410-421).
    name: '20261127120000_web_purchase_item_type',
    checksum: '1d481c016b642d7b147bad49924c208b334e03c2c9b8661991f04a75078e8d0d',
  },
  {
    // Data Refresh > Account check-and-repair keeps the replaced rows on the run record (MS_UPDATE.cs:2334-2669).
    name: '20261127130000_data_repair_before_rows',
    checksum: '4ad81e3644cccdda687c18cea1c9f48936699cf6d06b92a57532703db9daf9ff',
  },
  {
    // Linked old-gold purchase: per-company Gold/Silver URD purchase book (TR_SALE.cs:18756-18842 hardcodes 043/044).
    name: '20261127140000_company_urd_purchase_book',
    checksum: 'e17eda82c8002b209db6cade6a1b3a1cac0bf6bea1c92be718182be79a47938a',
  },
  {
    // Company reset (MS_COMPANY Ctrl+R): tenant-level archive of every row a reset deletes.
    name: '20261128120000_company_reset_archive',
    checksum: 'c4bb0df6cb097647101947ce3da6c46a95551e2831c6f0cddae27590bb336e78',
  },
  {
    // WP-V2 (G23): CONTRA_DATA.RE_TRFR, the TR_CONTRA data-transfer flag a reopened voucher carries (TR_CONTRA.cs:2454, :2806).
    name: '20261201100000_contra_data_re_trfr',
    checksum: '2654b6c2099329c65859d50422885c9d40f236215f3e8f1b88806ffb41fc96ad',
  },
  {
    // WP-V1 (G102): CASH_DATA.RE_TRFR, the TR_CASH data-transfer flag a reopened voucher carries (TR_CASH.cs:2767, :3051).
    name: '20261201120000_cash_data_re_trfr',
    checksum: 'b6faf2bd23f90839580993928c9bdf09b8841a8cacf5db4fe25cd4664870b3f6',
  },
  {
    // WP-D3 (G48): Data Refresh undo of an applied run: after-image marks and the undone run's link (MS_UPDATE.cs:2379-2396).
    name: '20261201130000_data_repair_undo',
    checksum: '412bc62faedd0d976f2231f66ec48e819f58d4820b194e4972c6ce608882716d',
  },
  {
    // WP-M2 (G103): BAR_IDTL.KR_LESS_WT, the Tag Opening stone grid's KrLsWt (TR_TAG_OPBL.cs:11264).
    name: '20261202010000_bar_idtl_kr_less_wt',
    checksum: 'e0e67ac53888a10f07946f893acc3e26783b7d497bd1ce7633d035b2c0a666eb',
  },
  {
    // WP-V1F (B117): BKR / BKP get slot 3 and the BANKCHRG account on companies provisioned before (Ac_Ledr.cs:595-609).
    name: '20261202090000_bank_charges_slot',
    checksum: '8deee6bdbc90ab714baca6a833017f126b1d03a0420f603225da2f30fdd9627b',
  },
  {
    // WP-M1G (B200): the master tables take the desktop's column defaults (the real database's capture), and the rows already there their NULLs.
    name: '20261202100000_masters_desktop_column_defaults',
    checksum: 'a0525b62755385bef843150277a17c6079876b9ddfb1811ee2799451e95d04df',
  },
  {
    // WP-T1 (B24, B101): the web purchase books PR, TPR and PRT take BOOK_TYPE 'T' (Ac_Tax.cs:111-132, :229-246).
    name: '20261201140000_web_purchase_book_type',
    checksum: '18cfa735b66412b4bb9addd438ac9c36640995d630f63ee74a5167e117fbd838',
  },
  {
    // WP-C1G (G201): the Lite Estimate (032) and Credit Note (346) books for companies provisioned before (MS_YEAR.cs:1563-1566, MS_UPDATE.cs:23668).
    name: '20261202140000_lite_estimate_credit_note_books',
    checksum: 'ea17054364c2e4631f46e01025e3b66f81593ed57dc970daa6b0972d4f67c2a5',
  },
  {
    // WP-H1 (G48): HMEXP, the desktop's 00096 HALLMARK EXP A/C the purchase's hallmark charge debits (MS_UPDATE.cs:19646, Ac_Ledr.cs:440).
    name: '20261220100000_hallmark_exp_account',
    checksum: '5b9944fb213f6a35afaf3f36947aab69e11647723f19d690d53be0d510618245',
  },
  {
    // B233: the nine desktop print files (MS_YEAR.cs:1586) for companies provisioned before B216.
    name: '20261220110000_print_mast_backfill',
    checksum: 'ed22c2a7a2c9f531bac3c69607c29264280648eaab7c1b2c7d3505d9ec186583',
  },
  {
    // B234: the desktop column setup (COL_MAST, MS_YEAR.cs:1572) for companies provisioned before it was seeded.
    name: '20261220120000_col_mast_backfill',
    checksum: '27f64d6d57c83e744ef352ea2fe44cfa2139d5b72d6c7cf59ecff1ef8de1e780',
  },
  {
    // B235: SRNO_MAST keeps the tag-serial counter (blank TAG_NO, partial unique index) beside the desktop's per-tag rows (TR_PURC.cs:13052-13055).
    name: '20261220130000_srno_mast_per_tag_rows',
    checksum: '88ae94d9ec4a805b8394917504ac0889f89715882168fb3fa1b52fe96dbe2a99',
  },
  {
    // B246: CARD, the desktop's 00040 CARD A/C (group 19) the Sales card help lists beside BANK A/C (TR_SALE.cs:18630).
    name: '20261220140000_card_account',
    checksum: '3b41794efa11daa49599fc67931167192239be50c728b57859423561304b39fb',
  },
  {
    // B247: the web return book PRT takes the desktop 048's BOOK_TYPE 'F' (no tax proposed, TR_KR_ISU.cs:4505-4521).
    name: '20261220150000_purchase_return_book_type',
    checksum: '0df0a137062236c87ec691bd1f1d0a996e369dd8e4f0b8167a6e9f6d2c3fc88c',
  },
  {
    // U158: the web literal books (SL, OIN, OEX, FSL, FPR) take the template book's BOOK_SR_NAME (MS_YEAR.cs:1563-1566).
    name: '20261221120000_seeded_book_series',
    checksum: 'e45e25e90b26e45d90b0d4ad17e087c92ecfc1a99b33c303c45429f7c87b8313',
  },
  {
    // USER_SET rights are read per company; desktop rows name company '01' for every user (MS_USER.cs:2012-2036).
    name: '20261222100000_user_rights_per_company',
    checksum: '41f58e394a49fb49728c8eebf224a810768f1783e61940692fc8a4ab59449fae',
  },
  {
    // CON-066: the web contra book CON is outward as the installer's 017, and its saved vouchers get their ledger legs.
    name: '20261222110000_contra_book_outward',
    checksum: '7f969f8ea8013147e895bf017e5e075b5121f9f04112c6c941d5d3dac41f7bbd',
  },
  {
    // WHS-305: the Wh Sales issue grid's FixWst% (TR_WH_SALE.cs:13081, Ac_Image.cs:8711).
    name: '20261222120000_rate_cut_isu_fix_west_prc',
    checksum: '72d6fdeb68003acb78150522c0470d6b5fd5a45809e423474352a19360a4ef20',
  },
  {
    // CRC-088, CPY-085: the day book's cash row names the party in AC_CODE (Ac_Rojmel.cs:181, :187).
    name: '20261222130000_cash_day_book_party',
    checksum: '745b2db99258731607f0e418a4a09eba145736c324268004a699afe316c9a806',
  },
  {
    // A purchased tag carries its item's rate type (TR_PURC_HM.cs:8264); the web wrote P, or A for a typed amount.
    name: '20261222140000_purchase_tag_rate_type',
    checksum: '186482179a634ae2db01ad44c8f8b56e83404f8b013cc085b00ef9187039d0bf',
  },
  {
    // V16-04: 00050 CASH PURCHASE A/C, the party the desktop knows by its code (TR_PURC.cs:15087-15090, MS_YEAR.cs:1560).
    name: '20261222150000_cash_purchase_account',
    checksum: '6122fafc3ffbce099ea66dcace49c0f52dfd59c52251248bd849192924c434b0',
  },
  {
    // The Lite template's Purchase and Purchase Rtn books a company lacks, with the Debit Note 348 (MS_YEAR.cs:1563-1566).
    name: '20261222170000_lite_purchase_books',
    checksum: '9028ba4053649e061dcc7de45224abf3ccaa0334d523742c47044016816ed932',
  },
  {
    // CPY-116, CRC-119, BPY-132, BRC-129: one right for each Cash/Bank menu; today's shared right is copied to both.
    name: '20261222180000_cash_bank_menu_rights',
    checksum: '002b181139a85616516cdfbd1158230b91557a8fd0d80a79f029850e5f459335',
  },
  {
    // A lost answer of a token refresh: the page that asked may ask once more within a minute (sessionContextRefresh.ts).
    name: '20261226120000_refresh_retry',
    checksum: '71eb0a3603c0854cb80d494984b60c33e0df7469be71de404e3fc63229550301',
  },
  {
    // PUR-207: the employee of a purchase tag (TR_PURC.cs:13006).
    name: '20261226130030_purchase_tag_employee',
    checksum: '2b9164336e314ca63a93c1e29f185414d26a0115eb9633284b166733ca15ebfc',
  },
  {
    // MAIN_STOCK.ENTRY_TIME keeps the voucher's time (Ac_Stock.cs:114).
    name: '20261227120000_stock_entry_time',
    checksum: '1be06700200084531e8a7c0bee5c0091deb1f679850ad0adf708c42fad8d0fbf',
  },
  {
    // CONV_MAST.CURRENCY_RATE keeps the desktop's three decimals (a moved shop's row).
    name: '20261227150000_currency_rate_precision',
    checksum: '4444756cb80e8d20d277a633187c4d7bb10f337dd908a80d4e8ba3bd97527ba4',
  },
  {
    // O7: 00003 SALES GOLD A/C and 00008 PURCHASE GOLD A/C, the installer's gold pair, added where a company lacks them.
    name: '20261231174860_gold_accounts',
    checksum: 'a72b1b98c0f426793ddda6647bf5d0a176cb5a4a83f3690e4b5d98691ee8f662',
  },
  {
    // B420: those two accounts stand at the location of the company's SALES / PURCHASE account, not at CO_MAST's.
    name: '20270101060000_gold_accounts_location',
    checksum: '02b083631da107c709f5bf0bf297fe108a447ab7da1000febdbe9af3fa688cc0',
  },
  {
    // G370 / G371: slot 4 KASAR, the received kasar, on SRT and 346 where the book has none.
    name: '20270101063060_return_books_kasar_slot',
    checksum: '38cc84ae08752467d1c51efe4a390cc0364069ed0b5323a7d8f54265face0446',
  },
  {
    // B437: datacare_refresh_statistics(), the one way for app_user to have the tables counted.
    name: '20270101130000_refresh_statistics',
    checksum: '677bc30745e3c67055daab4e24ed09fae125a3fae51708788059a063bbb48297',
  },
  {
    // Phase B, S1: schema platform, the sign-in names of all shops and the trigger that keeps them.
    name: '20270101190000_platform_sign_in',
    checksum: 'bfdf87b1904315369c1c0c7d17376ea79cd161a378851f9ab847dfa41bc66617',
  },
  {
    // Phase B, S1: the browsers known for a sign-in name, each with its own count of wrong passwords.
    name: '20270101230000_platform_known_browser',
    checksum: 'e7c5abbafb48fbbd8124b8421dbdef8898c7aa95649072125473a4235f0d0ab7',
  },
  {
    // Phase B, S2: invitations and the function that enters a new shop.
    name: '20270102060000_platform_sign_up',
    checksum: '2c80c70e281b1d9d2026c88613e2ca4299fe0dbc8b0e2c3db5d0e81f8252fbee',
  },
  {
    // Phase B, S9a: what a shop has its own way, its history, its prints, and the column of its own fields.
    name: '20270102090000_shop_config',
    checksum: '09214da1704d2ecc7646734989c61548cf5c642dc339e3577650a5a44a520dc5',
  },
  {
    // Phase B, S5: what our own console may ask and do.
    name: '20270102120000_platform_console',
    checksum: '1a7dd93081fe486a507c55b0c528df5e64063e0ac56ac638ac06f5f6e5fd0b7b',
  },
];
