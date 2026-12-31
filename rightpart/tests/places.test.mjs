// Three blind spots the integrity check used to have, on the demo library:
//   1. Places.  Quantities are added up for the whole device, so the right screws fitted in the
//      wrong places add up to exactly what the BOM asks for.
//   2. Swapped steps.  Two steps that trade their fasteners are the same blind spot twice.
//   3. Torque.  A step can tighten a screw to a value the part record disagrees with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildIndex, stepParts } from '../js/core/model.js';
import { runAudit, stepForPlace } from '../js/core/audit.js';
import { healthCheck } from '../js/core/health.js';
import { judge, disputeAt } from '../js/core/verdict.js';
import { verdict } from '../js/healthui.js';

const source = readFileSync(new URL('../data/demo-library.json', import.meta.url), 'utf8');
/** A fresh copy of the demo library, so one test never sees another's changes. */
const demo = () => JSON.parse(source);
const check = (lib) => { const index = buildIndex(lib); const audit = runAudit(index); return { index, audit, health: healthCheck(index, audit) }; };

const nova = (lib) => lib.devices.find((d) => d.id === 'NOVA-1');
const stepOf = (lib, id) => nova(lib).instructions.steps.find((s) => s.id === id);
const refOf = (lib, stepId, code) => stepOf(lib, stepId).parts.find((p) => p.code === code);
const stepIds = (f) => f.steps.map((s) => s.stepId).sort();
const checksOf = (audit, id) => audit.findings.filter((f) => f.check === id);

// ---------------------------------------------------------------- 1. Places

test('the right screws in the wrong places: the totals still add up, the places do not', () => {
  const lib = demo();
  // The top cover takes the 8 mm bezel screw; the bezel keeps the 10 mm cover screw.
  refOf(lib, 'S9', '100-0234').code = '100-0233';
  const { index, audit, health } = check(lib);

  // Nothing is missing and nothing is left over: six of each, exactly as BOM rev C asks.
  assert.equal(checksOf(audit, 'likely-substitution').length, 0, 'the quantities agree, so the old check says nothing');
  assert.equal(checksOf(audit, 'bom-qty').length, 0);

  const places = checksOf(audit, 'wrong-place');
  assert.deepEqual(places.flatMap(stepIds).sort(), ['S7', 'S9'], 'both steps are reported');
  for (const f of places) {
    assert.equal(f.severity, 'critical');
    assert.equal(f.deviceId, 'NOVA-1');
  }
  // The BOM part comes first, the part the step actually fits second.
  const s7 = places.find((f) => stepIds(f).includes('S7'));
  const s9 = places.find((f) => stepIds(f).includes('S9'));
  assert.deepEqual(s7.parts, ['100-0233', '100-0234']);
  assert.deepEqual(s9.parts, ['100-0234', '100-0233']);
  // Each finding names the BOM line's place and the step it belongs to.
  assert.match(s7.title, /front bezel/i);
  assert.match(s9.title, /top cover/i);
  assert.match(s7.detail, /step 9/i, 'and says where the bezel screw went instead');
  assert.match(s9.detail, /step 7/i);

  // The score goes down, and a critical finding caps it at 69 at best.
  assert.ok(health.score < 62, `score ${health.score}`);
  assert.ok(health.critical >= 3);

  // Built into every unit: if the BOM is right, every console leaves with both screws swapped.
  assert.equal(health.systematic.filter((x) => x.finding.check === 'wrong-place').length, 2);

  // At the bench, scanning the cover screw at step 7 is no longer a green tick.
  const dispute = disputeAt(audit, 'NOVA-1', 'S7');
  assert.deepEqual([dispute.bomPart, dispute.disputedPart], ['100-0233', '100-0234']);
  const sp = stepParts(index, stepOf(lib, 'S7')).find((x) => x.part?.id === '100-0234');
  const ev = judge(index, sp, '100-0234', { ...dispute, devRev: 'C' });
  assert.notEqual(ev.result, 'ok', 'no green tick');
  assert.equal(ev.result, 'conflict');
  assert.equal(ev.bomPart, '100-0233');
});

