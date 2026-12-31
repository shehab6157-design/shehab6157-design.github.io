// Health check: the one-page answer to "can we trust our documents to put the right part into
// every unit?" A score that can be redone by hand, what to fix first, what it could cost in the
// company's own numbers, and a report to print or share. Everything is worked out on this device.
import { html, th, icon, toast, fmtDay, rich } from '../ui.js';
import { t, getLanguage } from '../core/i18n.js';
import { get, put } from '../store.js';
import { healthCheck, exposure, BANDS, WEIGHTS, SHARE, CRITICAL_POINTS, CRITICAL_CAP } from '../core/health.js';
import { findingCard } from '../components.js';
import { gauge, verdict } from '../healthui.js';

const nf = (n, digits = 0) => { try { return new Intl.NumberFormat(getLanguage(), { maximumFractionDigits: digits, numberingSystem: 'latn' }).format(n); } catch { return String(n); } };
const pct = (share) => `${Math.round((share || 0) * 100)}%`;
/** A number that must keep its own order inside right-to-left text. */
const num = (v) => html`<bdi dir="ltr" class="nobr">${v}</bdi>`;

const companyName = (app) => (app.workspace?.kind === 'demo' ? t('Demo (fictional products)') : app.workspace?.name || app.libName);

function scopeNote(h) {
  if (h.scope === 'full') return '';
  const text = h.scope === 'steps' ? t('No BOM was loaded, so the steps could not be compared with a parts list. Load the BOM for the full check.')
    : h.scope === 'bom' ? t('No assembly steps were loaded, so the check covered the parts list and the BOMs only. Load the work instructions for the full check.')
      : t('Only a parts list was loaded. Load a BOM and the work instructions for the full check.');
  return html`<div class="callout info">${icon('info')}<div><p class="t">${t('A partial check')}</p><p>${text}</p><div class="acts no-print"><a class="btn sm" href="#/load">${icon('upload')}${t('Load company data')}</a></div></div></div>`;
}

function scoreTable(h) {
  const counted = (x) => t('{clean} with nothing found, {warned} with a warning, {critical} critical, of {total}', { clean: x.clean, warned: x.warned, critical: x.critical, total: x.total });
  const both = h.steps.share != null && h.parts.share != null;
  // On a narrow screen the middle column folds under the label, so the result always fits.
  const row = (label, found, result, cls = '', rowCls = '') => html`<tr class="${rowCls}"><td>${label}<div class="hc-sub">${found}</div></td><td class="hc-mid">${found}</td><td class="num ${cls}">${result}</td></tr>`;
  return html`<div class="tbl-wrap"><table class="tbl hc-score-tbl">
    <thead><tr><th>${t('What counts')}</th><th class="hc-mid">${t('What was found')}</th><th class="num">${t('Result')}</th></tr></thead>
    <tbody>
      ${h.steps.share != null ? row(html`<b>${t('Assembly steps')}</b>${both ? html` <span class="muted">${num(`${Math.round(SHARE.steps * 100)}%`)}</span>` : ''}`, counted(h.steps), num(pct(h.steps.share))) : ''}
      ${h.parts.share != null ? row(html`<b>${t('Parts in use')}</b>${both ? html` <span class="muted">${num(`${Math.round(SHARE.parts * 100)}%`)}</span>` : ''}`, counted(h.parts), num(pct(h.parts.share))) : ''}
      ${both ? row(html`<b>${t('Together')}</b>`, num(`${SHARE.steps} × ${nf(h.steps.share * 100, 1)} + ${SHARE.parts} × ${nf(h.parts.share * 100, 1)}`), num(nf(h.base, 1))) : ''}
      ${h.critical ? row(html`<b>${t('Critical findings')}</b>`, t('{n, plural, one {# critical finding} other {# critical findings}}', { n: h.critical }), num(`−${h.penalty}`), 'bad') : ''}
      ${h.capped ? row(html`<b>${t('Limit')}</b>`, t('With a critical finding the score cannot be above {cap}.', { cap: CRITICAL_CAP }), num(CRITICAL_CAP)) : ''}
      ${row(html`<b>${t('Score')}</b>`, BANDS[h.band].label, html`<b>${num(h.score)}</b>`, '', 'total')}
    </tbody>
  </table></div>
  <ul class="small muted hc-rules">
    <li>${t('A step counts 1 when nothing was found in it, {w} with a warning, {l} when its only warning is a look-alike part, and 0 with a critical finding. Every part in use is counted the same way.', { w: 1 - WEIGHTS.warning, l: 1 - WEIGHTS.lookalike })}</li>
    <li>${t('Steps count for {s} of the score and parts for {p}.', { s: `${Math.round(SHARE.steps * 100)}%`, p: `${Math.round(SHARE.parts * 100)}%` })}</li>
    <li>${t('Critical findings take points off: {first} for the first, {each} for each one more, {max} at most. With any critical finding the score cannot be above {cap}.', { first: CRITICAL_POINTS.first, each: CRITICAL_POINTS.each, max: CRITICAL_POINTS.max, cap: CRITICAL_CAP })}</li>
  </ul>
  <div class="hc-bands">${Object.values(BANDS).map((b, i, all) => html`<span class="hc-chip band-${b.id}"><b>${num(`${b.min}–${i ? all[i - 1].min - 1 : 100}`)}</b><span>${b.label}</span></span>`)}</div>`;
}

