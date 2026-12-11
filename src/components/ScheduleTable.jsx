/**
 * ScheduleTable — the main schedule grid with column headers and day rows.
 * Renders module headers between rows and computes module duration (day counts).
 * Placed module headers are draggable (id `placed-module:<date>`) so an
 * instructor can move one to another day; App's handleDragEnd does the move.
 */

import React from 'react';
import { X, GripVertical } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';
import { T, FONT_MONO } from '../theme.js';
import { weekKey, weekNumber, getAddableDatesAfter, moduleTitle } from '../utils.js';
import ClassDayRow from './ClassDayRow.jsx';

export default function ScheduleTable({
  allDays, state, isStudent, teachingSet, pendingByDate,
  draggingId, autoEditId, clearAutoEdit,
  onMoveItem, onUpdateItem, onDeleteItem, onDuplicate, onReorder,
  onAddNote, onAddAssignment, onAddQuiz, onAddExtraDay, onRemoveExtraDay,
  onToggleHoliday, onAddModule, onRemoveModule,
  onShowRecurringModal,
  allDaysSet, assignmentGroups,
}) {
  const iconBtnStyleVal = { color: T.muted, padding: 2, background: 'transparent', border: 'none', cursor: 'pointer' };
  let prevKey = null;

  // Compute how many non-holiday teaching days each module spans
  const moduleDates = Object.keys(state.modules || {}).filter((d) => allDays.includes(d)).sort();
  const moduleDayCounts = {};
  moduleDates.forEach((mDate, mi) => {
    const startIdx = allDays.indexOf(mDate);
    const endIdx = mi < moduleDates.length - 1 ? allDays.indexOf(moduleDates[mi + 1]) : allDays.length;
    let count = 0;
    for (let i = startIdx; i < endIdx; i++) {
      if (!state.holidays?.[allDays[i]]) count++;
    }
    moduleDayCounts[mDate] = count;
  });

  return (
    <div style={{ background: T.paper, border: `1px solid ${T.border}`, borderRadius: 6, overflow: 'hidden' }}>
      <div className="day-row" style={{ background: T.subtle, borderBottom: `1px solid ${T.border}` }}>
        <div className="col-header" style={{ borderRight: `1px solid ${T.border}` }}>Class meeting</div>
        <div className="col-header">Readings · Assignments</div>
      </div>
      {allDays.map((d, idx) => {
        const isExtra = !teachingSet.has(d);
        const items = (state.schedule[d] || [])
          .map((id) => state.items[id])
          .filter(Boolean)
          .filter((item) => !isStudent || item.type !== 'assign' || item.published !== false);
        const k = weekKey(d);
        const weekIdx = weekNumber(d);
        const isWeekStart = idx > 0 && k !== prevKey;
        prevKey = k;
        const title = moduleTitle(state.modules?.[d]);
        const holidayLabel = state.holidays?.[d];

        return (
          <React.Fragment key={d}>
            {title && (
              <ModuleHeader date={d} title={title} dayCount={moduleDayCounts[d]}
                            isStudent={isStudent} onRemove={() => onRemoveModule(d)} />
            )}
            <ClassDayRow
              date={d} index={idx} isExtra={isExtra}
              weekIdx={weekIdx} isWeekStart={isWeekStart}
              items={items} isStudent={isStudent}
              canvas={state.canvas}
              canvasReady={state.canvas.connected && !!state.canvas.courseId}
              pendingCount={pendingByDate[d] || 0}
              holidayLabel={holidayLabel}
              onMoveItem={onMoveItem} onUpdateItem={onUpdateItem} onDeleteItem={onDeleteItem}
              onDuplicate={(id) => onDuplicate(id, d)}
              onAddNote={() => onAddNote(d)}
              onAddAssignment={() => onAddAssignment(d)}
              onAddQuiz={() => onAddQuiz(d)}
              onAddExtraDay={onAddExtraDay}
              onRemoveExtraDay={() => onRemoveExtraDay(d)}
              onToggleHoliday={() => onToggleHoliday(d)}
              onAddModule={() => onAddModule(d)}
              onShowRecurringModal={onShowRecurringModal}
              onReorder={(from, to) => onReorder(d, from, to)}
              addableDates={getAddableDatesAfter(d, allDaysSet, state.setup.endDate)}
              draggingId={draggingId}
              autoEditId={autoEditId} clearAutoEdit={clearAutoEdit}
              assignmentGroups={assignmentGroups}
            />
          </React.Fragment>
        );
      })}
    </div>
  );
}

function ModuleHeader({ date, title, dayCount, isStudent, onRemove }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `placed-module:${date}`,
    data: { type: 'placed-module', fromDate: date, title },
    disabled: isStudent,
  });
  const iconBtnStyleVal = { color: T.muted, padding: 2, background: 'transparent', border: 'none', cursor: 'pointer' };

  return (
    <div
      ref={setNodeRef}
      className="module-header"
      {...(isStudent ? {} : { ...attributes, ...listeners })}
      aria-label={isStudent ? undefined : `Module ${title}. Drag to move to another day.`}
      title={isStudent ? undefined : 'Drag to move this module to another day'}
      style={{
        cursor: isStudent ? 'default' : 'grab',
        opacity: isDragging ? 0.4 : 1,
        touchAction: isStudent ? 'auto' : 'none',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {!isStudent && <GripVertical size={11} style={{ flexShrink: 0, opacity: 0.7 }} />}
        <span>
          {title}
          {dayCount != null && (
            <span className="module-header-count">
              ({dayCount} {dayCount === 1 ? 'day' : 'days'})
            </span>
          )}
        </span>
      </span>
      {!isStudent && (
        <button onClick={onRemove} style={iconBtnStyleVal} title="Remove module header">
          <X size={12} />
        </button>
      )}
    </div>
  );
}