test('without the places check the swap would pass: this is what it used to look like', () => {
  const lib = demo();
  refOf(lib, 'S9', '100-0234').code = '100-0233';
  const { audit } = check(lib);
  // Everything the old checks look at is still in order, which is exactly why it was missed.
  const bomOnly = audit.findings.filter((f) => ['likely-substitution', 'bom-qty', 'steps-not-in-bom', 'bom-not-in-steps'].includes(f.check));
  assert.deepEqual(bomOnly, []);
});

// ---------------------------------------------------------- 2. Swapped steps

test('two steps that trade their screws are both reported', () => {
  const lib = demo();
  refOf(lib, 'S3', '100-0231').code = '100-0235'; // the display screw on the main board
  refOf(lib, 'S6', '100-0235').code = '100-0231'; // the board screw on the display
  const { audit, health } = check(lib);

  // Four of each, exactly as the BOM asks: the quantity checks have nothing to say about either step.
  const onStep = (id, s) => checksOf(audit, id).some((f) => f.deviceId === 'NOVA-1' && stepIds(f).includes(s));
  for (const s of ['S3', 'S6']) for (const id of ['likely-substitution', 'bom-qty']) assert.equal(onStep(id, s), false, `${id} on ${s}`);

  const places = checksOf(audit, 'wrong-place');
  assert.deepEqual(places.flatMap(stepIds).sort(), ['S3', 'S6']);
  for (const f of places) assert.equal(f.severity, 'critical');
  const s3 = places.find((f) => stepIds(f).includes('S3'));
  assert.deepEqual(s3.parts, ['100-0231', '100-0235'], 'the BOM asks for the M3 board screw here');
  assert.match(s3.detail, /step 6/i);
  assert.ok(health.score < 62, `score ${health.score}`);
});

test('places that cannot be matched are said out loud, and never pass as an all-clear', () => {
  // Two screws close enough to be picked for each other, the quantities agree, and the BOM says
  // nothing about where they go.
  const screw = (id, thread, d, pitch) => ({ id, category: 'screw', name: `Button head screw ${thread} x 8`, spec: { head: 'button', drive: 'hex', thread, d, pitch, system: 'metric', length: 8, material: 'A2' }, torque: { value: 0.6, unit: 'N·m' }, details: { function: 'Holds a cover down.' } });
  const lib = {
    schema: 'rightpart/1', meta: { name: 'No Places Ltd' },
    parts: [screw('S-M3', 'M3', 3, 0.5), screw('S-M4', 'M4', 4, 0.7)],
    devices: [{
      id: 'D-1', name: 'Box',
      bom: { rev: 'A', lines: [{ item: 1, code: 'S-M3', qty: 2 }, { item: 2, code: 'S-M4', qty: 2 }] },
      instructions: { rev: 'A', steps: [{ id: 'S1', title: 'Fit the lid', parts: [{ code: 'S-M3', qty: 2 }] }, { id: 'S2', title: 'Fit the base', parts: [{ code: 'S-M4', qty: 2 }] }] },
    }],
  };
  const { audit, health } = check(lib);
  assert.equal(checksOf(audit, 'wrong-place').length, 0, 'nothing can be claimed either way');
  const note = checksOf(audit, 'places-not-checked');
  assert.equal(note.length, 1);
  assert.equal(note[0].deviceId, 'D-1');
  assert.match(note[0].title, /totals match, places not checked/i);
  assert.deepEqual(note[0].parts.sort(), ['S-M3', 'S-M4']);
  // It costs no points: nothing was found. It only stops the report claiming everything agrees.
  assert.equal(note[0].severity, 'info');
  assert.equal(health.score, 100);
  assert.ok(health.checks.find((c) => c.id === 'places-not-checked').found > 0, 'the report says the places were not checked');
});

