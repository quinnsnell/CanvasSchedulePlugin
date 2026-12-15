/**
 * renderScheduleHtml — generates a static HTML table for publishing
 * the schedule to a Canvas Page.
 *
 * Uses CSS custom properties with light-theme fallbacks in every var() call.
 * A <style> block defines dark-mode overrides via prefers-color-scheme.
 * If Canvas strips the <style> tag, the light theme still renders correctly
 * because every var(--x, fallback) falls back to the hardcoded light value.
 *
 * A semester calendar sits beside the table (plain tables + inline
 * styles, since Canvas sanitizes Page HTML). Due days are colored by
 * assignment / quiz / test, banded when several kinds share a day.
 *
 * Layout needs no <style> (Canvas strips it). The calendar comes first in
 * the HTML inside a wrapping, row-reversed flex row:
 *   - wide: calendar on the right of the schedule;
 *   - narrow (phones): calendar wraps onto its own line above the
 *     schedule, full width, with months two across to keep it short;
 *   - flex stripped: plain block flow, calendar above the schedule.
 * Flex-grow 100 vs 1 keeps the calendar at ~220px beside the table but
 * lets it fill the line when it wraps.
 *
 * The calendar is expanded on desktop and collapsed on phones. Canvas
 * strips both <style> and the `open` attribute of <details>, so a
 * <details> always arrives closed and no media query survives. Instead
 * the calendar is rendered twice and each copy is clipped away by an
 * inline max-height computed from the viewport width (see CAL_BREAKPOINT):
 *   - desktop copy: plain block, always expanded (aria-hidden, so screen
 *     readers meet the calendar once, through the phone copy);
 *   - phone copy: a <details>, collapsed until the student taps it.
 * calc((100vw - X) * big) is hugely positive on one side of X and clamps
 * to 0 on the other, so exactly one copy shows at any whole-pixel width.
 */

import { LIGHT, DARK } from './theme.js';
import { computeAllDays, generateClassDays, weekKey, weekNumber, moduleTitle } from './utils.js';
import {
  DUE_KINDS, DUE_KIND_LABEL, isoDate, monthsBetween, monthCells, dueKindsByDate, bandGradient,
} from './utils/semester-calendar.js';

/** Viewport widths below this get the collapsed (phone) calendar. */
export const CAL_BREAKPOINT = 768;
// max-height that is huge on one side of the breakpoint and 0 on the other.
const SHOW_WIDE = `max-height: calc((100vw - ${CAL_BREAKPOINT - 1}px) * 100000); overflow: hidden;`;
const SHOW_NARROW = `max-height: calc((${CAL_BREAKPOINT}px - 100vw) * 100000); overflow: hidden;`;

