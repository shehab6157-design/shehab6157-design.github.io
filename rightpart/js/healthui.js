// The health score as it appears across the app: the dial, the one-line verdict, and the banner
// that leads to the full report.
import { html, icon } from './ui.js';
import { t } from './core/i18n.js';
import { BANDS } from './core/health.js';

/** The score as a dial. The arc always fills from left to right, like any gauge. */
export function gauge(score, band) {
  const R = 84, cx = 100, cy = 104;
  const tick = (m) => {
    const a = Math.PI * (1 - m / 100);
    const p = (r) => `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy - r * Math.sin(a)).toFixed(1)}`;
    return html`<path class="tick" d="M${p(R + 11)} L${p(R + 16)}"/>`;
  };
  const v = Math.max(0, Math.min(100, score));
  return html`<svg class="hc-gauge band-${band}" viewBox="0 0 200 126" role="img" aria-label="${t('Score {score} of 100: {band}', { score, band: BANDS[band].label })}" dir="ltr">
    <path class="track" d="M16 104 A84 84 0 0 1 184 104" pathLength="100"/>
    ${v > 0 ? html`<path class="value" d="M16 104 A84 84 0 0 1 184 104" pathLength="100" stroke-dasharray="${v} 100"/>` : ''}
    ${[50, 70, 90].map(tick)}
    <text class="n" x="100" y="96" text-anchor="middle">${score}</text>
    <text class="of" x="100" y="118" text-anchor="middle">${t('of 100')}</text>
  </svg>`;
}

/** The headline: what matters most in this result. */
export function verdict(h) {
  const n = h.systematic.length;
  if (n) return { cls: 'bad', head: t('{n, plural, one {# finding is built into every unit} other {# findings are built into every unit}}', { n }), text: t('If the BOM is right, every unit built from these instructions carries it. Nobody at the bench can see it: the step and the part look correct.') };
  if (h.critical) return { cls: 'bad', head: t('{n, plural, one {# critical finding: a wrong part can be fitted} other {# critical findings: a wrong part can be fitted}}', { n: h.critical }), text: t('Fix it before anyone builds from these documents.') };
  if (h.warning) return { cls: 'warn', head: t('Nothing critical was found'), text: t('{n, plural, one {# warning is worth a look before it turns into a mix-up.} other {# warnings are worth a look before they turn into mix-ups.}}', { n: h.warning }) };
  // Matching totals are not an all-clear while a part could still sit in the wrong place.
  if (h.checks?.find((c) => c.id === 'places-not-checked')?.found) return { cls: 'warn', head: t('Totals match, places not checked'), text: t('Nothing critical was found, but the check could not work out which step some BOM lines belong to, so it could not confirm that every part goes where the BOM puts it.') };
  return { cls: 'ok', head: t('Nothing to report'), text: t('The codes, BOMs and instructions agree.') };
}


/** A card on other pages that shows the score and opens the report. Empty when there is nothing to score. */
export function healthBanner(h) {
  if (!h?.ready || h.score == null) return '';
  const v = verdict(h);
  return html`<a class="card hc-banner band-${h.band}" href="#/health">
    <span class="hc-mini" aria-hidden="true">${gauge(h.score, h.band)}</span>
    <span class="hc-banner-text"><span class="t">${t('Health check')} <span class="hc-chip"><b>${h.score}</b><span>${BANDS[h.band].label}</span></span></span><span class="s">${v.head}</span></span>
    <span class="go">${t('Open the report')}${icon('chevronRight')}</span>
  </a>`;
}