test('a BOM line whose place names a step is matched; an unclear one is not', () => {
  const steps = [
    { id: 'S1', title: 'Fit the four board standoffs', summary: 'Screw four standoffs into the base plate where the main board will sit.' },
    { id: 'S3', title: 'Fit the main board', summary: 'Lower the board onto the standoffs and fix it with four screws and nylon washers.' },
    { id: 'S6', title: 'Fit the display', summary: 'Fix the display to the front frame with four M2.5 screws.' },
    { id: 'S7', title: 'Fit the front bezel', summary: 'Fit the bezel over the display and fix it with six button head screws.' },
  ];
  const place = (where) => stepForPlace(steps, where)?.st.id ?? null;
  assert.equal(place('Board screws'), 'S3', 'the title weighs double, so "main board" wins over "board standoffs"');
  assert.equal(place('Board standoffs'), 'S1');
  assert.equal(place('Display'), 'S6', 'three steps mention the display; only one is titled for it');
  assert.equal(place('Front bezel'), 'S7');
  assert.equal(place('Fan'), null, 'nothing matches');
  assert.equal(place(''), null, 'no place given');
  assert.equal(place('a the of'), null, 'short words place nothing');
});

// ---------------------------------------------------------------- 3. Torque

test('a torque in a step that the part record disagrees with is flagged, never guessed', () => {
  const lib = demo();
  refOf(lib, 'S3', '100-0231').torque = { value: 6, unit: 'N·m' }; // the record says 0.4
  const { audit, health } = check(lib);

  const bad = checksOf(audit, 'torque-mismatch');
  assert.equal(bad.length, 1);
  const f = bad[0];
  assert.equal(f.severity, 'warning');
  assert.equal(f.deviceId, 'NOVA-1');
  assert.deepEqual(f.parts, ['100-0231']);
  assert.deepEqual(stepIds(f), ['S3']);
  assert.match(f.title, /6 N·m/);
  assert.match(f.title, /0\.4 N·m/);
  assert.match(f.suggestion, /engineer/i, 'an engineer confirms which value is right');
  // Nothing is invented: neither value is presented as the right one.
  assert.ok(!/should be/i.test(f.detail), f.detail);
  assert.ok(health.score < 62, `score ${health.score}`);
});

test('a torque only one of the two records has is not a disagreement', () => {
  const lib = demo();
  // The part record has no torque at all (100-0235), so a step value adds information.
  refOf(lib, 'S6', '100-0235').torque = { value: 0.3, unit: 'N·m' };
  const { audit } = check(lib);
  assert.equal(checksOf(audit, 'torque-mismatch').length, 0);
  assert.equal(checksOf(audit, 'missing-torque').filter((f) => f.deviceId === 'NOVA-1' && stepIds(f).includes('S6')).length, 0, 'the step now says how tight');
});

test('the same torque written another way is the same torque', () => {
  const lib = demo();
  refOf(lib, 'S3', '100-0231').torque = { value: 0.4, unit: 'Nm' };
  assert.equal(checksOf(check(lib).audit, 'torque-mismatch').length, 0);
  const other = demo();
  refOf(other, 'S3', '100-0231').torque = { value: 0.4, unit: 'N·m', tolerance: '±10%' };
  assert.equal(checksOf(check(other).audit, 'torque-mismatch').length, 0, 'a tolerance is not a different value');
});

// -------------------------------------------------- 4. All three, and the score

test('all three mistakes planted at once: each one is found and the score falls', () => {
  const clean = check(demo()).health;
  assert.equal(clean.score, 62, 'the demo library as published');

  const lib = demo();
  refOf(lib, 'S9', '100-0234').code = '100-0233';   // 1. the cover takes the bezel screw
  refOf(lib, 'S3', '100-0231').code = '100-0235';   // 2. two steps trade their screws
  refOf(lib, 'S6', '100-0235').code = '100-0231';
  refOf(lib, 'S6', '100-0231').torque = { value: 6, unit: 'N·m' }; // 3. and it is tightened to 6
  const { audit, health } = check(lib);

  assert.deepEqual(checksOf(audit, 'wrong-place').flatMap(stepIds).sort(), ['S3', 'S6', 'S7', 'S9']);
  assert.equal(checksOf(audit, 'torque-mismatch').length, 1);
  assert.ok(health.score < clean.score, `${health.score} is not below ${clean.score}`);
  assert.ok(health.critical >= 5);
  assert.ok(health.score <= 69, 'with a critical finding the score cannot pass 69');

  // Each planted mistake, on its own, takes the score down.
  const one = (plant) => { const l = demo(); plant(l); return check(l).health.score; };
  assert.ok(one((l) => { refOf(l, 'S9', '100-0234').code = '100-0233'; }) < clean.score, 'places');
  assert.ok(one((l) => { refOf(l, 'S3', '100-0231').code = '100-0235'; refOf(l, 'S6', '100-0235').code = '100-0231'; }) < clean.score, 'swapped steps');
  assert.ok(one((l) => { refOf(l, 'S3', '100-0231').torque = { value: 6, unit: 'N·m' }; }) < clean.score, 'torque');
});