export default function renderScheduleHtml(s, courseTitle) {
  const L = LIGHT;
  const D = DARK;

  // var(--name, lightFallback) — works even if <style> is stripped
  const v = (name, light) => `var(--s-${name}, ${light})`;

  const darkStyleBlock = `
    <style>
      @media (prefers-color-scheme: dark) {
        .schedule-wrap {
          --s-paper: ${D.paper}; --s-subtle: ${D.subtle};
          --s-ink: ${D.ink}; --s-ink-mid: ${D.inkMid}; --s-muted: ${D.muted};
          --s-border: ${D.border}; --s-border-strong: ${D.borderStrong};
          --s-ink-blue: ${D.inkBlue}; --s-ink-blue-soft: ${D.inkBlueSoft};
          --s-sky-blue: ${D.skyBlue}; --s-sky-blue-soft: ${D.skyBlueSoft};
          --s-sienna: ${D.sienna}; --s-ox: ${D.ox};
          --s-amber-soft: ${D.amberSoft};
          --s-week-shade: ${D.weekShade}; --s-holiday-bg: ${D.holidayBg};
        }
        .schedule-wrap a { color: ${D.inkBlue}; }
      }
    </style>`;

  const days = computeAllDays(s.setup, s.extraDays);
  const teaching = new Set(generateClassDays(s.setup.startDate, s.setup.endDate, s.setup.classDays));
  let prevWk = null;
  let rows = '';

  days.forEach((d) => {
    const dt = new Date(d + 'T00:00:00');
    const dayName = dt.toLocaleDateString('en-US', { weekday: 'long' });
    const dateNum = dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const wk = weekKey(d);
    const isNewWeek = wk !== prevWk;
    prevWk = wk;
    const isExtra = !teaching.has(d);
    const items = (s.schedule[d] || [])
      .map((id) => s.items[id])
      .filter(Boolean)
      .filter((item) => item.type !== 'assign' || item.published !== false);
    const shadedWeek = weekNumber(d) % 2 === 1;
    const holidayLabel = s.holidays?.[d];

    let bgColor;
    if (holidayLabel) bgColor = v('holiday-bg', L.holidayBg);
    else if (shadedWeek) bgColor = v('week-shade', L.weekShade);
    else bgColor = v('paper', L.paper);

    // Module header row (compact: small caps mono, accent line, slim padding)
    const title = moduleTitle(s.modules?.[d]);
    if (title) {
      rows += `<tr><th scope="colgroup" colspan="2" style="padding: 4px 12px 4px 10px; text-align: left; font-family: 'JetBrains Mono', monospace; font-size: 12px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: ${v('ink-blue', L.inkBlue)}; background: ${v('ink-blue-soft', L.inkBlueSoft)}; border-top: 1px solid ${v('ink-blue', L.inkBlue)}; border-bottom: 1px solid ${v('ink-blue', L.inkBlue)}; border-left: 3px solid ${v('ink-blue', L.inkBlue)};">${title}</th></tr>`;
    }

    const weekBorderStyle = isNewWeek ? `border-top: 2px solid ${v('border-strong', L.borderStrong)};` : '';

    let content = '';
    items.forEach((item) => {
      if (item.type === 'assign') {
        // Match the app's cards: quizzes get a "Quiz" pill and sky-blue accent.
        const accent = item.isQuiz ? v('sky-blue', L.skyBlue) : v('ink-blue', L.inkBlue);
        const accentSoft = item.isQuiz ? v('sky-blue-soft', L.skyBlueSoft) : v('ink-blue-soft', L.inkBlueSoft);
        const titleHtml = item.htmlUrl
          ? `<a href="${item.htmlUrl}" style="color: ${v('ink-blue', L.inkBlue)}; text-decoration: underline; text-underline-offset: 2px;">${item.title || 'Untitled'}</a>`
          : (item.title || 'Untitled');
        content += `<div style="margin: 0 0 8px 0; background: ${v('paper', L.paper)}; border: 1px solid #000; border-left: 3px solid ${accent}; border-radius: 3px; padding: 10px 12px;">
          <div style="margin-bottom: 4px;">
            <span style="font-family: ui-monospace, monospace; font-size: 12px; letter-spacing: 0.14em; text-transform: uppercase; color: ${item.isQuiz ? v('ink-blue', L.inkBlue) : accent}; background: ${accentSoft}; padding: 2px 6px; border-radius: 2px;">${item.isQuiz ? 'Quiz' : 'Assignment'}</span>
            ${item.points ? `<span style="font-family: ui-monospace, monospace; font-size: 12px; color: ${v('ink-mid', L.inkMid)}; margin-left: 6px;">${item.points} pts</span>` : ''}
          </div>
          <div style="font-family: Georgia, serif; font-size: 15px; font-weight: 500; color: ${v('ink', L.ink)}; line-height: 1.3;">${titleHtml}</div>
        </div>`;
      } else if (item.type === 'rich') {
        content += `<div style="margin: 0 0 8px 0; background: ${v('paper', L.paper)}; border: 1px solid #000; border-left: 3px solid ${v('sienna', L.sienna)}; border-radius: 3px; padding: 10px 12px;">
          <div style="font-size: 13px; color: ${v('ink', L.ink)}; line-height: 1.5;">${item.html || ''}</div>
        </div>`;
      }
    });

    if (holidayLabel) {
      content = `<div style="padding: 4px 0; font-family: ui-monospace, monospace; font-size: 12px; color: ${v('ox', L.ox)}; text-transform: uppercase; letter-spacing: 0.1em;">${holidayLabel}</div>`;
    } else if (!content) {
      // Screen-reader-only "No items scheduled" text. Clipped to 1px so
      // it's invisible; font-size stays at 12px so Pope Tech doesn't
      // flag it as "very small text".
      content = `<span style="position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; font-size: 12px;">No items scheduled</span>`;
    }

    const rowShadow = shadedWeek ? 'inset 0 1px 0 rgba(255,255,255,0.7)' : 'inset 0 1px 0 rgba(0,0,0,0.04)';
    const rowOpacity = holidayLabel ? 'opacity: 0.7;' : '';
    rows += `<tr style="background: ${bgColor}; border-bottom: 1px solid ${v('border', L.border)}; ${weekBorderStyle} box-shadow: ${rowShadow}; ${rowOpacity}">
      <td style="padding: 14px 16px; border-right: 1px solid ${v('border', L.border)}; vertical-align: top; width: 170px;">
        <div style="font-family: Georgia, serif; font-weight: 500; color: ${v('ink', L.ink)}; font-size: 20px; line-height: 1.1; letter-spacing: -0.01em;">${dateNum}</div>
        <div style="font-family: ui-monospace, monospace; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: ${v('ink-mid', L.inkMid)}; margin-top: 2px;">${dayName}</div>
      </td>
      <td style="padding: 14px 16px; vertical-align: top;">${content}</td>
    </tr>`;
  });

  const calendarHtml = renderCalendarHtml(s, teaching, v, L);

  return `${darkStyleBlock}
  <div class="schedule-wrap" style="max-width: 1152px; margin: 0 auto;">
    <div style="margin: 0 0 12px 0; padding: 0 4px;">
      <h2 style="margin: 0; font-family: Georgia, serif; font-size: 20px; font-weight: 600; color: ${v('ink', L.ink)};">${courseTitle || 'Course Schedule'}</h2>
        ${s.publishedAt ? `<div style="margin-top:6px; font-family: ui-monospace, monospace; font-size: 12px; font-weight: 400; color: ${v('muted', L.muted)}; letter-spacing: 0.08em; text-transform: uppercase;">
          Published ${new Date(s.publishedAt).toLocaleString()}
        </div>` : ''}
        ${s.icalUrl ? `<div style="margin-top:6px; font-family: ui-monospace, monospace; font-size: 12px; font-weight: 400; color: ${v('ink-mid', L.inkMid)};">
          <a href="${s.icalUrl}" style="color: ${v('ink-blue', L.inkBlue)}; text-decoration: underline;">${s.icalUrl.includes('/calendar/') ? 'Subscribe to calendar (auto-updates)' : 'Download calendar (.ics)'}</a>
          ${s.icalUrl.includes('/calendar/')
            ? '— add this URL to Google, Apple, or Outlook Calendar to receive schedule updates automatically'
            : '— import into Google, Apple, or Outlook Calendar'}
        </div>` : ''}
    </div>
    <div style="display: flex; flex-direction: row-reverse; flex-wrap: wrap; align-items: flex-start; gap: 16px;">
    ${calendarHtml}
    <div style="flex: 100 1 480px; min-width: 0; overflow-x: auto;">
    <table style="width: 100%; border-collapse: collapse; border: 1px solid ${v('border', L.border)}; border-radius: 6px; overflow: hidden; font-family: -apple-system, system-ui, sans-serif; color: ${v('ink', L.ink)};">
      <caption style="position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; font-size: 12px;">${esc(courseTitle || 'Course Schedule')} schedule</caption>
      <thead><tr style="background: ${v('subtle', L.subtle)}; border-bottom: 1px solid ${v('border', L.border)};">
        <th scope="col" style="padding: 10px 16px; text-align: left; font-family: ui-monospace, monospace; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: ${v('ink-mid', L.inkMid)}; border-right: 1px solid ${v('border', L.border)};">Class meeting</th>
        <th scope="col" style="padding: 10px 16px; text-align: left; font-family: ui-monospace, monospace; font-size: 12px; letter-spacing: 0.16em; text-transform: uppercase; color: ${v('ink-mid', L.inkMid)};">Readings · Assignments</th>
      </tr></thead>
      <tbody>${rows}</tbody>
    </table>
    </div>
    </div>
  </div>`;
}

