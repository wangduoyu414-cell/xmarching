interface Receipt {
  acknowledgedAt: string | null;
  notifiedAt: string | null;
  // Older API responses lack this field. Never infer permission from the absence of a receipt.
  canAcknowledge?: boolean;
}

export function scheduleRecipients<T extends Receipt>(rows: T[], eventStatus: string) {
  const acknowledged: T[] = [],
    pending: T[] = [],
    readOnly: T[] = [];
  let unsent = 0;
  for (const row of rows) {
    if (row.acknowledgedAt) acknowledged.push(row);
    else if (eventStatus === 'PUBLISHED' && row.canAcknowledge === true) {
      pending.push(row);
      if (!row.notifiedAt) unsent++;
    } else readOnly.push(row);
  }
  return { acknowledged, pending, readOnly, batchSize: Math.min(50, unsent) };
}
