-- =============================================================================
-- New Nina ERP — Production Repair Script:
--   1. Re-link misplaced historical transactions, ledger entries, and payments
--      whose customer_id was shifted during the 2026-11-22 legacy import while
--      customer_name preserved the true customer.
--   2. Merge & remove (archive) exact duplicate active customer accounts while
--      strictly preserving Official vs Cash channel separation and opening debts.
--
-- SAFETY INSTRUCTIONS:
--   1. ALWAYS take a full database backup before running PART 2.
--   2. Run PART 1 (Read-Only Preview) first and inspect the results.
--   3. Run PART 2 inside phpMyAdmin / MySQL CLI. Review the final SELECT
--      counts before executing COMMIT; (or run ROLLBACK; to abort safely).
-- =============================================================================


-- =============================================================================
-- PART 1: READ-ONLY PREVIEW (Modifies NOTHING)
-- =============================================================================

-- 1A. Preview all mismatched transactions that will be re-linked to their true customer
SELECT
    t.customer_name AS true_customer_name,
    t.customer_id AS wrong_customer_id,
    wrong_c.name AS wrong_customer_name,
    map.canonical_id AS target_customer_id,
    COUNT(*) AS invoices_to_relink,
    ROUND(SUM(t.payable_amount), 2) AS total_invoiced
FROM transactions t
JOIN customers wrong_c ON wrong_c.id = t.customer_id
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
) map ON map.norm_name = LOWER(TRIM(t.customer_name))
WHERE LOWER(TRIM(t.customer_name)) != LOWER(TRIM(wrong_c.name))
  AND t.customer_id != map.canonical_id
GROUP BY t.customer_name, t.customer_id, wrong_c.name, map.canonical_id
ORDER BY t.customer_name ASC;

-- 1B. Preview all exact duplicate active customer accounts to be merged & removed
SELECT
    LOWER(TRIM(name)) AS duplicate_customer_name,
    COUNT(*) AS active_copies,
    MIN(id) AS keep_customer_id,
    GROUP_CONCAT(id ORDER BY id ASC) AS all_ids,
    ROUND(SUM(official_opening_debt), 2) AS combined_official_opening,
    ROUND(SUM(cash_opening_debt), 2) AS combined_cash_opening
FROM customers
WHERE status != 'ARCHIVED'
GROUP BY LOWER(TRIM(name))
HAVING COUNT(*) > 1
ORDER BY duplicate_customer_name ASC;


-- =============================================================================
-- PART 2: ATOMIC TRANSACTIONAL REPAIR (Re-Link + Merge & Remove Duplicates)
-- =============================================================================
START TRANSACTION;

-- Record pre-repair checksums so we can verify zero money is lost or double-counted
SELECT
    ROUND(SUM(official_opening_debt), 2) AS before_total_official_opening,
    ROUND(SUM(cash_opening_debt), 2) AS before_total_cash_opening,
    COUNT(*) AS before_active_customers
FROM customers
WHERE status != 'ARCHIVED';

-- -----------------------------------------------------------------------------
-- STEP 2A: Re-link ALL mismatched transactions, ledger entries, and payments
--          to their canonical active customer ID (keeps channel untouched!)
-- -----------------------------------------------------------------------------
UPDATE transactions t
JOIN customers wrong_c ON wrong_c.id = t.customer_id
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
) map ON map.norm_name = LOWER(TRIM(t.customer_name))
JOIN customers true_c ON true_c.id = map.canonical_id
SET t.customer_id = true_c.id,
    t.customer_name = true_c.name
WHERE LOWER(TRIM(t.customer_name)) != LOWER(TRIM(wrong_c.name))
  AND t.customer_id != true_c.id;

UPDATE customer_ledger_entries l
JOIN customers wrong_c ON wrong_c.id = l.customer_id
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
) map ON map.norm_name = LOWER(TRIM(l.customer_name))
JOIN customers true_c ON true_c.id = map.canonical_id
SET l.customer_id = true_c.id,
    l.customer_name = true_c.name
WHERE LOWER(TRIM(l.customer_name)) != LOWER(TRIM(wrong_c.name))
  AND l.customer_id != true_c.id;

UPDATE customer_payments p
JOIN customers wrong_c ON wrong_c.id = p.customer_id
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
) map ON map.norm_name = LOWER(TRIM(p.customer_name))
JOIN customers true_c ON true_c.id = map.canonical_id
SET p.customer_id = true_c.id,
    p.customer_name = true_c.name
WHERE LOWER(TRIM(p.customer_name)) != LOWER(TRIM(wrong_c.name))
  AND p.customer_id != true_c.id;

-- -----------------------------------------------------------------------------
-- STEP 2B: Merge & Remove ALL exact duplicate active customer accounts
--          (Official stays Official, Cash stays Cash — opening debts summed
--           strictly per channel, contact info preserved, duplicates archived)
-- -----------------------------------------------------------------------------