/** The cost table: redrawn as the numbers are typed. */
function costOut(h, state, today) {
  const e = exposure(h, state, today);
  const cur = String(state.currency || '').trim();
  const money = (n) => (n == null ? '–' : num(`${cur}${cur.length > 1 ? ' ' : ''}${nf(n)}`));
  const units = (n) => (n == null ? '–' : num(nf(n)));
  const anyDated = e.rows.some((r) => r.since);
  const big = e.complete ? html`<div class="hc-cost-big">
      <div><span class="k">${t('Each year the documents stay as they are')}</span><span class="v">${money(e.total.costPerYear)}</span><span class="n">${t('{n} units to open and correct', { n: nf(e.total.perYear) })}</span></div>
      ${e.total.costSince != null ? html`<div><span class="k">${t('Already built since the change')}</span><span class="v">${money(e.total.costSince)}</span><span class="n">${t('about {n} units', { n: nf(e.total.unitsSince) })}</span></div>` : ''}
    </div>` : html`<p class="small hc-cost-hint">${icon('info')} ${t('Type your two numbers above to see the estimate.')}</p>`;
  return html`${big}
    <div class="tbl-wrap"><table class="tbl hc-cost-tbl">
      <thead><tr><th>${t('Device')}</th><th class="num">${t('Units a year')}</th><th class="num">${t('Cost a year')}</th>${anyDated ? html`<th>${t('Since')}</th><th class="num">${t('Units since')}</th><th class="num">${t('Cost since')}</th>` : ''}</tr></thead>
      <tbody>${e.rows.map((r) => html`<tr>
        <td><b>${r.name}</b><div class="tiny muted">${t('{n, plural, one {# finding built into every unit} other {# findings built into every unit}}', { n: r.findings })}</div></td>
        <td class="num">${units(r.perYear)}</td><td class="num">${money(r.costPerYear)}</td>
        ${anyDated ? html`<td>${r.since ? html`${fmtDay(Date.parse(r.since.date))}<div class="tiny muted">${r.since.eco ? html`<span class="code">${r.since.eco}</span> · ` : ''}${t('{n} years', { n: nf(r.years, 1) })}</div>` : html`<span class="muted">${t('no dated change on record')}</span>`}</td><td class="num">${r.unitsSince == null ? '–' : html`<span class="nobr">≈ ${units(r.unitsSince)}</span>`}</td><td class="num">${r.costSince == null ? '–' : html`<span class="nobr">≈ ${money(r.costSince)}</span>`}</td>` : ''}
      </tr>`)}</tbody>
    </table></div>`;
}

