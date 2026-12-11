/**
 * SemesterCalendar — compact month grids for the whole semester, shown in
 * the sidebar. Each day is colored by what is due on it: one color for
 * assignments, one for quizzes, one for tests (see utils/item-kind.js).
 * A day with several kinds due is split into horizontal bands, one per
 * kind (at most three). Clicking a schedule day scrolls to its row.
 * Data helpers are shared with the published Canvas Page calendar.
 */

import React, { useMemo } from 'react';
import { CalendarDays } from 'lucide-react';
import { T, FONT_MONO, FONT_DISPLAY } from '../theme.js';
import {
  DUE_KINDS as KINDS, DUE_KIND_LABEL as KIND_LABEL,
  isoDate as iso, monthsBetween, monthCells, dueKindsByDate, bandGradient,
} from '../utils/semester-calendar.js';
import SidebarSection from './SidebarSection.jsx';

const kindColor = (k) => ({ assign: T.calAssign, quiz: T.calQuiz, test: T.calTest }[k]);
const todayIso = () => { const t = new Date(); return iso(t.getFullYear(), t.getMonth(), t.getDate()); };
const bandBackground = (kinds) => bandGradient(kinds.map(kindColor));

export default function SemesterCalendar({ state, allDaysSet, teachingSet }) {
  const { startDate, endDate } = state.setup || {};
  // date -> { kinds: [...], titles: [...] }
  const dueByDate = useMemo(
    () => dueKindsByDate(state),
    [state.schedule, state.items, state.canvas?.assignmentGroups],
  );

  if (!startDate || !endDate) return null;
  const months = monthsBetween(startDate, endDate);
  const today = todayIso();
  const holidays = state.holidays || {};

  const jumpTo = (date) => {
    document.getElementById(`day-${date}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <SidebarSection id="calendar" title="Semester Calendar" icon={<CalendarDays size={11} />}>
      <div style={{ display: 'flex', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
        {KINDS.map((k) => (
          <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4,
                                 fontFamily: FONT_MONO, fontSize: '10px', color: T.inkMid }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: kindColor(k) }} />
            {KIND_LABEL[k]}
          </span>
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {months.map(([y, m]) => (
          <Month key={`${y}-${m}`} year={y} month={m}
                 start={startDate} end={endDate} today={today}
                 dueByDate={dueByDate} holidays={holidays}
                 allDaysSet={allDaysSet} teachingSet={teachingSet} onJump={jumpTo} />
        ))}
      </div>
    </SidebarSection>
  );
}

function Month({ year, month, start, end, today, dueByDate, holidays, allDaysSet, teachingSet, onJump }) {
  const cells = monthCells(year, month);
  const name = new Date(year, month, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

  return (
    <div>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: '14px', fontWeight: 500, color: T.ink, marginBottom: 4 }}>
        {name}
      </div>
      <div role="grid" aria-label={name}
           style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 2 }}>
        {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
          <div key={`h${i}`} aria-hidden="true" style={{
            fontFamily: FONT_MONO, fontSize: '9px', color: T.faint, textAlign: 'center',
          }}>{d}</div>
        ))}
        {cells.map((d, i) => {
          if (d == null) return <div key={`e${i}`} />;
          const date = iso(year, month, d);
          const inTerm = date >= start && date <= end;
          const due = dueByDate[date];
          const isClassDay = allDaysSet.has(date);
          const holiday = holidays[date];
          const label = [
            new Date(year, month, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
            holiday ? `No class: ${holiday}` : null,
            ...(due?.titles || []),
          ].filter(Boolean).join('\n');

          return (
            <button key={date} type="button"
              onClick={isClassDay ? () => onJump(date) : undefined}
              disabled={!isClassDay}
              title={label} aria-label={label.replace(/\n/g, ', ')}
              style={{
                all: 'unset', boxSizing: 'border-box',
                height: 26, borderRadius: 3, textAlign: 'center', lineHeight: '26px',
                fontFamily: FONT_MONO, fontSize: '11px',
                cursor: isClassDay ? 'pointer' : 'default',
                background: due ? bandBackground(due.kinds) : (teachingSet.has(date) ? T.subtle : 'transparent'),
                color: due ? '#fff' : (inTerm ? (isClassDay ? T.ink : T.faint) : T.border),
                fontWeight: due || isClassDay ? 600 : 400,
                textShadow: due ? '0 0 3px rgba(0,0,0,0.65)' : 'none',
                textDecoration: holiday ? 'line-through' : 'none',
                outline: date === today ? `2px solid ${T.ink}` : 'none',
                outlineOffset: -2,
              }}
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}
