// Health check: one number and a short list that say how far a company's own documents can be
// trusted to put the right part into every unit. Built on the integrity check. Pure, no DOM.
//
// The score is made so that anyone can redo it by hand:
//   1. Every assembly step counts 1 when the check found nothing in it, 0 when it found something
//      critical, and a share of 1 in between (see WEIGHTS). The same for every part in use.
//   2. Steps count for 60 %, parts for 40 %.
//   3. Critical findings take points off: 12 for the first, 6 for each one more, 40 at most.
//   4. With any critical finding the score cannot be above 69.
//
// The money estimate uses only the company's own two numbers (units built a year, cost to correct
// one unit) and the date of the engineering change the instructions missed. It is arithmetic on
// what the documents say, never a prediction.

import { resolveCode, normCode } from './model.js';
import { isFastener } from './dims.js';
import { CHECKS, revAfter } from './audit.js';
import { N_, localize } from './i18n.js';

/** How much of a step or part is lost to a finding: the largest weight among its findings. */
export const WEIGHTS = { critical: 1, warning: 0.5, lookalike: 0.25, info: 0 };
/** Findings about a whole device, with no step of their own, weigh on every one of its steps. */
export const DEVICE_WIDE = { 'no-bom': 0.5, 'rev-mismatch': 0.25 };
export const SHARE = { steps: 0.6, parts: 0.4 };
export const CRITICAL_POINTS = { first: 12, each: 6, max: 40 };
/** The highest score a company with a critical finding can get. */
export const CRITICAL_CAP = 69;

export const BANDS = localize([
  { id: 'healthy', min: 90, label: N_('Healthy') },
  { id: 'attention', min: 70, label: N_('Needs attention') },
  { id: 'risk', min: 50, label: N_('At risk') },
  { id: 'critical', min: 0, label: N_('Critical') },
].reduce((o, b) => ({ ...o, [b.id]: b }), {}), ['label']);
export const bandOf = (score) => Object.values(BANDS).find((b) => score >= b.min) || BANDS.critical;

/**
 * Critical findings that, if the BOM is right, are built into every unit made from these
 * instructions: the wrong part, the right part in the wrong place, a part the BOM does not list,
 * the wrong number of fasteners, a retired part.
 */
export const SYSTEMATIC = new Set(['likely-substitution', 'wrong-place', 'steps-not-in-bom', 'bom-qty', 'obsolete-part']);

export const THEMES = localize({
  wrong: { label: N_('Steps against the BOM'), checks: ['likely-substitution', 'wrong-place', 'places-not-checked', 'steps-not-in-bom', 'bom-not-in-steps', 'bom-qty', 'obsolete-part', 'unknown-code', 'rev-mismatch', 'no-bom', 'draft-steps'] },
  codes: { label: N_('Codes and part records'), checks: ['code-collision', 'legacy-code', 'duplicate-part', 'spec-conflict'] },
  lookalikes: { label: N_('Look-alike parts'), checks: ['lookalike-in-device'] },
  torque: { label: N_('Torque values'), checks: ['missing-torque', 'torque-mismatch'] },
  missing: { label: N_('Missing information'), checks: ['missing-details'] },
  translations: { label: N_('Translations'), checks: ['translation-numbers', 'translation-outdated', 'translation-unchecked'] },
}, ['label']);

export const weightOf = (f) => (f.severity === 'critical' ? WEIGHTS.critical : f.severity === 'warning' ? (f.check === 'lookalike-in-device' ? WEIGHTS.lookalike : WEIGHTS.warning) : WEIGHTS.info);

const round1 = (n) => Math.round(n * 10) / 10;
const round2 = (n) => Math.round(n * 100) / 100;
const parseDay = (s) => {
  const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
};