const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Month grids for the semester, as plain tables. Colors are the theme's
 * strong calendar hues (Canvas washes out subtle ones). Each due day has
 * a title tooltip and screen-reader text listing what is due, so the
 * colors are never the only cue.
 */
function renderCalendarHtml(s, teaching, v, L) {
  const months = monthsBetween(s.setup.startDate, s.setup.endDate);
  if (!months.length) return '';
  const color = { assign: L.calAssign, quiz: L.calQuiz, test: L.calTest };
  const due = dueKindsByDate(s, (item) => item.published !== false);
  const srOnly = 'position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0,0,0,0); white-space: nowrap; border: 0; font-size: 12px;';
  const mono = "font-family: ui-monospace, monospace;";

  const legend = DUE_KINDS.map((k) => `<span style="display: inline-block; margin: 0 10px 4px 0; ${mono} font-size: 12px; color: ${v('ink-mid', L.inkMid)};"><span style="display: inline-block; width: 12px; height: 12px; vertical-align: -2px; margin-right: 4px; border: 1px solid #000; background-color: ${color[k]};"></span>${DUE_KIND_LABEL[k]}</span>`).join('');

  const monthTables = months.map(([y, m]) => {
    const name = new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const cells = monthCells(y, m);
    while (cells.length % 7) cells.push(null);
    let body = '';
    for (let r = 0; r < cells.length; r += 7) {
      body += '<tr>' + cells.slice(r, r + 7).map((d) => {
        if (d == null) return '<td style="padding: 1px;"></td>';
        const date = isoDate(y, m, d);
        const inTerm = date >= s.setup.startDate && date <= s.setup.endDate;
        const dd = due[date];
        const holiday = s.holidays?.[date];
        const tip = [holiday ? `No class: ${holiday}` : null, ...(dd?.titles || [])].filter(Boolean).join('; ');
        let style = `padding: 0; height: 24px; text-align: center; ${mono} font-size: 12px; line-height: 24px; border: 2px solid ${v('paper', L.paper)};`;
        if (dd) {
          const colors = dd.kinds.map((k) => color[k]);
          style += ` background-color: ${colors[0]}; background-image: ${colors.length > 1 ? bandGradient(colors) : 'none'}; color: #fff; font-weight: 700; text-shadow: 0 0 3px #000;`;
        } else if (teaching.has(date)) {
          style += ` background-color: ${v('subtle', L.subtle)}; color: ${v('ink', L.ink)}; font-weight: 600;`;
        } else {
          style += ` color: ${inTerm ? v('muted', L.muted) : v('border', L.border)};`;
        }
        if (holiday) style += ' text-decoration: line-through;';
        const sr = dd ? `<span style="${srOnly}">, due: ${esc(dd.titles.join('; '))}</span>`
          : holiday ? `<span style="${srOnly}">, no class</span>` : '';
        return `<td style="${style}"${tip ? ` title="${esc(tip)}"` : ''}>${d}${sr}</td>`;
      }).join('') + '</tr>';
    }
    const head = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((h) => `<th scope="col" style="padding: 0; ${mono} font-size: 12px; font-weight: 400; color: ${v('muted', L.muted)}; text-align: center;">${h}</th>`).join('');
    return `<div style="flex: 1 1 150px; min-width: 0;"><table style="border-collapse: collapse; margin: 0 0 12px 0; width: 100%;">
      <caption style="text-align: left; padding: 0 0 4px 2px; font-family: Georgia, serif; font-size: 15px; font-weight: 600; color: ${v('ink', L.ink)};">${name}</caption>
      <thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }).join('');

  const card = `box-sizing: border-box; padding: 12px; border: 1px solid #000; border-radius: 6px; background: ${v('paper', L.paper)};`;
  const heading = `<h3 style="display: inline; margin: 0; font-family: Georgia, serif; font-size: 16px; font-weight: 600; color: ${v('ink', L.ink)};">Semester calendar</h3>`;
  const body = `<div style="margin: 8px 0;">${legend}</div>
      <div style="display: flex; flex-wrap: wrap; column-gap: 16px;">${monthTables}</div>`;

  return `<div class="schedule-cal" style="flex: 1 1 220px; max-width: 100%; box-sizing: border-box; margin: 0 0 16px 0;">
    <div class="schedule-cal-wide" aria-hidden="true" style="${SHOW_WIDE}">
      <div style="${card}">
      ${heading}
      ${body}
      </div>
    </div>
    <div class="schedule-cal-narrow" style="${SHOW_NARROW}">
      <details style="${card}">
      <summary style="cursor: pointer; color: ${v('ink', L.ink)};">${heading}</summary>
      ${body}
      </details>
    </div>
  </div>`;
}