test('the demo library as published: no place called wrong, only places not confirmed', () => {
  const { audit, health } = check(demo());
  for (const id of ['wrong-place', 'torque-mismatch']) {
    assert.deepEqual(checksOf(audit, id), [], `${id} fired on the unchanged demo`);
  }
  // Its BOM does name places that no step names back - the rating label goes on the rear wall,
  // which step 4 mentions and step 10 applies - so the check says so, as a note worth no points.
  const note = checksOf(audit, 'places-not-checked');
  assert.deepEqual(note.map((f) => f.deviceId), ['NOVA-1', 'LX-1']);
  for (const f of note) assert.equal(f.severity, 'info');
  assert.ok(note.some((f) => /500-4002/.test(f.detail) && /step 10/.test(f.detail)));
  assert.equal(health.score, 62, 'a note the check cannot settle costs nothing');
});

// --------------------------------- 5. Places that no look-alike gives away

test("parts that look nothing alike can still be fitted in each other's places", () => {
  // An M3 × 6 pan Phillips and an M8 × 40 hex bolt: nobody would pick one for the other, but the
  // documents still put each in the other's place, and the totals say nothing is wrong.
  const lib = {
    schema: 'rightpart/1', meta: { name: 'Two Screws Ltd' },
    parts: [
      { id: 'SC-M3', category: 'screw', name: 'Pan head screw M3 x 6, Phillips', spec: { head: 'pan', drive: 'phillips', thread: 'M3', d: 3, pitch: 0.5, system: 'metric', length: 6, material: 'A2' }, torque: { value: 0.4, unit: 'N·m' }, details: { function: 'Holds the lid.' } },
      { id: 'SC-M8', category: 'screw', name: 'Hex head bolt M8 x 40', spec: { head: 'hex', drive: 'external', thread: 'M8', d: 8, pitch: 1.25, system: 'metric', length: 40, material: 'steel' }, torque: { value: 25, unit: 'N·m' }, details: { function: 'Holds the base frame.' } },
    ],
    devices: [{
      id: 'D-2', name: 'Trolley',
      bom: { rev: 'A', lines: [{ item: 1, code: 'SC-M3', qty: 4, where: 'Lid' }, { item: 2, code: 'SC-M8', qty: 4, where: 'Base frame' }] },
      instructions: { rev: 'A', steps: [
        { id: 'S1', title: 'Fit the lid', parts: [{ code: 'SC-M8', qty: 4 }] },
        { id: 'S2', title: 'Fit the base frame', parts: [{ code: 'SC-M3', qty: 4 }] },
      ] },
    }],
  };
  const { audit, health } = check(lib);
  assert.equal(checksOf(audit, 'bom-qty').length, 0, 'four of each, as the BOM asks');

  const places = checksOf(audit, 'wrong-place');
  assert.deepEqual(places.flatMap(stepIds).sort(), ['S1', 'S2'], 'a finding on each step');
  const s1 = places.find((f) => stepIds(f).includes('S1'));
  assert.deepEqual(s1.parts, ['SC-M3', 'SC-M8'], 'the BOM asks for the M3 on the lid');
  assert.match(s1.title, /lid/i);
  assert.match(s1.detail, /step 2/i, 'and says where the M3 really is');
  // Nobody can pick an M8 × 40 for an M3 × 6: the step stops at the bench instead of shipping wrong.
  for (const f of places) assert.equal(f.severity, 'warning');
  assert.equal(health.systematic.length, 0, 'a step nobody can carry out is not built into every unit');

  assert.ok(health.score < 100, `score ${health.score}`);
  assert.notEqual(verdict(health).head, 'Nothing to report');
  assert.equal(verdict(health).cls, 'warn');
});