/** The score of a set of steps and parts under a set of findings. stepKeys: "device/step". */
function scoreOf(findings, stepKeys, partIds, stepsOfDevice) {
  const stepLoss = new Map();
  const partLoss = new Map();
  const bump = (map, key, w) => { if (w > (map.get(key) || 0)) map.set(key, w); };
  let critical = 0, warning = 0, info = 0;
  for (const f of findings) {
    if (f.severity === 'critical') critical++; else if (f.severity === 'warning') warning++; else info++;
    const w = weightOf(f);
    if (!w) continue;
    for (const s of f.steps) bump(stepLoss, `${s.deviceId}/${s.stepId}`, w);
    for (const id of f.parts) bump(partLoss, id, w);
    if (f.deviceId && !f.steps.length && DEVICE_WIDE[f.check]) for (const k of stepsOfDevice(f.deviceId)) bump(stepLoss, k, DEVICE_WIDE[f.check]);
  }
  const parts = new Set([...partIds, ...partLoss.keys()]);
  const sum = (keys, loss) => { let n = 0; for (const k of keys) n += 1 - (loss.get(k) || 0); return n; };
  const stepClean = sum(stepKeys, stepLoss);
  const partClean = sum(parts, partLoss);
  const stepShare = stepKeys.length ? stepClean / stepKeys.length : null;
  const partShare = parts.size ? partClean / parts.size : null;
  const base = stepShare != null && partShare != null ? SHARE.steps * stepShare + SHARE.parts * partShare : stepShare ?? partShare;
  if (base == null) return null;
  const penalty = critical ? Math.min(CRITICAL_POINTS.max, CRITICAL_POINTS.first + CRITICAL_POINTS.each * (critical - 1)) : 0;
  const raw = Math.max(0, 100 * base - penalty);
  const capped = critical > 0 && raw > CRITICAL_CAP;
  const score = Math.round(capped ? CRITICAL_CAP : raw);
  // points: the weighted sum; clean / warned / critical: how many have nothing, something, or a critical finding.
  const tally = (keys, loss, points, share) => {
    let clean = 0, warned = 0, crit = 0;
    for (const k of keys) { const w = loss.get(k) || 0; if (!w) clean++; else if (w >= 1) crit++; else warned++; }
    return { total: clean + warned + crit, points: round2(points), share, clean, warned, critical: crit };
  };
  return {
    score, band: bandOf(score).id, critical, warning, info, penalty, capped,
    steps: tally(stepKeys, stepLoss, stepClean, stepShare),
    parts: tally(parts, partLoss, partClean, partShare),
    base: round1(100 * base),
  };
}

/** The engineering change, later than the instructions, that names one of these parts. */
function changeFor(dev, partIds) {
  const rev = dev.instructions?.rev;
  if (!rev) return null;
  const want = new Set(partIds.map(normCode));
  const hits = (dev.changes || []).filter((c) => c.rev && revAfter(c.rev, rev) && (c.parts || []).some((p) => want.has(normCode(p))) && parseDay(c.date));
  if (!hits.length) return null;
  hits.sort((a, b) => parseDay(a.date) - parseDay(b.date));
  return { eco: hits[0].eco || '', rev: hits[0].rev, date: hits[0].date };
}

/**
 * The health of the library behind `index`, from its integrity check.
 * Returns { ready: false } for an empty library, else
 * { ready, score, band, critical, warning, info, penalty, capped, base, steps, parts,
 *   scope, devices: [...], systematic: [...], fixFirst: [...], themes: [...], checks: [...], coverage }.
 */
