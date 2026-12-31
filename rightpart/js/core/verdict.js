// What a scan at a step means: the right part, a wrong part, or a part the company's own
// documents disagree about. Pure functions, no DOM, so the bench verdict is tested in Node too.

import { resolveCode } from './model.js';

/** Findings that put a step's own parts in doubt: the BOM asks for one part here, the step fits another. */
export const DISPUTES = ['likely-substitution', 'wrong-place'];

/**
 * What the check disagrees with the instructions about at this step, or null.
 * { finding, bomPart: what BOM asks for here, disputedPart: what the step fits }.
 */
export function disputeAt(audit, deviceId, stepId) {
  const finding = (audit.byStep.get(`${deviceId}/${stepId}`) || [])
    .filter((f) => f.severity !== 'info')
    .find((f) => DISPUTES.includes(f.check));
  return finding ? { finding, bomPart: finding.parts[0], disputedPart: finding.parts[1] } : null;
}

/**
 * Decide whether a scanned or typed code is the right part for this step.
 * `sp` is one entry from stepParts(). A part the documents disagree about never gets a green tick:
 * the instructions alone cannot prove it is right.
 */
export function judge(index, sp, code, { disputedPart, bomPart, devRev } = {}) {
  const r = resolveCode(index, code);
  const expected = sp.part;
  const base = { code, partId: expected?.id };
  if (r.status === 'unknown') return { ...base, result: 'unknown' };
  if (r.status === 'ambiguous') return { ...base, result: 'ambiguous', matches: r.matches.map((m) => m.part.id) };
  const got = r.part;
  const via = r.alias;
  if (got.id === expected.id) {
    if (disputedPart && got.id === disputedPart) return { ...base, result: 'conflict', scanned: got.id, via, bomPart, devRev };
    return { ...base, result: 'ok', scanned: got.id, via, legacy: r.legacy };
  }
  if (disputedPart && expected.id === disputedPart && got.id === bomPart) return { ...base, result: 'conflict-bom', scanned: got.id, via, devRev };
  return { ...base, result: 'wrong', scanned: got.id, via };
}