function summaryText(app, h, state, today) {
  const lines = [
    t('RightPart health check: {company}', { company: companyName(app) }),
    fmtDay(today.getTime()),
    '',
    h.score == null ? t('Not enough data to score yet.') : t('Score: {score} of 100 ({band})', { score: h.score, band: BANDS[h.band].label }),
    t('{c} critical, {w} warnings.', { c: h.critical, w: h.warning }),
  ];
  if (h.systematic.length) lines.push(t('{n, plural, one {# finding is built into every unit} other {# findings are built into every unit}}', { n: h.systematic.length }) + '.');
  const top = h.fixFirst.slice(0, 5);
  if (top.length) { lines.push('', t('Fix first:')); top.forEach((f, i) => lines.push(`${i + 1}. ${f.title}`)); }
  const e = exposure(h, state, today);
  if (e.complete) {
    const cur = String(state.currency || '').trim();
    const money = (n) => `${cur}${cur.length > 1 ? ' ' : ''}${nf(n)}`;
    lines.push('', e.total.costSince != null
      ? t('Estimated cost to correct: {year} a year, {since} for the units already built since the change.', { year: money(e.total.costPerYear), since: money(e.total.costSince) })
      : t('Estimated cost to correct: {year} a year.', { year: money(e.total.costPerYear) }));
  }
  const c = h.coverage;
  lines.push('', t('Checked: {parts} parts under {codes} codes, {devices, plural, one {# device} other {# devices}}, {lines} BOM lines and {steps} steps, against {checks} kinds of mistakes.', { parts: c.parts, codes: c.codes, devices: c.devices, lines: c.bomLines, steps: c.steps, checks: c.checks }));
  // Bidi isolation marks are for the screen; plain text for an e-mail or a chat goes without them.
  return lines.join('\n').replace(/[\u2066-\u2069]/g, '');
}

