// The health check: a score anyone can redo by hand, what is built into every unit, and the cost estimate.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex } from '../js/core/model.js';
import { runAudit } from '../js/core/audit.js';
import { healthCheck, exposure, bandOf, weightOf, BANDS, WEIGHTS, SHARE, CRITICAL_POINTS, CRITICAL_CAP, SYSTEMATIC, THEMES } from '../js/core/health.js';
import { CHECKS } from '../js/core/audit.js';

const demo = JSON.parse(readFileSync(new URL('../data/demo-library.json', import.meta.url), 'utf8'));
const check = (lib) => { const index = buildIndex(lib); const audit = runAudit(index); return { index, audit, health: healthCheck(index, audit) }; };

// A small company whose documents agree: non-fastener parts, each fitted once, each in the BOM.
function cleanLib(n = 4) {
  const parts = Array.from({ length: n }, (_, i) => ({ id: `P-${100 + i}`, category: 'mechanical', name: `Bracket ${i + 1}`, details: { function: 'Holds something.' } }));
  return {
    schema: 'rightpart/1', meta: { name: 'Clean Co' }, parts,
    devices: [{
      id: 'DEV-1', name: 'Device one',
      bom: { rev: 'A', lines: parts.map((p, i) => ({ item: (i + 1) * 10, code: p.id, qty: 1 })) },
      instructions: { rev: 'A', steps: parts.map((p, i) => ({ id: `S${i + 1}`, title: `Fit bracket ${i + 1}`, parts: [{ code: p.id, qty: 1 }] })) },
    }],
  };
}

test('the demo scores 62, and every number behind it can be redone by hand', () => {
  const { health: h, audit } = check(demo);
  assert.equal(h.ready, true);
  assert.equal(h.scope, 'full');
  assert.deepEqual([h.critical, h.warning, h.info], [audit.counts.critical, audit.counts.warning, audit.counts.info]);
  assert.deepEqual([h.critical, h.warning], [2, 8]);
  // Steps: 20 in all. Nova-1: step 7 critical (0); steps 2 and 6 a warning (0.5 each); the other seven
  // carry the device-wide "instructions behind the BOM" (0.75 each). Lumen: steps 2, 4, 7 a look-alike
  // warning (0.75 each), step 6 no torque (0.5), six clean.
  assert.equal(h.steps.total, 20);
  assert.equal(h.steps.points, 0 + 2 * 0.5 + 7 * 0.75 + 3 * 0.75 + 0.5 + 6);
  assert.equal(h.steps.points, 15);
  assert.deepEqual([h.steps.clean, h.steps.warned, h.steps.critical], [6, 13, 1]);
  // Parts: 44 in use plus 2 that only appear in findings; 3 critical, 5 with a warning, 2 look-alikes.
  assert.equal(h.parts.total, 46);
  assert.equal(h.parts.points, 46 - 3 * 1 - 5 * 0.5 - 2 * 0.25);
  assert.deepEqual([h.parts.clean, h.parts.warned, h.parts.critical], [36, 7, 3]);
  const base = 100 * (SHARE.steps * (15 / 20) + SHARE.parts * (40 / 46));
  assert.equal(h.base, Math.round(base * 10) / 10);
  assert.equal(h.penalty, CRITICAL_POINTS.first + CRITICAL_POINTS.each);
  assert.equal(h.score, Math.round(base - 18));
  assert.equal(h.score, 62);
  assert.equal(h.band, 'risk');
  assert.equal(h.capped, false);
});

test('built into every unit: the wrong screw, with the change the instructions missed', () => {
  const { health: h } = check(demo);
  assert.equal(h.systematic.length, 1);
  const s = h.systematic[0];
  assert.equal(s.finding.check, 'likely-substitution');
  assert.equal(s.deviceId, 'NOVA-1');
  assert.deepEqual(s.since, { eco: 'ECO-0142', rev: 'C', date: '2025-03-12' });
  // Fix first: what is built into every unit, then the other critical finding, then warnings, look-alikes last.
  assert.deepEqual(h.fixFirst.slice(0, 2).map((f) => f.check), ['likely-substitution', 'code-collision']);
  assert.ok(h.fixFirst.every((f) => f.severity !== 'info'));
  const order = h.fixFirst.map((f) => f.check);
  assert.ok(order.indexOf('lookalike-in-device') > order.lastIndexOf('missing-torque'), 'look-alike warnings come after the other warnings');
});

test('device by device: the console is at risk, the engraver is healthy', () => {
  const { health: h } = check(demo);
  const [nova, lumen] = h.devices;
  assert.deepEqual([nova.id, nova.steps, nova.bomLines, nova.bomRev, nova.instructionsRev], ['NOVA-1', 10, 24, 'C', 'B']);
  assert.equal(nova.critical, 2, 'its own wrong screw, and the code shared by two parts, one of which it uses');
  assert.equal(nova.systematic.length, 1);
  assert.equal(nova.band, 'risk');
  assert.equal(lumen.critical, 0);
  assert.equal(lumen.systematic.length, 0);
  assert.ok(lumen.score >= 90 && lumen.score < 100, `Lumen ${lumen.score}`);
  assert.ok(nova.score < h.score && h.score < lumen.score);
});