test('NOVA-1: the power supply screws and the fan screws change places', () => {
  const lib = demo();
  refOf(lib, 'S2', 'SCR-TX-36').code = '100-0237';  // the 25 mm fan screw on the power supply
  refOf(lib, 'S4', '100-0237').code = 'SCR-TX-36';  // the 6 mm Torx screw on the fan
  const { audit, health } = check(lib);
  assert.equal(checksOf(audit, 'bom-qty').length, 0, 'four of each, as the BOM asks');

  const places = checksOf(audit, 'wrong-place');
  assert.deepEqual(places.flatMap(stepIds).sort(), ['S2', 'S4'], 'both steps, not an unplaceable note');
  const s2 = places.find((f) => stepIds(f).includes('S2'));
  const s4 = places.find((f) => stepIds(f).includes('S4'));
  assert.deepEqual(s2.parts, ['100-0236', '100-0237']);
  assert.deepEqual(s4.parts, ['100-0237', '100-0236']);
  // Each finding names the place the BOM gives the part and the step it is really fitted in.
  assert.match(s2.title, /power supply flanges/i);
  assert.match(s2.detail, /step 4/i);
  assert.match(s4.title, /fan/i);
  assert.match(s4.detail, /step 2/i);
  assert.ok(health.score < 62, `score ${health.score}`);

  // And nothing still says these lines could not be matched to a step, because they were.
  for (const f of checksOf(audit, 'places-not-checked')) {
    assert.ok(!/100-0236|100-0237/.test(f.detail), `the note still names a placed line: ${f.detail}`);
  }
});

test('a place whose text names the wrong step is not reported as a mistake', () => {
  // "PCB to standoffs" means the screws that hold the PCB down onto them, so the words match the
  // standoff step while the screws belong to the board step. Nothing there is traded, so the check
  // must not call it a mistake; it says the place could not be confirmed instead.
  const lib = {
    schema: 'rightpart/1', meta: { name: 'Orbit-like Ltd' },
    parts: [
      { id: 'P-SCREW', category: 'screw', name: 'Pan head screw M3 x 8', spec: { head: 'pan', drive: 'phillips', thread: 'M3', d: 3, pitch: 0.5, system: 'metric', length: 8, material: 'A2' }, torque: { value: 0.5, unit: 'N·m' }, details: { function: 'Holds the board.' } },
      { id: 'P-TWIN', category: 'screw', name: 'Pan head screw M3 x 10', spec: { head: 'pan', drive: 'phillips', thread: 'M3', d: 3, pitch: 0.5, system: 'metric', length: 10, material: 'A2' }, torque: { value: 0.5, unit: 'N·m' }, details: { function: 'Holds the bracket.' } },
      { id: 'P-STAND', category: 'standoff', name: 'Hex standoff M3 x 10', spec: { thread: 'M3', d: 3, pitch: 0.5, system: 'metric', length: 10, gender: 'M-F', material: 'brass-ni' }, torque: { value: 0.5, unit: 'N·m' }, details: { function: 'Carries the board.' } },
      { id: 'P-BOARD', category: 'pcb', name: 'Main board', details: { function: 'Runs it.' } },
      { id: 'P-BRACKET', category: 'mechanical', name: 'Bracket', details: { function: 'Braces it.' } },
    ],
    devices: [{
      id: 'D-3', name: 'Scanner',
      bom: { rev: 'A', lines: [
        { item: 10, code: 'P-STAND', qty: 4, where: 'PCB corners' },
        { item: 20, code: 'P-BOARD', qty: 1, where: 'Board' },
        { item: 30, code: 'P-SCREW', qty: 4, where: 'PCB to standoffs' },
        { item: 40, code: 'P-BRACKET', qty: 1, where: 'Bracket' },
        { item: 50, code: 'P-TWIN', qty: 2, where: 'Bracket' },
      ] },
      instructions: { rev: 'A', steps: [
        { id: 'S1', title: 'Fit the standoffs', parts: [{ code: 'P-STAND', qty: 4 }] },
        { id: 'S2', title: 'Fit the main board', parts: [{ code: 'P-BOARD', qty: 1 }, { code: 'P-SCREW', qty: 4 }] },
        { id: 'S3', title: 'Fit the bracket', parts: [{ code: 'P-BRACKET', qty: 1 }, { code: 'P-TWIN', qty: 2 }] },
      ] },
    }],
  };
  const { audit } = check(lib);
  assert.deepEqual(checksOf(audit, 'wrong-place'), [], 'a word that matches the wrong step is not evidence');
  // The screws have a look-alike on this bench, so the check says their place was not confirmed,
  // and it says so truthfully: the words did point at a step, just not at one that fits them.
  const note = checksOf(audit, 'places-not-checked');
  assert.equal(note.length, 1);
  assert.match(note[0].detail, /P-SCREW/);
  assert.ok(!/could not be matched to a step/.test(note[0].detail), note[0].detail);
  assert.match(note[0].detail, /step 1/i, 'it names the step the words pointed at');
});