-- 1. Move any transactions sitting on duplicate customer IDs -> canonical ID
UPDATE transactions t
JOIN customers dup ON dup.id = t.customer_id AND dup.status != 'ARCHIVED'
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
    HAVING COUNT(*) > 1
) map ON map.norm_name = LOWER(TRIM(dup.name))
JOIN customers keep_c ON keep_c.id = map.canonical_id
SET t.customer_id = keep_c.id,
    t.customer_name = keep_c.name
WHERE dup.id != keep_c.id;

-- 2. Move any customer_payments sitting on duplicate customer IDs -> canonical ID
UPDATE customer_payments p
JOIN customers dup ON dup.id = p.customer_id AND dup.status != 'ARCHIVED'
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
    HAVING COUNT(*) > 1
) map ON map.norm_name = LOWER(TRIM(dup.name))
JOIN customers keep_c ON keep_c.id = map.canonical_id
SET p.customer_id = keep_c.id,
    p.customer_name = keep_c.name
WHERE dup.id != keep_c.id;

-- 3. Move any customer_ledger_entries sitting on duplicate customer IDs -> canonical ID
UPDATE customer_ledger_entries l
JOIN customers dup ON dup.id = l.customer_id AND dup.status != 'ARCHIVED'
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
    HAVING COUNT(*) > 1
) map ON map.norm_name = LOWER(TRIM(dup.name))
JOIN customers keep_c ON keep_c.id = map.canonical_id
SET l.customer_id = keep_c.id,
    l.customer_name = keep_c.name
WHERE dup.id != keep_c.id;

-- 4. Combine opening debts & preserve missing contact info onto the kept canonical customer
UPDATE customers keep_c
JOIN (
    SELECT
        MIN(id) AS canonical_id,
        ROUND(SUM(official_opening_debt), 2) AS sum_official_opening,
        ROUND(SUM(cash_opening_debt), 2) AS sum_cash_opening,
        MAX(NULLIF(NULLIF(TRIM(phone), ''), 'N/A')) AS best_phone,
        MAX(NULLIF(TRIM(company), '')) AS best_company,
        MAX(NULLIF(TRIM(tin), '')) AS best_tin,
        MAX(NULLIF(TRIM(address), '')) AS best_address
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
    HAVING COUNT(*) > 1
) agg ON agg.canonical_id = keep_c.id
SET keep_c.official_opening_debt = agg.sum_official_opening,
    keep_c.cash_opening_debt = agg.sum_cash_opening,
    keep_c.phone = COALESCE(NULLIF(NULLIF(TRIM(keep_c.phone), ''), 'N/A'), agg.best_phone, keep_c.phone),
    keep_c.company = COALESCE(NULLIF(TRIM(keep_c.company), ''), agg.best_company),
    keep_c.tin = COALESCE(NULLIF(TRIM(keep_c.tin), ''), agg.best_tin),
    keep_c.address = COALESCE(NULLIF(TRIM(keep_c.address), ''), agg.best_address);

-- 5. Zero out duplicate customers' opening debts and remove (archive) them from all active lists
UPDATE customers dup
JOIN (
    SELECT LOWER(TRIM(name)) AS norm_name, MIN(id) AS canonical_id
    FROM customers
    WHERE status != 'ARCHIVED'
    GROUP BY LOWER(TRIM(name))
    HAVING COUNT(*) > 1
) map ON map.norm_name = LOWER(TRIM(dup.name))
SET dup.official_opening_debt = 0.00,
    dup.cash_opening_debt = 0.00,
    dup.status = 'ARCHIVED'
WHERE dup.status != 'ARCHIVED'
  AND dup.id != map.canonical_id;

-- -----------------------------------------------------------------------------
-- STEP 2C: POST-REPAIR VERIFICATION CHECKS (All mismatch & duplicate counts MUST be 0)
-- -----------------------------------------------------------------------------
SELECT
    ROUND(SUM(official_opening_debt), 2) AS after_total_official_opening,
    ROUND(SUM(cash_opening_debt), 2) AS after_total_cash_opening,
    COUNT(*) AS after_active_customers
FROM customers
WHERE status != 'ARCHIVED';

SELECT
    (SELECT COUNT(*) FROM transactions t JOIN customers c ON c.id = t.customer_id
      WHERE LOWER(TRIM(t.customer_name)) != LOWER(TRIM(c.name))) AS remaining_tx_mismatches,
    (SELECT COUNT(*) FROM customer_ledger_entries l JOIN customers c ON c.id = l.customer_id
      WHERE LOWER(TRIM(l.customer_name)) != LOWER(TRIM(c.name))) AS remaining_ledger_mismatches,
    (SELECT COUNT(*) FROM customer_payments p JOIN customers c ON c.id = p.customer_id
      WHERE LOWER(TRIM(p.customer_name)) != LOWER(TRIM(c.name))) AS remaining_payment_mismatches,
    (SELECT COUNT(*) FROM (
        SELECT LOWER(TRIM(name)) FROM customers WHERE status != 'ARCHIVED'
        GROUP BY LOWER(TRIM(name)) HAVING COUNT(*) > 1
    ) d) AS remaining_duplicate_customers;

-- If all 4 remaining counts above are 0 and before/after opening totals match, COMMIT!
COMMIT;