test('themes, checks and coverage describe what was looked at', () => {
  const { health: h, audit } = check(demo);
  const themed = Object.values(THEMES).flatMap((t) => t.checks);
  assert.deepEqual([...themed].sort(), Object.keys(CHECKS).sort(), 'every check belongs to exactly one theme');
  assert.equal(h.themes.reduce((n, t) => n + t.critical + t.warning + t.info, 0), audit.findings.length);
  // info: the two devices whose BOM names a place no step names back (see places.test.mjs).
  assert.deepEqual(h.themes.find((t) => t.id === 'wrong'), { id: 'wrong', label: THEMES.wrong.label, critical: 1, warning: 1, info: 2 });
  assert.equal(h.checks.length, Object.keys(CHECKS).length);
  assert.equal(h.checks.find((c) => c.id === 'likely-substitution').worst, 'critical');
  assert.equal(h.checks.find((c) => c.id === 'no-bom').found, 0);
  const c = h.coverage;
  assert.deepEqual([c.parts, c.devices, c.devicesFull, c.steps, c.bomLines], [52, 2, 2, 20, 45]);
  assert.deepEqual([c.fasteners, c.fastenersSized], [24, 24]);
  assert.equal(c.tightened - c.withTorque, 2, 'the two screws the check reports without a torque');
  assert.equal(c.partsInUse - c.explained, 1);
});

test('documents that agree score 100', () => {
  const { health: h, audit } = check(cleanLib());
  assert.equal(audit.findings.length, 0);
  assert.deepEqual([h.score, h.band, h.penalty, h.capped], [100, 'healthy', 0, false]);
  assert.equal(h.systematic.length, 0);
  assert.equal(h.fixFirst.length, 0);
  assert.deepEqual(exposure(h, { units: { 'DEV-1': 500 }, cost: 10 }).rows, []);
});

test('one critical finding in otherwise clean data is capped at 69', () => {
  const lib = cleanLib(40);
  lib.parts.push({ id: 'P-999', category: 'mechanical', name: 'Extra clip', details: { function: 'Clips.' } });
  lib.devices[0].instructions.steps.push({ id: 'S41', title: 'Fit the clip', parts: [{ code: 'P-999', qty: 1 }] });
  const { health: h, audit } = check(lib);
  assert.deepEqual(audit.findings.map((f) => [f.check, f.severity]), [['steps-not-in-bom', 'critical']]);
  assert.equal(h.base, Math.round(1000 * (40 / 41)) / 10);
  assert.equal(h.penalty, 12);
  assert.ok(h.base - h.penalty > CRITICAL_CAP);
  assert.deepEqual([h.score, h.capped, h.band], [69, true, 'risk']);
  assert.equal(h.systematic.length, 1);
  assert.equal(h.systematic[0].since, null, 'no dated change explains it');
});

test('many critical findings: points off stop at 40, the score never goes below 0', () => {
  const lib = cleanLib(2);
  for (let i = 0; i < 12; i++) lib.devices[0].instructions.steps.push({ id: `X${i}`, title: `Mystery ${i}`, parts: [{ code: `NOPE-${i}`, qty: 1 }] });
  const { health: h } = check(lib);
  assert.equal(h.critical, 12);
  assert.equal(h.penalty, CRITICAL_POINTS.max);
  assert.ok(h.score >= 0 && h.score < 50);
  assert.equal(h.band, 'critical');
  assert.equal(h.systematic.length, 0, 'unknown codes cannot be checked, but nobody can say they are wrong parts');
});

test('steps without a BOM: every step counts half, and the scope says so', () => {
  const lib = cleanLib(4);
  lib.devices[0].bom = { rev: '', lines: [] };
  const { health: h, audit } = check(lib);
  assert.deepEqual(audit.findings.map((f) => f.check), ['no-bom']);
  assert.equal(h.scope, 'steps');
  assert.equal(h.steps.points, 4 * (1 - 0.5));
  assert.deepEqual([h.steps.clean, h.steps.warned, h.steps.critical], [0, 4, 0]);
  assert.equal(h.score, Math.round(100 * (SHARE.steps * 0.5 + SHARE.parts * 1)));
  assert.deepEqual(h.coverage.devicesNoBom, ['DEV-1']);
});

test('a parts list alone is scored on its own records; an empty library is not scored', () => {
  const twin = (id) => ({ id, category: 'screw', name: 'Pan head screw M3 x 8', designation: 'ISO 7045 M3x8 H A2', spec: { thread: 'M3', d: 3, pitch: 0.5, length: 8, head: 'pan', drive: 'phillips', material: 'A2' }, torque: { value: 0.5, unit: 'N·m' } });
  const lib = { schema: 'rightpart/1', parts: [twin('A-1'), twin('A-2'), { id: 'B-1', category: 'mechanical', name: 'Plate' }, { id: 'B-2', category: 'mechanical', name: 'Cover' }], devices: [] };
  const { health: h, audit } = check(lib);
  assert.deepEqual(audit.findings.map((f) => f.check), ['duplicate-part']);
  assert.equal(h.scope, 'parts');
  assert.equal(h.steps.total, 0);
  assert.equal(h.parts.total, 4);
  assert.equal(h.score, Math.round(100 * (3 / 4)));
  assert.deepEqual(check({ schema: 'rightpart/1', parts: [], devices: [] }).health, { ready: false });
});