// ------------------------------- 6. Displacements that are not a two-way swap

/** A screw that exists only to be in the wrong place. */
const scr = (id, thread, d, pitch, length) => ({ id, category: 'screw', name: `Screw ${thread} x ${length}`, spec: { head: 'pan', drive: 'phillips', thread, d, pitch, system: 'metric', length, material: 'A2' }, torque: { value: 1, unit: 'N·m' }, details: { function: 'Holds something.' } });

test('three screws rotated between three places: every one of them is reported', () => {
  // The lid takes the base frame's bolt, the base frame takes the handle's, the handle takes the
  // lid's. No two were swapped, so nothing is traded back, and every total still adds up.
  const lib = {
    schema: 'rightpart/1', meta: { name: 'Rotary Ltd' },
    parts: [scr('SC-M3', 'M3', 3, 0.5, 6), scr('SC-M8', 'M8', 8, 1.25, 40), scr('SC-M5', 'M5', 5, 0.8, 16)],
    devices: [{
      id: 'D-4', name: 'Cabinet',
      bom: { rev: 'A', lines: [
        { item: 1, code: 'SC-M3', qty: 4, where: 'Lid' },
        { item: 2, code: 'SC-M8', qty: 4, where: 'Base frame' },
        { item: 3, code: 'SC-M5', qty: 4, where: 'Handle' },
      ] },
      instructions: { rev: 'A', steps: [
        { id: 'S1', title: 'Fit the lid', parts: [{ code: 'SC-M8', qty: 4 }] },
        { id: 'S2', title: 'Fit the base frame', parts: [{ code: 'SC-M5', qty: 4 }] },
        { id: 'S3', title: 'Fit the handle', parts: [{ code: 'SC-M3', qty: 4 }] },
      ] },
    }],
  };
  const { audit, health } = check(lib);
  assert.equal(checksOf(audit, 'bom-qty').length, 0, 'four of each, as the BOM asks');

  const places = checksOf(audit, 'wrong-place');
  assert.deepEqual(places.flatMap(stepIds).sort(), ['S1', 'S2', 'S3'], 'all three steps');
  const s1 = places.find((f) => stepIds(f).includes('S1'));
  assert.deepEqual(s1.parts, ['SC-M3', 'SC-M8'], 'the lid takes the M3; the M8 is what is fitted there');
  assert.match(s1.title, /lid/i);
  assert.match(s1.detail, /step 3/i, 'and the M3 went to step 3, not back to step 2');

  assert.ok(health.score < 100, `score ${health.score}`);
  assert.notEqual(verdict(health).head, 'Nothing to report');
});

