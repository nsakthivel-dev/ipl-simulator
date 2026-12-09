import type { DeliveryRecord } from './types.js';

/**
 * Computes a stable, unique identity for a delivery event across API responses,
 * Socket.IO broadcasts, and database-restored snapshots.
 * Never deduplicates by runs, commentary text, or ball display labels.
 */
export function getStableDeliveryKey(d: DeliveryRecord, matchId?: string): string {
  if (d.id) return d.id;
  return `del_${matchId || 'match'}_${d.inningsNumber}_${d.sequence}`;
}

/**
 * Centralised delivery-feed reconciler.
 * - `replace`: replaces the feed with a deduplicated chronological list from an authoritative snapshot.
 * - `merge`: inserts only genuinely new deliveries not already present by stable identity.
 */
export function reconcileDeliveries(
  existing: DeliveryRecord[],
  incoming: DeliveryRecord[],
  mode: 'merge' | 'replace',
  matchId?: string
): DeliveryRecord[] {
  const byKey = new Map<string, DeliveryRecord>();

  if (mode === 'merge') {
    for (const item of existing) {
      byKey.set(getStableDeliveryKey(item, matchId), item);
    }
  }

  for (const item of incoming) {
    const key = getStableDeliveryKey(item, matchId);
    if (!byKey.has(key)) {
      byKey.set(key, item.id ? item : { ...item, id: key });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.inningsNumber !== b.inningsNumber) return a.inningsNumber - b.inningsNumber;
    return a.sequence - b.sequence;
  });
}