export function healthCheck(index, audit) {
  const lib = index.lib;
  const devices = lib.devices || [];
  if (!lib.parts?.length && !devices.length) return { ready: false };

  const stepKeysOf = (dev) => (dev.instructions?.steps || []).map((s) => `${dev.id}/${s.id}`);
  const stepsOfDevice = (id) => { const d = index.devices.get(id); return d ? stepKeysOf(d) : []; };
  const partsOfDevice = new Map(devices.map((d) => [d.id, new Set()]));
  for (const [id, uses] of index.usage) for (const u of uses) partsOfDevice.get(u.deviceId)?.add(id);
  for (const [id, uses] of index.bomUsage) for (const u of uses) partsOfDevice.get(u.deviceId)?.add(id);
  const inUse = new Set([...index.usage.keys(), ...index.bomUsage.keys()]);
  // With no BOM and no steps at all, the parts list itself is what gets checked.
  const partPop = inUse.size ? [...inUse] : lib.parts.map((p) => p.id);

  const total = scoreOf(audit.findings, devices.flatMap(stepKeysOf), partPop, stepsOfDevice);

  const systematic = audit.findings
    .filter((f) => f.severity === 'critical' && f.deviceId && SYSTEMATIC.has(f.check))
    .map((f) => ({ finding: f, deviceId: f.deviceId, since: changeFor(index.devices.get(f.deviceId), f.parts) }));

  const deviceRows = devices.map((dev) => {
    const mine = partsOfDevice.get(dev.id);
    const fs = audit.findings.filter((f) => f.deviceId === dev.id || (!f.deviceId && f.parts.some((id) => mine.has(id))));
    const sc = scoreOf(fs, stepKeysOf(dev), [...mine], stepsOfDevice);
    return {
      id: dev.id, name: dev.name || dev.id,
      steps: (dev.instructions?.steps || []).length, bomLines: (dev.bom?.lines || []).length,
      bomRev: dev.bom?.rev || '', instructionsRev: dev.instructions?.rev || '',
      score: sc ? sc.score : null, band: sc ? sc.band : null,
      critical: sc?.critical || 0, warning: sc?.warning || 0, info: sc?.info || 0,
      systematic: systematic.filter((x) => x.deviceId === dev.id),
    };
  });

  // What to fix first: built into every unit, then the other critical findings, then warnings by weight.
  const order = (f) => (f.severity === 'critical' ? (SYSTEMATIC.has(f.check) && f.deviceId ? 0 : 1) : f.severity === 'warning' ? 3 - weightOf(f) : 4);
  const fixFirst = audit.findings.filter((f) => f.severity !== 'info').map((f, i) => ({ f, i })).sort((a, b) => order(a.f) - order(b.f) || a.i - b.i).map((x) => x.f);

  const themes = Object.entries(THEMES).map(([id, th]) => {
    const fs = audit.findings.filter((f) => th.checks.includes(f.check));
    return { id, label: th.label, critical: fs.filter((f) => f.severity === 'critical').length, warning: fs.filter((f) => f.severity === 'warning').length, info: fs.filter((f) => f.severity === 'info').length };
  });
  const checks = Object.keys(CHECKS).map((id) => {
    const fs = audit.findings.filter((f) => f.check === id);
    return { id, label: CHECKS[id].label, found: fs.length, worst: fs.some((f) => f.severity === 'critical') ? 'critical' : fs.some((f) => f.severity === 'warning') ? 'warning' : fs.length ? 'info' : null };
  });

  // What the check had to work with.
  let stepRefs = 0, tightened = 0, withTorque = 0, drafts = 0, bomLines = 0, steps = 0, changes = 0;
  for (const dev of devices) {
    bomLines += (dev.bom?.lines || []).length;
    changes += (dev.changes || []).length;
    for (const st of dev.instructions?.steps || []) {
      steps++;
      if (st.draft) drafts++;
      for (const ref of st.parts || []) {
        stepRefs++;
        const p = resolveCode(index, ref.code).part;
        if (p && (p.category === 'screw' || p.category === 'standoff')) { tightened++; if (ref.torque || p.torque) withTorque++; }
      }
    }
  }
  const fasteners = lib.parts.filter(isFastener);
  const sized = fasteners.filter((p) => p.spec?.d != null && (!(p.category === 'screw' || p.category === 'standoff') || p.spec?.length != null));
  const used = [...inUse].map((id) => index.parts.get(id)).filter(Boolean);
  const full = devices.filter((d) => (d.bom?.lines || []).length && (d.instructions?.steps || []).length).length;
  const coverage = {
    parts: lib.parts.length, codes: index.byCode.size, devices: devices.length, devicesFull: full,
    devicesNoBom: devices.filter((d) => !(d.bom?.lines || []).length).map((d) => d.id),
    devicesNoSteps: devices.filter((d) => !(d.instructions?.steps || []).length).map((d) => d.id),
    bomLines, steps, stepRefs, drafts, changes,
    fasteners: fasteners.length, fastenersSized: sized.length,
    tightened, withTorque,
    partsInUse: used.length, explained: used.filter((p) => p.details?.function).length,
    checks: checks.length,
  };
  // 'full': at least one device has both a BOM and steps, so the two could be compared.
  const scope = full ? 'full' : steps ? 'steps' : bomLines ? 'bom' : 'parts';

  // No steps and no parts to count (for example a BOM whose codes are all unknown): findings, no score.
  const counted = total || { score: null, band: null, critical: audit.counts.critical, warning: audit.counts.warning, info: audit.counts.info, penalty: 0, capped: false, base: null, steps: { total: 0, points: 0, share: null, clean: 0, warned: 0, critical: 0 }, parts: { total: 0, points: 0, share: null, clean: 0, warned: 0, critical: 0 } };
  return { ready: true, ...counted, scope, devices: deviceRows, systematic, fixFirst, themes, checks, coverage };
}

const YEAR_MS = 365.25 * 24 * 3600 * 1000;
const positive = (v) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[\s,]/g, '')); return Number.isFinite(n) && n > 0 ? n : null; };

/**
 * What the findings built into every unit could cost, from the company's own numbers.
 * inputs: { units: { deviceId: units built a year }, cost: cost to open and correct one unit }.
 * Per device: units and cost a year while the documents stay as they are and, when an engineering
 * change with a date explains the finding, units and cost since that date.
 */
export function exposure(health, inputs = {}, today = new Date()) {
  const cost = positive(inputs.cost);
  const rows = [];
  for (const d of health.devices || []) {
    if (!d.systematic.length) continue;
    const perYear = positive(inputs.units?.[d.id]);
    const dated = d.systematic.map((x) => x.since).filter(Boolean).sort((a, b) => parseDay(a.date) - parseDay(b.date));
    const since = dated[0] || null;
    const years = since ? Math.max(0, (today.getTime() - parseDay(since.date).getTime()) / YEAR_MS) : null;
    const unitsSince = perYear != null && years != null ? Math.round(perYear * years) : null;
    rows.push({
      deviceId: d.id, name: d.name, findings: d.systematic.length,
      perYear, costPerYear: perYear != null && cost != null ? perYear * cost : null,
      since, years: years == null ? null : round1(years), unitsSince,
      costSince: unitsSince != null && cost != null ? unitsSince * cost : null,
    });
  }
  const add = (k) => (rows.some((r) => r[k] != null) ? rows.reduce((n, r) => n + (r[k] || 0), 0) : null);
  return { rows, cost, complete: rows.length > 0 && cost != null && rows.every((r) => r.perYear != null), total: { perYear: add('perYear'), costPerYear: add('costPerYear'), unitsSince: add('unitsSince'), costSince: add('costSince') } };
}