test('a step that fits a screw belonging to another step, and a step left with none', () => {
  // The lid step fits its own screw and the handle's as well; the handle step gets no screw at all.
  // Nothing is missing from the totals: all four handle screws were used, just in the wrong joint.
  const lib = {
    schema: 'rightpart/1', meta: { name: 'Spare Screw Ltd' },
    parts: [
      scr('SC-M3', 'M3', 3, 0.5, 6), scr('SC-M5', 'M5', 5, 0.8, 16),
      { id: 'HD-1', category: 'mechanical', name: 'Handle', details: { function: 'You hold it.' } },
    ],
    devices: [{
      id: 'D-5', name: 'Case',
      bom: { rev: 'A', lines: [
        { item: 1, code: 'SC-M3', qty: 4, where: 'Lid' },
        { item: 2, code: 'HD-1', qty: 1, where: 'Handle' },
        { item: 3, code: 'SC-M5', qty: 4, where: 'Handle' },
      ] },
      instructions: { rev: 'A', steps: [
        { id: 'S1', title: 'Fit the lid', parts: [{ code: 'SC-M3', qty: 4 }, { code: 'SC-M5', qty: 4 }] },
        { id: 'S2', title: 'Fit the handle', parts: [{ code: 'HD-1', qty: 1 }] },
      ] },
    }],
  };
  const { audit, health } = check(lib);
  assert.equal(checksOf(audit, 'bom-qty').length, 0, 'the counts agree for both screws');
  assert.equal(checksOf(audit, 'steps-not-in-bom').length, 0);
  assert.equal(checksOf(audit, 'bom-not-in-steps').length, 0);

  const places = checksOf(audit, 'wrong-place');
  assert.equal(places.length, 1);
  assert.deepEqual(stepIds(places[0]), ['S1'], 'the step that fits a screw belonging elsewhere');
  assert.deepEqual(places[0].parts, ['SC-M3', 'SC-M5']);
  assert.match(places[0].detail, /step 2/i, 'the handle is where the M5 belongs');
  assert.match(places[0].detail, /handle/i);

  assert.ok(health.score < 100, `score ${health.score}`);
  assert.notEqual(verdict(health).head, 'Nothing to report');

  // One report, not two: the note must not repeat what the finding already explains.
  for (const f of checksOf(audit, 'places-not-checked')) assert.ok(!/SC-M5/.test(f.detail), f.detail);
});

test('a place the words point at is noted even when no look-alike is involved', () => {
  // The same "PCB to standoffs" shape as before, with nothing on the bench to confuse the screw
  // with. The place still could not be confirmed, so it is still said out loud.
  const lib = {
    schema: 'rightpart/1', meta: { name: 'Lone Screw Ltd' },
    parts: [
      { id: 'P-SCREW', category: 'screw', name: 'Pan head screw M3 x 8', spec: { head: 'pan', drive: 'phillips', thread: 'M3', d: 3, pitch: 0.5, system: 'metric', length: 8, material: 'A2' }, torque: { value: 0.5, unit: 'N·m' }, details: { function: 'Holds the board.' } },
      { id: 'P-STAND', category: 'standoff', name: 'Hex standoff M3 x 10', spec: { thread: 'M3', d: 3, pitch: 0.5, system: 'metric', length: 10, gender: 'M-F', material: 'brass-ni' }, torque: { value: 0.5, unit: 'N·m' }, details: { function: 'Carries the board.' } },
      { id: 'P-BOARD', category: 'pcb', name: 'Main board', details: { function: 'Runs it.' } },
    ],
    devices: [{
      id: 'D-6', name: 'Reader',
      bom: { rev: 'A', lines: [
        { item: 10, code: 'P-STAND', qty: 4, where: 'PCB corners' },
        { item: 20, code: 'P-BOARD', qty: 1, where: 'Board' },
        { item: 30, code: 'P-SCREW', qty: 4, where: 'PCB to standoffs' },
      ] },
      instructions: { rev: 'A', steps: [
        { id: 'S1', title: 'Fit the standoffs', parts: [{ code: 'P-STAND', qty: 4 }] },
        { id: 'S2', title: 'Fit the main board', parts: [{ code: 'P-BOARD', qty: 1 }, { code: 'P-SCREW', qty: 4 }] },
      ] },
    }],
  };
  const { audit } = check(lib);
  assert.deepEqual(checksOf(audit, 'wrong-place'), [], 'the board step is given no fastener by the BOM: nothing to compare');
  const note = checksOf(audit, 'places-not-checked');
  assert.equal(note.length, 1, 'said even though P-SCREW has no look-alike here');
  assert.match(note[0].detail, /P-SCREW/);
  assert.match(note[0].detail, /step 1/i, 'it names the step the words pointed at');
  assert.ok(!/could not be matched to a step/.test(note[0].detail), note[0].detail);
});