test('a BOM of unknown codes has findings but nothing to score', () => {
  const lib = { schema: 'rightpart/1', parts: [], devices: [{ id: 'D', name: 'D', bom: { rev: 'A', lines: [{ item: 1, code: 'ZZ-1', qty: 1 }] }, instructions: { rev: 'A', steps: [] } }] };
  const { health: h } = check(lib);
  assert.equal(h.ready, true);
  assert.equal(h.score, null);
  assert.equal(h.critical, 1);
});

test('cost: the company\'s own numbers, since the date of the missed change', () => {
  const { health: h } = check(demo);
  const oneYearOn = new Date(Date.UTC(2025, 2, 12) + 365.25 * 24 * 3600 * 1000);
  const e = exposure(h, { units: { 'NOVA-1': '1,200', 'LX-1': 5000 }, cost: '40' }, oneYearOn);
  assert.equal(e.rows.length, 1, 'only devices with something built into every unit');
  assert.deepEqual(e.rows[0], { deviceId: 'NOVA-1', name: 'Nova-1 demo console', findings: 1, perYear: 1200, costPerYear: 48000, since: { eco: 'ECO-0142', rev: 'C', date: '2025-03-12' }, years: 1, unitsSince: 1200, costSince: 48000 });
  assert.deepEqual(e.total, { perYear: 1200, costPerYear: 48000, unitsSince: 1200, costSince: 48000 });
  assert.equal(e.complete, true);
  const later = exposure(h, { units: { 'NOVA-1': 1200 }, cost: 40 }, new Date(Date.UTC(2026, 11, 31)));
  assert.equal(later.rows[0].unitsSince, Math.round(1200 * ((Date.UTC(2026, 11, 31) - Date.UTC(2025, 2, 12)) / (365.25 * 24 * 3600 * 1000))));
  assert.equal(later.rows[0].years, 1.8);
});

test('cost: nothing is invented when a number is missing or not a number', () => {
  const { health: h } = check(demo);
  const none = exposure(h, {}, new Date(Date.UTC(2026, 0, 1)));
  assert.deepEqual([none.rows[0].perYear, none.rows[0].costPerYear, none.rows[0].unitsSince, none.rows[0].costSince], [null, null, null, null]);
  assert.equal(none.complete, false);
  assert.deepEqual(none.total, { perYear: null, costPerYear: null, unitsSince: null, costSince: null });
  const unitsOnly = exposure(h, { units: { 'NOVA-1': 300 }, cost: 'abc' }, new Date(Date.UTC(2026, 2, 12)));
  assert.equal(unitsOnly.rows[0].perYear, 300);
  assert.equal(unitsOnly.rows[0].costPerYear, null);
  assert.ok(unitsOnly.rows[0].unitsSince > 0);
  assert.equal(unitsOnly.complete, false);
  assert.equal(exposure(h, { units: { 'NOVA-1': -5 }, cost: 0 }).rows[0].perYear, null, 'zero and negative numbers are not numbers to work with');
  const before = exposure(h, { units: { 'NOVA-1': 100 }, cost: 1 }, new Date(Date.UTC(2024, 0, 1)));
  assert.equal(before.rows[0].unitsSince, 0, 'a change dated in the future counts no units');
});

test('bands, weights and the set of findings built into every unit', () => {
  assert.deepEqual([100, 90, 89, 70, 69, 50, 49, 0].map((s) => bandOf(s).id), ['healthy', 'healthy', 'attention', 'attention', 'risk', 'risk', 'critical', 'critical']);
  assert.deepEqual(Object.keys(BANDS), ['healthy', 'attention', 'risk', 'critical']);
  assert.equal(weightOf({ severity: 'critical', check: 'x' }), WEIGHTS.critical);
  assert.equal(weightOf({ severity: 'warning', check: 'legacy-code' }), 0.5);
  assert.equal(weightOf({ severity: 'warning', check: 'lookalike-in-device' }), 0.25);
  assert.equal(weightOf({ severity: 'info', check: 'lookalike-in-device' }), 0);
  assert.equal(SHARE.steps + SHARE.parts, 1);
  for (const c of SYSTEMATIC) assert.ok(CHECKS[c], c);
  assert.equal(bandOf(CRITICAL_CAP).id, 'risk', 'a company with a critical finding is at risk at best');
});

test('checking the health changes nothing in the library or the findings', () => {
  const index = buildIndex(demo);
  const audit = runAudit(index);
  const before = JSON.stringify([demo, audit.findings]);
  const a = healthCheck(index, audit);
  const b = healthCheck(index, audit);
  assert.equal(JSON.stringify([demo, audit.findings]), before);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
});
