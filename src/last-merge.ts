import type { MergeResult } from './replace';
import { MergeRefusedError } from './replace';
import { errorMessage } from './issues';

/**
 * B-09: the last merge that wrote to this file, kept in the file so a reopened plugin can
 * show a result the window never did (for example, when it was closed mid-merge).
 */
export interface MergeRecord {
  id: string;
  /** ISO time the merge finished. */
  at: string;
  keep: { id: string; name: string };
  sources: { id: string; name: string }[];
  result: MergeResult;
  /** Issues in the merge; `result.issues` keeps only the first `RECORD_ISSUES`. */
  issueCount: number;
}

const RECORD_KEY = 'lastMerge';
const SEEN_KEY = 'seenMerges';
/** Plugin data has a size limit, and a long list is in the copied text the user saw anyway. */
export const RECORD_ISSUES = 100;

export function createRecord(keep: { id: string; name: string }, sources: { id: string; name: string }[], result: MergeResult, now = new Date()): MergeRecord {
  return {
    id: `${now.getTime().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    at: now.toISOString(),
    keep,
    sources,
    result: { ...result, issues: result.issues.slice(0, RECORD_ISSUES) },
    issueCount: result.issues.length,
  };
}

/** Written inside the merge's undo step, so undoing the merge also takes the record back. */
export function saveRecord(record: MergeRecord): void {
  figma.root.setPluginData(RECORD_KEY, JSON.stringify(record));
}

export function readRecord(): MergeRecord | null {
  try {
    const text = figma.root.getPluginData(RECORD_KEY);
    if (!text) return null;
    const record = JSON.parse(text) as MergeRecord;
    return record && typeof record.id === 'string' && record.result && Array.isArray(record.result.issues) ? record : null;
  } catch {
    return null;
  }
}

/** The record, if this person hasn't seen its result in the window yet. Seen IDs live on their computer. */
export async function unseenRecord(): Promise<MergeRecord | null> {
  const record = readRecord();
  if (!record) return null;
  const seen: unknown = await figma.clientStorage.getAsync(SEEN_KEY);
  return Array.isArray(seen) && seen.includes(record.id) ? null : record;
}

export async function markSeen(id: string): Promise<void> {
  const seen: unknown = await figma.clientStorage.getAsync(SEEN_KEY);
  const ids = Array.isArray(seen) ? seen.filter((item): item is string => typeof item === 'string' && item !== id) : [];
  await figma.clientStorage.setAsync(SEEN_KEY, [...ids, id].slice(-50));
}

/**
 * B-09: save a version to the file's history before the merge writes anything, so the
 * whole merge can be restored from there. A version that can't be saved refuses the merge.
 */
export async function saveCheckpoint(keepName: string, sourceNames: string[]): Promise<void> {
  const title = `Before merging into ${keepName}`.slice(0, 80);
  const description = `Variable Change-o-Matic saved this before merging ${sourceNames.join(', ')} into ${keepName}.`;
  try {
    await figma.saveVersionHistoryAsync(title, description);
  } catch (error) {
    throw new MergeRefusedError(`Couldn’t save a version to the file’s history before merging (${errorMessage(error)}). Nothing changed.`);
  }
}
