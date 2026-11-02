-- Deploy with all old API/worker processes stopped: the previous review logic uses a different counter meaning.
-- Reconcile the derived counter from authoritative statuses; preserve valid votes, records and daily quotas.
UPDATE vote_items AS i
LEFT JOIN (
  SELECT item_id, COUNT(*) AS pending_count
  FROM vote_records
  WHERE status = 'FLAGGED'
  GROUP BY item_id
) AS pending ON pending.item_id = i.id
SET i.flagged_count = COALESCE(pending.pending_count, 0), i.updated_at = CURRENT_TIMESTAMP(3)
WHERE i.flagged_count <> COALESCE(pending.pending_count, 0);
