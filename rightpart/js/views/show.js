// The 3D guide: the whole product in 3D, then one step at a time. Numbered spots show where to
// start and in which order the parts go in; the parts fly into place. Tap a part (on the model or
// in the list) and the camera flies to it. Words stay hidden until the worker asks for them.
import { html, th, raw, rich, icon, toast } from '../ui.js';
import { t, getLanguage } from '../core/i18n.js';
import { stepText, partText } from '../core/content.js';
import { stepParts, torqueText, CODE_TYPES } from '../core/model.js';
import { sizeLabel, materialLabel, isFastener } from '../core/dims.js';
import { findLookalikes, shortDifference } from '../core/lookalike.js';
import { CHECKS } from '../core/audit.js';
import { drawPart } from '../draw.js';
import { partHref, stepHref, sevIcon } from '../components.js';
import { settings, setSetting } from '../store.js';
import { getMemory, getSignals } from '../memory.js';
import { mixupsAt, countOf } from '../core/immune.js';
import { markSVG, markName } from '../core/signals.js';

export default async function show({ app, params, navigate }) {
  const dev = app.index.devices.get(params.device);
  if (!dev) return { title: t('Not found'), html: html`<div class="page narrow"><div class="empty">${th('No device {id}.', { id: params.device })}</div></div>` };
  const steps = dev.instructions?.steps || [];
  const memory = await getMemory(app);
  const signals = await getSignals(app);
  let idx = params.step ? steps.findIndex((s) => s.id === params.step) : -1;
  const rtl = () => document.documentElement.dir === 'rtl';
  const qty = (q) => (q === 'A/R' ? t('qty::A/R') : `×${q}`);
  // 3D pictures of the parts, rendered from the model once it is loaded; drawings until then (and for screws).
  const pics = new Map();
  const picOf = (p) => (pics.has(p.id) ? html`<img src="${pics.get(p.id)}" alt="" draggable="false">` : raw(drawPart(p, { view: 'auto' })));
  const uniqueParts = new Set(steps.flatMap((s) => stepParts(app.index, s).filter((sp) => sp.part).map((sp) => sp.part.id)));
  // What the integrity check found about a part at this step, in its own colours.
  const findingsFor = (stepId, partId) => (app.audit.byStep.get(`${dev.id}/${stepId}`) || []).filter((f) => f.severity !== 'info' && f.parts.includes(partId));
  const worstOf = (list) => (list.some((f) => f.severity === 'critical') ? 'critical' : list.length ? 'warning' : null);
  const partFlags = () => {
    const m = new Map();
    if (idx < 0) return m;
    for (const sp of stepParts(app.index, steps[idx])) {
      if (!sp.part) continue;
      const w = worstOf(findingsFor(steps[idx].id, sp.part.id));
      if (w) m.set(sp.part.id, w);
    }
    return m;
  };

  // Set in mount(): the first-time hint, whether the part is being shown on its own, whether the
  // product is exploded, and whether there is a 3D model on screen at all (null until that is known).
  let hintOn = false, inspecting = false, exploded = false, has3d = null;
  /** Can this part be shown on its own? In 3D if it is in the model; else from its own record, for a fastener. */
  let canAlone = (p) => isFastener(p);
  /** The part that was picked by mistake, named by its code and by what differs from the right one. */
  const mistaken = (learned) => {
    const taken = app.index.parts.get(learned.taken), want = app.index.parts.get(learned.expected);
    const diff = taken && want ? shortDifference(want, taken) : '';
    return html`<b dir="ltr">${learned.taken}</b>${diff ? html` (<span dir="auto">${diff}</span>)` : ''}`;
  };

  const dots = () => html`<button type="button" class="dot ov" data-go="-1" aria-label="${t('The whole product')}" ${idx < 0 ? html`aria-current="step"` : ''}>${icon('cube')}</button>${steps.map((s, i) => html`<button type="button" class="dot" data-go="${i}" aria-label="${t('Step {n}: {title}', { n: i + 1, title: stepText(s, app.lib).title })}" ${i === idx ? html`aria-current="step"` : ''}>${i + 1}</button>`)}`;

  const partChip = (sp, step) => {
    const p = sp.part;
    const mark = signals.marks.get(p.id);
    const learned = mixupsAt(memory, dev.id, step.id, p.id).length;
    const sev = worstOf(findingsFor(step.id, p.id));
    const size = sizeLabel(p);
    return html`<button type="button" class="sp-part ${learned ? 'learned' : ''} ${sev || ''}" data-part="${p.id}" aria-label="${t('{qty} × {name}', { qty: sp.qty, name: partText(p, app.lib).name })}, ${p.id}${size ? `, ${size}` : ''}">
      <span class="pic">${picOf(p)}${mark ? raw(`<span class="mk">${markSVG(mark, { size: 18 })}</span>`) : ''}${sev ? html`<span class="fl ${sev}">${sevIcon(sev)}</span>` : ''}</span>
      <span class="sp-line"><span class="q" dir="ltr">${qty(sp.qty)}</span><span class="pcode" dir="ltr">${p.id}</span></span>
      ${size ? html`<span class="psize" dir="ltr">${size}</span>` : ''}
      ${torqueText(sp.torque) ? html`<span class="tq" dir="ltr">${torqueText(sp.torque)}</span>` : ''}
    </button>`;
  };

  const overviewPanel = () => html`<div class="sp-ov">
      <h1>${dev.name}</h1>
      <div class="sp-meta"><span>${icon('guide')}${t('{n, plural, one {# step} other {# steps}}', { n: steps.length })}</span><span>${icon('parts')}${t('{n, plural, one {# part} other {# parts}}', { n: uniqueParts.size })}</span></div>
      <div class="sp-actions">
        ${has3d === false ? '' : html`<button type="button" class="btn" id="sExplode" aria-pressed="${exploded ? 'true' : 'false'}">${icon('explode')}${t('Exploded')}</button>`}
        <button type="button" class="btn primary big" id="sStart">${icon('play')}${t('Start')}</button>
      </div>
    </div>`;

  const stepPanel = () => {
    const step = steps[idx];
    const txt = stepText(step, app.lib);
    const sps = stepParts(app.index, step).filter((sp) => sp.part);
    const danger = txt.warnings.filter((w) => w.level === 'warning');
    const learned = mixupsAt(memory, dev.id, step.id).filter((e) => app.index.parts.has(e.taken))[0];
    const last = idx === steps.length - 1;
    return html`<div class="sp-step">
      <div class="sp-head"><span class="sp-num">${idx + 1}</span><h2 dir="auto">${txt.title}</h2><button type="button" class="sbtn" id="sInfo" aria-label="${t('More about this step')}">${icon('info')}</button></div>
      ${danger.map((w) => html`<button type="button" class="sp-warn" data-info>${icon('stop')}<span dir="auto">${w.text}</span></button>`)}
      ${learned ? html`<button type="button" class="sp-learn" data-part="${learned.expected}">${icon('antibody')}<span>${th('{part} was picked here by mistake {n, plural, one {once} other {# times}}.', { part: mistaken(learned), n: countOf(learned) })}</span></button>` : ''}
      ${hintOn ? html`<button type="button" class="sp-hint" id="sHint">${icon('hand')}<span>${t('Tap a part to see it up close')}</span>${icon('x')}</button>` : ''}
      <div class="sp-parts">${sps.map((sp) => partChip(sp, step))}</div>
      <div class="sp-nav">
        <button type="button" class="btn round" id="sPrev" aria-label="${t('Back')}">${icon(rtl() ? 'chevronRight' : 'chevronLeft')}</button>
        ${has3d === false ? '' : html`<button type="button" class="btn round" id="sReplay" aria-label="${t('Play again')}">${icon('replay')}</button>`}
        <button type="button" class="btn primary grow" id="sNext">${last ? html`${icon('check')}${t('Done')}` : html`${t('Next')}${icon(rtl() ? 'chevronLeft' : 'chevronRight')}`}</button>
      </div>
    </div>`;
  };

  /** With no 3D model there is nothing to turn over: the steps themselves are the way in. */
  const stepsBoard = () => html`<ol class="s-steps">${steps.map((s, i) => html`<li><button type="button" data-go="${i}"><span class="sp-num">${i + 1}</span><span dir="auto">${stepText(s, app.lib).title}</span></button></li>`)}</ol>`;

  /** Every code the part goes by, each with its kind: what a bin, bag or drawing may actually read. */
  const allCodes = (p) => [{ type: 'internal', code: p.id, primary: true }, ...(p.aliases || [])];
  const facts = (p, sp) => {
    const tq = torqueText(sp?.torque || p.torque);
    const mark = signals.marks.get(p.id);
    return html`<div class="pc-facts">
      <b class="code" dir="ltr">${p.id}</b>
      ${sizeLabel(p) ? html`<span class="code" dir="ltr">${sizeLabel(p)}</span>` : ''}
      ${sp ? html`<span class="chip" dir="ltr">${qty(sp.qty)}</span>` : ''}
      ${tq ? html`<span class="chip" dir="ltr">${tq}</span>` : ''}
      ${p.spec?.material ? html`<span class="chip">${materialLabel(p.spec.material)}</span>` : ''}
      ${mark ? html`<span class="chip">${raw(markSVG(mark, { size: 16 }))}${markName(mark, t)}</span>` : ''}
    </div>`;
  };

  /**
   * The card over the model, kept short on purpose: the name, one row of facts, and the two ways in.
   * A finding is one line here; its words, and every code the part goes by, live in the sheet.
   */
  const partPanel = (p, sp) => {
    const pt = partText(p, app.lib);
    const fs = idx >= 0 ? findingsFor(steps[idx].id, p.id) : [];
    const worst = worstOf(fs);
    const tq = torqueText(sp?.torque || p.torque);
    return html`<div class="sp-partcard">
      <div class="sp-head"><button type="button" class="sbtn" id="sUnfocus" aria-label="${idx < 0 ? t('Back') : t('Back to the step')}">${icon(rtl() ? 'chevronRight' : 'chevronLeft')}</button><h2 dir="auto">${pt.name}</h2></div>
      ${worst ? html`<button type="button" class="sp-flag ${worst}" id="sFlag">${sevIcon(worst)}<span dir="auto">${fs.length > 1 ? t('{n} findings on this part', { n: fs.length }) : CHECKS[fs[0].check]?.label || fs[0].check}</span>${icon(rtl() ? 'chevronLeft' : 'chevronRight')}</button>` : ''}
      <div class="pc-row">
        <span class="pic">${picOf(p)}</span>
        <b class="code" dir="ltr">${p.id}</b>
        ${sizeLabel(p) ? html`<span class="code sz" dir="ltr">${sizeLabel(p)}</span>` : ''}
        ${sp ? html`<span class="chip" dir="ltr">${qty(sp.qty)}</span>` : ''}
        ${tq ? html`<span class="chip" dir="ltr">${tq}</span>` : ''}
      </div>
      <div class="pc-acts">
        ${canAlone(p) ? html`<button type="button" class="btn" id="sAlone" aria-pressed="${inspecting ? 'true' : 'false'}">${icon('ruler')}${inspecting ? t('Back to its place') : t('See it alone')}</button>` : ''}
        <button type="button" class="btn primary" id="sMore">${icon('info')}${t('More details')}</button>
      </div>
    </div>`;
  };

  /** The details, opened in place over the guide: never a page away from the bench. */
  const partSheet = (p, sp) => {
    const pt = partText(p, app.lib);
    const tq = torqueText(sp?.torque || p.torque);
    const twins = findLookalikes(app.index.partList, p, { limit: 3 }).filter((l) => !l.duplicate);
    const fs = idx >= 0 ? findingsFor(steps[idx].id, p.id) : [];
    const cell = (q, diff) => html`<div class="twin ${diff ? '' : 'me'}">
      <span class="pic">${picOf(q)}</span>
      <b class="code" dir="ltr">${q.id}</b>
      ${sizeLabel(q) ? html`<span class="code" dir="ltr">${sizeLabel(q)}</span>` : ''}
      <span class="diff" dir="auto">${diff || t('this one')}</span>
    </div>`;
    const codes = allCodes(p);
    return html`<div class="sh-head"><h3 dir="auto">${pt.name}</h3><button type="button" class="sbtn" data-close aria-label="${t('Close')}">${icon('x')}</button></div>
      <div class="sh-body">
        ${fs.map((f) => html`<div class="warnbox ${f.severity === 'critical' ? 'warning' : 'caution'}">${sevIcon(f.severity)}<div><p class="t"><b>${CHECKS[f.check]?.label || f.check}.</b> ${rich(f.title)}</p><p dir="auto">${rich(f.detail)}</p>${f.suggestion ? html`<p dir="auto"><b>${t('What to do:')} </b>${rich(f.suggestion)}</p>` : ''}</div></div>`)}
        <h4>${t('The bin may read')}</h4>
        <ul class="pc-codes">${codes.map((a) => html`<li><span class="code" dir="ltr">${a.code}</span><span class="k">${CODE_TYPES[a.type] || a.type}${a.source ? html` · <span dir="auto">${a.source}</span>` : ''}</span></li>`)}</ul>
        <div class="pc-main"><div class="pic big">${picOf(p)}</div>${facts(p, sp)}</div>
        ${pt.function ? html`<h4>${t('What it does')}</h4><p dir="auto">${pt.function}</p>` : ''}
        ${pt.why ? html`<h4>${t('Why this one')}</h4><p dir="auto">${pt.why}</p>` : ''}
        ${pt.ifWrong ? html`<h4>${t('If it is the wrong one')}</h4><p class="bad" dir="auto">${pt.ifWrong}</p>` : ''}
        ${p.tool || tq ? html`<h4>${t('Tool and torque')}</h4><div class="row">${p.tool ? html`<span class="chip" dir="auto">${icon('wrench')}${p.tool}</span>` : ''}${tq ? html`<span class="chip" dir="ltr">${icon('gauge')}${tq}</span>` : ''}</div>` : ''}
        ${twins.length ? html`<h4>${t('Easy to mix up with')}</h4>
          <div class="pc-twins">${cell(p, '')}${twins.map((l) => cell(l.part, shortDifference(p, l.part)))}</div>` : ''}
        <div class="row" style="margin-top:6px"><a class="btn sm" href="${partHref(p.id)}">${icon('parts')}${t('Part page')}</a></div>
      </div>`;
  };

  const infoSheet = () => {
    const step = steps[idx];
    const txt = stepText(step, app.lib);
    return html`<div class="sh-head"><h3 dir="auto">${t('Step {n}: {title}', { n: idx + 1, title: txt.title })}</h3><button type="button" class="sbtn" data-close aria-label="${t('Close')}">${icon('x')}</button></div>
      <div class="sh-body">
        ${txt.summary ? html`<p class="lead" dir="auto">${txt.summary}</p>` : ''}
        ${txt.warnings.map((w) => html`<div class="warnbox ${w.level}">${icon(w.level === 'warning' ? 'stop' : w.level === 'caution' ? 'alert' : 'info')}<span dir="auto">${w.text}</span></div>`)}
        ${txt.instructions.length ? html`<h4>${t('How')}</h4><ol class="sh-how">${txt.instructions.map((x) => html`<li dir="auto">${x}</li>`)}</ol>` : ''}
        ${txt.checks.length ? html`<h4>${t('Check')}</h4><ul class="sh-checks">${txt.checks.map((x) => html`<li dir="auto">${icon('checkCircle')}<span>${x}</span></li>`)}</ul>` : ''}
        ${(step.tools || []).length ? html`<h4>${t('Tools')}</h4><div class="row">${step.tools.map((x) => html`<span class="chip" dir="auto">${icon('wrench')}${x}</span>`)}</div>` : ''}
        ${txt.why ? html`<h4>${t('Why')}</h4><p dir="auto">${txt.why}</p>` : ''}
        <div class="row" style="margin-top:6px"><a class="btn sm" href="${stepHref(dev.id, step.id, 'learn')}">${icon('guide')}${t('Text view')}</a><a class="btn sm" href="${stepHref(dev.id, step.id, 'build')}">${icon('scan')}${t('mode::Build')}</a></div>
      </div>`;
  };

  return {
    title: t('3D guide: {device}', { device: dev.name }),
    html: html`<div class="show" id="show">
      <div class="show-3d" id="s3d"></div>
      <div class="s-flat" id="sFlat" hidden></div>
      <div class="show-top">
        <a class="sbtn" href="#/device/${encodeURIComponent(dev.id)}" aria-label="${t('Close')}">${icon('x')}</a>
        <div class="s-dev"><b>${dev.name}</b><span id="sCount" aria-live="polite"></span></div>
        <button type="button" class="sbtn" id="sAsk" aria-label="${t('Ask a question')}">${icon('chat')}</button>
        <a class="sbtn" id="sBuild" href="${stepHref(dev.id, steps[Math.max(0, idx)]?.id || '', 'build')}" aria-label="${t('Build mode: scan each bin')}">${icon('scan')}</a>
      </div>
      <nav class="s-dots" id="sDots" aria-label="${t('Steps')}">${dots()}</nav>
      <div class="s-tools" id="sTools" hidden role="group" aria-label="${t('View')}">
        <button type="button" class="sbtn" data-zoom="in" aria-label="${t('Zoom in')}" title="${t('Zoom in')}">${icon('plus')}</button>
        <button type="button" class="sbtn" data-zoom="out" aria-label="${t('Zoom out')}" title="${t('Zoom out')}">${icon('minus')}</button>
        <button type="button" class="sbtn" data-zoom="reset" aria-label="${t('Reset view')}" title="${t('Reset view')}">${icon('reset')}</button>
        <button type="button" class="sbtn" id="sCodes" aria-pressed="false" aria-label="${t('Show codes')}" title="${t('Show codes')}">${icon('tag')}</button>
      </div>
      <div class="s-panel" id="sPanel"></div>
      <div class="s-sheet" id="sSheet" hidden role="dialog" aria-label="${t('More about this step')}"></div>
    </div>`,
    mount(root) {
      document.body.classList.add('immersive');
      const panel = root.querySelector('#sPanel'), sheet = root.querySelector('#sSheet'), dotsEl = root.querySelector('#sDots');
      let viewer = null, focusedPart = null, ro = null;
      hintOn = !settings().tapHintSeen;
      inspecting = false;
      exploded = false;
      has3d = null;
      canAlone = (p) => (viewer ? viewer.has(p.id) : false) || isFastener(p);
      let codeTags = false;
      const dismissHint = () => { if (!hintOn) return; hintOn = false; setSetting('tapHintSeen', true); };

      const s3d = root.querySelector('#s3d');
      // How much of the bottom of the 3D area the card covers. Taken from where the card is laid out,
      // not from where it is drawn: it slides up 24px as it first appears, and a measurement made in
      // mid-slide would leave the labels and the model that much under it for good.
      const cardCover = () => s3d.offsetTop + s3d.offsetHeight - panel.offsetTop;
      const insets = () => {
        const box = s3d.getBoundingClientRect();
        const rail = root.querySelector('#sTools');
        const railBox = rail && !rail.hidden ? rail.getBoundingClientRect() : null;
        return {
          top: Math.max(0, dotsEl.getBoundingClientRect().bottom - box.top + 6),
          bottom: Math.max(0, cardCover() + 6),
          end: railBox ? Math.max(0, Math.round(railBox.width) + 24) : 0,
          // How far down the tool buttons reach: below them their strip is free again.
          endBottom: railBox ? Math.max(0, Math.round(railBox.bottom - box.top) + 8) : 0,
        };
      };
      // A fastener with no 3D to show (no model for this product, or no 3D in this browser) is shown
      // from its own record instead: the same drawing the labels use, with its dimension lines.
      const flatEl = root.querySelector('#sFlat');
      const placeFlat = () => {
        if (flatEl.hidden) return;
        const box = s3d.getBoundingClientRect();
        flatEl.style.top = `${Math.round(Math.max(0, dotsEl.getBoundingClientRect().bottom - box.top + 8))}px`;
        flatEl.style.bottom = `${Math.round(Math.max(0, cardCover() + 8))}px`;
      };
      const showFlat = (p) => {
        flatEl.innerHTML = String(html`${raw(drawPart(p, { view: 'both', dims: true }))}<p><b class="code" dir="ltr">${p.id}</b>${sizeLabel(p) ? html` <span class="code" dir="ltr">${sizeLabel(p)}</span>` : ''}</p>`);
        flatEl.hidden = false;
        placeFlat();
      };
      const hideFlat = () => { if (flatEl.hidden) return; flatEl.hidden = true; flatEl.innerHTML = ''; };
      const fitPanels = (refit) => {
        placeFlat();
        const i = insets();
        // With no 3D the area scrolls instead: leave room so its first and last rows clear the step numbers and the card.
        if (!viewer) { if (has3d === false) { s3d.style.paddingTop = `${Math.round(i.top + 6)}px`; s3d.style.paddingBottom = `${Math.round(i.bottom + 10)}px`; } return; }
        viewer.setInsets(i.top, i.bottom, { refit, end: i.end, endBottom: i.endBottom });
      };
      const closeSheet = () => { sheet.hidden = true; sheet.innerHTML = ''; };
      const openSheet = (body, label) => { sheet.innerHTML = String(body); sheet.setAttribute('aria-label', label); sheet.hidden = false; sheet.scrollTop = 0; sheet.querySelector('[data-close]')?.focus(); };
      /** No 3D on screen: the step's kit of parts instead, or the list of steps for the whole product. */
      const paintBoard = () => { if (!viewer) s3d.innerHTML = !boardFn ? '' : String(idx < 0 ? stepsBoard() : boardFn(app, steps[idx])); };
      const paint = () => {
        focusedPart = null;
        inspecting = false;
        hideFlat();
        panel.innerHTML = String(idx < 0 ? overviewPanel() : stepPanel());
        panel.dataset.view = idx < 0 ? 'overview' : 'step';
        viewer?.setFlags(partFlags());
        dotsEl.innerHTML = String(dots());
        dotsEl.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
        root.querySelector('#sCount').textContent = idx < 0 ? '' : t('{n} of {total}', { n: idx + 1, total: steps.length });
        root.querySelector('#sBuild').href = stepHref(dev.id, steps[Math.max(0, idx)]?.id || '', 'build');
        // Codes belong to a step: over the whole product there would be twenty or more at once.
        root.querySelector('#sCodes').hidden = idx < 0;
        paintBoard();
      };
      const go = (i) => {
        idx = Math.max(-1, Math.min(steps.length - 1, i));
        closeSheet();
        history.replaceState(null, '', `#/show/${encodeURIComponent(dev.id)}${idx >= 0 ? `/${encodeURIComponent(steps[idx].id)}` : ''}`);
        app.context = { deviceId: dev.id, stepId: idx >= 0 ? steps[idx].id : null, partId: null };
        paint();
        fitPanels(false);
        viewer?.setStep(idx < 0 ? null : steps[idx].id);
        if (idx < 0) viewer?.setExploded(exploded);
      };
      /** hint: the place that was tapped on the model, so the camera goes to that one and not to another of the same part. */
      const focusPart = (id, hint = null) => {
        const p = app.index.parts.get(id);
        if (!p) return;
        const sp = idx >= 0 ? stepParts(app.index, steps[idx]).find((x) => x.part?.id === id) : null;
        focusedPart = id;
        inspecting = false;
        hideFlat();
        dismissHint();
        app.context = { ...app.context, partId: id };
        closeSheet();
        panel.innerHTML = String(partPanel(p, sp));
        panel.dataset.view = 'part';
        fitPanels(true);
        if (viewer && !viewer.focus(id, hint)) toast(t('This part is not in the 3D model.'), '', 2500);
      };
      const repaintPart = () => {
        const p = app.index.parts.get(focusedPart);
        if (!p) return;
        const sp = idx >= 0 ? stepParts(app.index, steps[idx]).find((x) => x.part?.id === focusedPart) : null;
        panel.innerHTML = String(partPanel(p, sp));
        panel.dataset.view = 'part';
        fitPanels(true);
      };
      /** The part on its own with its dimensions, or back to it in its place. */
      const toggleAlone = () => {
        const p = app.index.parts.get(focusedPart);
        if (!p) return;
        if (inspecting) { viewer?.endInspect(); hideFlat(); inspecting = false; }
        else if (viewer?.has(p.id) && viewer.inspect(p.id)) inspecting = true;
        else if (isFastener(p)) { showFlat(p); inspecting = true; }
        else return;
        repaintPart();
      };
      const unfocus = () => { if (!focusedPart) return; inspecting = false; app.context = { ...app.context, partId: null }; paint(); fitPanels(false); viewer?.clearFocus(); };

      panel.addEventListener('click', (e) => {
        const b = e.target.closest('button, a');
        if (!b) return;
        if (b.id === 'sStart') go(0);
        else if (b.id === 'sNext') { if (idx >= steps.length - 1) { toast(t('All steps done.'), 'ok'); go(-1); } else go(idx + 1); }
        else if (b.id === 'sPrev') go(idx - 1);
        else if (b.id === 'sReplay') viewer?.play();
        else if (b.id === 'sInfo' || b.hasAttribute('data-info')) openSheet(infoSheet(), t('More about this step'));
        else if (b.id === 'sHint') { dismissHint(); paint(); fitPanels(true); }
        else if (b.id === 'sAlone') toggleAlone();
        else if (b.id === 'sMore' || b.id === 'sFlag') {
          const p = app.index.parts.get(focusedPart);
          if (p) openSheet(partSheet(p, idx >= 0 ? stepParts(app.index, steps[idx]).find((x) => x.part?.id === focusedPart) : null), t('More details'));
        }
        else if (b.id === 'sExplode') { exploded = !exploded; b.setAttribute('aria-pressed', String(exploded)); viewer?.setExploded(exploded); }
        else if (b.id === 'sUnfocus') unfocus();
        else if (b.dataset.part) { dismissHint(); focusPart(b.dataset.part); }
      });
      dotsEl.addEventListener('click', (e) => { const b = e.target.closest('[data-go]'); if (b) go(+b.dataset.go); });
      s3d.addEventListener('click', (e) => { const b = e.target.closest('.s-steps [data-go]'); if (b) go(+b.dataset.go); });
      const tools = root.querySelector('#sTools');
      tools.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b || !viewer) return;
        if (b.dataset.zoom === 'in') viewer.zoomBy(0.72);
        else if (b.dataset.zoom === 'out') viewer.zoomBy(1 / 0.72);
        else if (b.dataset.zoom === 'reset') { if (focusedPart) unfocus(); else viewer.resetView(); }
        else if (b.id === 'sCodes') { codeTags = !codeTags; b.setAttribute('aria-pressed', String(codeTags)); viewer.setCodeTags(codeTags); }
      });
      root.querySelector('#sAsk').addEventListener('click', async () => { const { openAskPanel } = await import('../askpanel.js'); openAskPanel({ app, navigate }); });
      sheet.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeSheet(); });

      // Swipe on the panel: next and back (mirrored in right-to-left languages).
      let sx = null;
      panel.addEventListener('pointerdown', (e) => { sx = e.clientX; });
      panel.addEventListener('pointerup', (e) => {
        if (sx == null || focusedPart || idx < 0) { sx = null; return; }
        const dx = e.clientX - sx; sx = null;
        if (Math.abs(dx) < 70) return;
        const forward = rtl() ? dx > 0 : dx < 0;
        go(idx + (forward ? 1 : -1));
      });
      const onKey = (e) => {
        if (e.target.closest('input, textarea, select')) return;
        if (e.key === 'Escape') { if (!sheet.hidden) closeSheet(); else if (inspecting) toggleAlone(); else unfocus(); return; }
        const next = rtl() ? 'ArrowLeft' : 'ArrowRight', back = rtl() ? 'ArrowRight' : 'ArrowLeft';
        if (e.key === next && idx < steps.length - 1) go(idx + 1);
        if (e.key === back && idx > -1) go(idx - 1);
      };
      document.addEventListener('keydown', onKey);

      let boardFn = null;
      paint();
      // The card grows and shrinks (warnings, the part card): keep what is behind it in the space it leaves.
      ro = new ResizeObserver(() => fitPanels(true));
      ro.observe(panel);
      import('../viewer3d.js').then(({ createViewer }) => {
        const el = root.querySelector('#s3d');
        if (!el?.isConnected) return;
        viewer = dev.scene ? createViewer(el, { app, device: dev, mode: idx < 0 ? 'overview' : 'step', hotspots: true, autoRotate: true, insets: insets(), onPick: (p, entry, node) => { if (!inspecting) focusPart(p.id, { entry, node }); } }) : null;
        has3d = !!viewer;
        if (viewer) {
          try { for (const [id, url] of viewer.thumbnails()) pics.set(id, url); } catch { /* drawings stay */ }
          // A part picked before the model was ready: the card is already open, so the model catches up with it.
          const early = focusedPart, earlyAlone = inspecting;
          if (!early) paint();
          if (idx >= 0) viewer.setStep(steps[idx].id, { instantCamera: true });
          viewer.setFlags(partFlags());
          tools.hidden = false;
          if (early && !earlyAlone) { repaintPart(); viewer.focus(early); }
          fitPanels(true); // now that the tool rail is on screen, it gets its own margin
          return;
        }
        // No 3D model (or no WebGL): show each step's kit of parts instead.
        import('./guide.js').then((m) => {
          boardFn = m.stepBoard;
          el.classList.add('board-mode');
          // A part card opened in the meantime stays open; only what is behind it is filled in.
          if (focusedPart) { paintBoard(); if (!inspecting) repaintPart(); } else paint();
          fitPanels(false);
        });
      });

      return () => {
        document.body.classList.remove('immersive');
        document.removeEventListener('keydown', onKey);
        ro?.disconnect();
        try { viewer?.dispose(); } catch { /* ignore */ }
      };
    },
  };
}

void getLanguage;