export default async function healthView({ app }) {
  const h = app.health?.ready != null ? app.health : healthCheck(app.index, app.audit);
  const demo = app.source === 'demo';
  const today = new Date();
  if (!h.ready) {
    return {
      title: t('Health check'),
      html: html`<div class="page narrow"><section class="hero">
        <h1>${t('Health check')}</h1>
        <p class="lede">${t('Load the parts list, the BOMs and the work instructions a company already has. RightPart checks them against each other and gives a score, what to fix first, and a report to print.')}</p>
        <div class="row"><a class="btn primary" href="#/load">${icon('upload')}${t('Load company data')}</a><a class="btn" href="#/companies">${icon('building')}${t('Open the demo')}</a></div>
      </section></div>`,
    };
  }

  const saved = (await get('kv', 'health'))?.value;
  const withUnits = h.devices.filter((d) => d.systematic.length);
  const dated = withUnits.some((d) => d.systematic.some((x) => x.since));
  const state = saved || (demo
    ? { units: Object.fromEntries(withUnits.map((d) => [d.id, 1200])), cost: 40, currency: '$', example: true }
    : { units: {}, cost: '', currency: getLanguage() === 'he' ? '₪' : '$', example: false });
  const v = verdict(h);
  const c = h.coverage;
  const crit = h.fixFirst.filter((f) => f.severity === 'critical');
  const warn = h.fixFirst.filter((f) => f.severity === 'warning');
  const shownCrit = crit.slice(0, 6), shownWarn = warn.slice(0, 4);
  const more = h.fixFirst.length - shownCrit.length - shownWarn.length;
  const lookalikes = h.checks.find((x) => x.id === 'lookalike-in-device')?.found || 0;
  const noTorque = h.checks.find((x) => x.id === 'missing-torque')?.found || 0;
  const next = [
    h.systematic.length ? t('Confirm with engineering which document is right for what is built into every unit, correct it, and decide what to do about the units already built.') : '',
    h.critical > h.systematic.length ? t('Fix the other critical findings before anyone builds from these documents.') : '',
    c.drafts ? t('{n, plural, one {Have an engineer review the # step read from a PDF.} other {Have an engineer review the # steps read from PDFs.}}', { n: c.drafts }) : '',
    lookalikes ? t('Give look-alike parts separate bins and labels with signal marks, and scan the bin at those steps.') : '',
    noTorque ? t('Add the missing torque values, so nobody tightens by feel.') : '',
    h.scope !== 'full' ? t('Load what is missing (BOM or work instructions) for the full check.') : '',
    t('Run one build in build mode: every bin is scanned before fitting, and every wrong part stopped is counted.'),
    t('Check again after every engineering change: load the new files and open this page.'),
  ].filter(Boolean);

  return {
    title: t('Health check'),
    html: html`<div class="page narrow hc">
      <div class="page-head">
        <div>
          <h1>${t('Health check')}</h1>
          <p class="hc-for"><b dir="auto">${companyName(app)}</b> · ${fmtDay(today.getTime())}</p>
        </div>
        <div class="print-only hc-brand">RightPart</div>
        <div class="row no-print">
          <button class="btn primary" type="button" id="hcPrint">${icon('print')}${t('Print or save as PDF')}</button>
          <button class="btn" type="button" id="hcShare">${icon('send')}${t('Share the summary')}</button>
          <a class="btn" href="#/load">${icon('upload')}${t('Check other files')}</a>
        </div>
      </div>
      ${demo ? html`<div class="demo-pill">${icon('info')}<span>${t('Demo: made-up products and parts.')}</span><a class="no-print" href="#/load">${t('Check your own files')}</a></div>` : ''}

      <section class="card hc-top band-${h.band || 'none'}">
        <div class="hc-dial">${h.score == null ? html`<div class="hc-noscore">${icon('info')}<span>${t('Not enough data to score yet.')}</span></div>` : html`${gauge(h.score, h.band)}<div class="hc-band">${BANDS[h.band].label}</div>`}</div>
        <div class="hc-verdict ${v.cls}">
          <h2>${v.head}</h2>
          <p>${v.text}</p>
          <div class="hc-kpis">
            <div class="kpi ${h.critical ? 'bad' : ''}"><span class="v">${num(h.critical)}</span><span class="k">${t('Critical: stop and fix')}</span></div>
            <div class="kpi ${h.warning ? 'warn' : ''}"><span class="v">${num(h.warning)}</span><span class="k">${t('Warnings')}</span></div>
            ${h.steps.share != null ? html`<div class="kpi"><span class="v">${num(`${h.steps.clean}/${h.steps.total}`)}</span><span class="k">${t('Steps with nothing found')}</span></div>` : ''}
            ${h.parts.share != null ? html`<div class="kpi"><span class="v">${num(`${h.parts.clean}/${h.parts.total}`)}</span><span class="k">${t('Parts with nothing found')}</span></div>` : ''}
          </div>
        </div>
        <p class="hc-checked small muted">${t('Checked: {parts} parts under {codes} codes, {devices, plural, one {# device} other {# devices}}, {lines} BOM lines and {steps} steps, against {checks} kinds of mistakes.', { parts: nf(c.parts), codes: nf(c.codes), devices: c.devices, lines: nf(c.bomLines), steps: nf(c.steps), checks: c.checks })} ${t('Everything was read and worked out on this device; nothing was uploaded.')}</p>
      </section>

      ${scopeNote(h)}

      ${h.fixFirst.length ? html`<section class="stack hc-sec">
        <h2 class="sec-h">${icon('wrench')}${t('Fix first')}</h2>
        ${h.systematic.length ? html`<p class="small muted">${t('First what is built into every unit, then the other critical findings, then the warnings.')}</p>` : ''}
        <div class="stack">${shownCrit.map((f) => findingCard(f, app))}${shownWarn.map((f) => findingCard(f, app, { compact: true }))}</div>
        ${more > 0 ? html`<p class="small">${t('{n, plural, one {# more finding} other {# more findings}} in the full list.', { n: more })}</p>` : ''}
        <div class="row no-print"><a class="btn" href="#/audit">${icon('shield')}${t('Open the integrity check')} (${h.critical + h.warning})</a></div>
      </section>` : ''}

      ${withUnits.length ? html`<section class="card hc-cost hc-sec">
        <div class="card-head"><h2>${icon('tag')} ${t('What it could cost')}</h2></div>
        <div class="card-body stack">
          <p>${dated ? t('If the BOM is right and people followed the instructions, every unit built since the change carries the finding.') : t('If the BOM is right and people followed the instructions, every unit built from them carries the finding.')} ${t('Two numbers of your own turn that into money: how many units you build a year, and what it costs to open one and correct it.')}</p>
          <form class="hc-inputs no-print" id="hcForm" autocomplete="off">
            ${withUnits.map((d) => html`<div class="field"><label for="hcU-${d.id}">${th('Units of {device} built a year', { device: html`<b>${d.name}</b>` })}</label><input id="hcU-${d.id}" data-units="${d.id}" type="text" inputmode="numeric" dir="ltr" value="${state.units?.[d.id] ?? ''}" placeholder="0"></div>`)}
            <div class="field"><label for="hcCost">${t('Cost to open and correct one unit')}</label><div class="hc-money"><input id="hcCur" type="text" dir="ltr" maxlength="4" value="${state.currency || ''}" aria-label="${t('Currency')}"><input id="hcCost" type="text" inputmode="decimal" dir="ltr" value="${state.cost ?? ''}" placeholder="0"></div></div>
          </form>
          ${state.example ? html`<p class="small hc-example" id="hcExample">${icon('info')} ${t('Example numbers. Change them to your own.')}</p>` : ''}
          <div id="hcCostOut" aria-live="polite">${costOut(h, state, today)}</div>
          <p class="tiny muted">${t('An estimate, not a fact: it is arithmetic on your two numbers and, where an engineering change is on record, its date. It assumes a steady build rate, and it leaves out scrap, delays, complaints and recalls. If the instructions are right and the BOM is wrong, the units are fine and the BOM needs the correction.')}</p>
        </div>
      </section>` : ''}

      ${h.score != null ? html`<section class="card hc-sec">
        <div class="card-head"><h2>${icon('ruler')} ${t('How the score is made')}</h2></div>
        <div class="card-body stack">${scoreTable(h)}</div>
      </section>` : ''}

      ${h.devices.length ? html`<section class="card hc-sec">
        <div class="card-head"><h2>${icon('cube')} ${t('Device by device')}</h2></div>
        <div class="tbl-wrap"><table class="tbl hc-dev-tbl">
          <thead><tr><th>${t('Device')}</th><th class="num">${t('Steps')}</th><th class="num">${t('BOM lines')}</th><th>${t('BOM / instructions')}</th><th class="num">${t('Critical')}</th><th class="num">${t('Warnings')}</th><th class="num">${t('Score')}</th></tr></thead>
          <tbody>${h.devices.map((d) => html`<tr>
            <td><a href="#/device/${encodeURIComponent(d.id)}"><b>${d.name}</b></a><div class="tiny muted code">${d.id}</div></td>
            <td class="num">${d.steps || html`<span class="warn-text">0</span>`}</td>
            <td class="num">${d.bomLines || html`<span class="warn-text">0</span>`}</td>
            <td>${num(`${d.bomRev || '–'} / ${d.instructionsRev || '–'}`)}${d.bomRev && d.instructionsRev && d.bomRev !== d.instructionsRev ? html` <span class="chip warn">${t('differ')}</span>` : ''}</td>
            <td class="num ${d.critical ? 'bad' : ''}">${d.critical}</td>
            <td class="num">${d.warning}</td>
            <td class="num">${d.score == null ? '–' : html`<span class="hc-chip band-${d.band}"><b>${d.score}</b></span>`}</td>
          </tr>`)}</tbody>
        </table></div>
      </section>` : ''}

      <section class="card hc-sec">
        <div class="card-head"><h2>${icon('checklist')} ${t('What was checked')}</h2><span class="chip">${t('{n} kinds of mistakes', { n: h.checks.length })}</span></div>
        <div class="card-body"><ul class="hc-checks">${h.checks.map((x) => html`<li class="${x.worst || 'ok'}">${icon(x.worst === 'critical' ? 'stop' : x.worst === 'warning' ? 'alert' : x.worst ? 'info' : 'check')}<span>${x.label}</span><b>${x.found ? num(x.found) : ''}</b></li>`)}</ul></div>
      </section>

      <section class="card hc-sec">
        <div class="card-head"><h2>${icon('data')} ${t('What the check had to work with')}</h2></div>
        <div class="card-body"><div class="facts">
          <div class="fact"><div class="k">${t('Parts')}</div><div class="v">${num(nf(c.parts))}</div><div class="n">${t('{n} codes in all', { n: nf(c.codes) })}</div></div>
          <div class="fact"><div class="k">${t('Devices with a BOM and steps')}</div><div class="v">${num(`${c.devicesFull}/${c.devices}`)}</div><div class="n">${t('{lines} BOM lines, {steps} steps', { lines: nf(c.bomLines), steps: nf(c.steps) })}</div></div>
          <div class="fact"><div class="k">${t('Fasteners with a size')}</div><div class="v">${num(`${c.fastenersSized}/${c.fasteners}`)}</div><div class="n">${t('needed to find look-alikes')}</div></div>
          <div class="fact"><div class="k">${t('Screws fitted with a torque value')}</div><div class="v">${num(`${c.withTorque}/${c.tightened}`)}</div><div class="n">${t('in the steps')}</div></div>
          <div class="fact"><div class="k">${t('Parts with an explanation')}</div><div class="v">${num(`${c.explained}/${c.partsInUse}`)}</div><div class="n">${t('what it does and why')}</div></div>
          <div class="fact"><div class="k">${t('Engineering changes on record')}</div><div class="v">${num(nf(c.changes))}</div><div class="n">${c.drafts ? t('{n, plural, one {# draft step waits for review} other {# draft steps wait for review}}', { n: c.drafts }) : t('no draft steps waiting')}</div></div>
        </div></div>
      </section>

      <section class="stack hc-sec">
        <h2 class="sec-h">${icon('target')}${t('What to do next')}</h2>
        <ol class="hc-next">${next.map((x) => html`<li>${rich(x)}</li>`)}</ol>
      </section>

      <p class="tiny muted hc-foot">${t('Made by RightPart on this device on {date}.', { date: fmtDay(today.getTime()) })} ${t("The check compares the company's own documents with each other. It cannot know which document is right: an engineer decides.")}${demo ? html` ${t('Demo data: made-up products, parts and numbers.')}` : ''}</p>
    </div>`,
    mount(root) {
      root.querySelector('#hcPrint')?.addEventListener('click', () => window.print());
      root.querySelector('#hcShare')?.addEventListener('click', async () => {
        const text = summaryText(app, h, state, today);
        try {
          if (navigator.share) { await navigator.share({ title: t('Health check'), text }); return; }
        } catch (e) { if (e?.name === 'AbortError') return; }
        try { await navigator.clipboard.writeText(text); toast(t('Summary copied. Paste it into an e-mail or a message.'), 'ok', 3500); }
        catch { toast(t('Copy is not available here'), 'bad'); }
      });
      const form = root.querySelector('#hcForm');
      if (!form) return undefined;
      let timer = 0;
      const out = root.querySelector('#hcCostOut');
      form.addEventListener('submit', (e) => e.preventDefault());
      form.addEventListener('input', () => {
        state.units = Object.fromEntries([...form.querySelectorAll('[data-units]')].map((i) => [i.dataset.units, i.value.trim()]));
        state.cost = form.querySelector('#hcCost').value.trim();
        state.currency = form.querySelector('#hcCur').value.trim();
        state.example = false;
        root.querySelector('#hcExample')?.remove();
        out.innerHTML = String(costOut(h, state, today));
        clearTimeout(timer);
        timer = setTimeout(() => put('kv', { key: 'health', value: state }), 400);
      });
      return () => { if (timer) { clearTimeout(timer); put('kv', { key: 'health', value: state }); } };
    },
  };
}
