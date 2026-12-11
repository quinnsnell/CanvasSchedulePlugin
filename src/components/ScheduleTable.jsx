/**
 * ScheduleTable — the main schedule grid with column headers and day rows.
 * Renders module headers between rows.
 * Placed module headers are draggable (id `placed-module:<date>`) so an
 * instructor can move one to another day; App's handleDragEnd does the move.
 * The pencil (or a double-click) renames one in place; App pushes the new
 * name to Canvas for Canvas-linked modules.
 */

import React, { useState, useRef, useEffect } from 'react';
import { X, GripVertical, Pencil } from 'lucide-react';
import { useDraggable } from '@dnd-kit/core';
import { T, FONT_MONO } from '../theme.js';
import { weekKey, weekNumber, getAddableDatesAfter, moduleTitle } from '../utils.js';
import ClassDayRow from './ClassDayRow.jsx';

export default function ScheduleTable({
  allDays, state, isStudent, teachingSet, pendingByDate,
  draggingId, autoEditId, clearAutoEdit,
  onMoveItem, onUpdateItem, onDeleteItem, onDuplicate, onReorder,
  onAddNote, onAddAssignment, onAddQuiz, onAddExtraDay, onRemoveExtraDay,
  onToggleHoliday, onAddModule, onRemoveModule, onRenameModule,
  onShowRecurringModal,
  allDaysSet, assignmentGroups,
}) {
  const iconBtnStyleVal = { color: T.muted, padding: 2, background: 'transparent', border: 'none', cursor: 'pointer' };
  let prevKey = null;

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
              <ModuleHeader date={d} title={title}
                            isStudent={isStudent} onRemove={() => onRemoveModule(d)}
                            onRename={(name) => onRenameModule(d, name)} />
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

function ModuleHeader({ date, title, isStudent, onRemove, onRename }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  const inputRef = useRef(null);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `placed-module:${date}`,
    data: { type: 'placed-module', fromDate: date, title },
    disabled: isStudent || editing,
  });
  const iconBtnStyleVal = { color: T.muted, padding: 2, background: 'transparent', border: 'none', cursor: 'pointer' };

  useEffect(() => { if (editing) inputRef.current?.select(); }, [editing]);

  // Enter/Escape unmount the input, which can also fire blur; finish once.
  const doneRef = useRef(false);
  const startEdit = () => { doneRef.current = false; setDraft(title); setEditing(true); };
  const finish = (save) => {
    if (doneRef.current) return;
    doneRef.current = true;
    setEditing(false);
    if (save && draft.trim() && draft.trim() !== title) onRename(draft.trim());
  };
  const dragProps = isStudent || editing ? {} : { ...attributes, ...listeners };

  return (
    <div
      ref={setNodeRef}
      className="module-header"
      {...dragProps}
      aria-label={isStudent || editing ? undefined : `Module ${title}. Drag to move to another day.`}
      title={isStudent || editing ? undefined : 'Drag to move this module to another day'}
      style={{
        cursor: isStudent || editing ? 'default' : 'grab',
        opacity: isDragging ? 0.4 : 1,
        touchAction: isStudent || editing ? 'auto' : 'none',
      }}
    >
      <span style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
        {!isStudent && <GripVertical size={11} style={{ flexShrink: 0, opacity: 0.7 }} />}
        {editing ? (
          <input
            ref={inputRef}
            value={draft}
            aria-label="Module name"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); finish(true); }
              else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
            }}
            onBlur={() => finish(true)}
            style={{
              flex: 1, minWidth: 0, font: 'inherit', letterSpacing: 'inherit',
              textTransform: 'none', color: T.ink, background: T.paper,
              border: `1px solid ${T.inkBlue}`, borderRadius: 2, padding: '1px 4px',
            }}
          />
        ) : (
          <span onDoubleClick={isStudent ? undefined : startEdit}>{title}</span>
        )}
      </span>
      {!isStudent && !editing && (
        <span style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
          <button onClick={startEdit} style={iconBtnStyleVal} title="Rename module" aria-label={`Rename module ${title}`}>
            <Pencil size={12} />
          </button>
          <button onClick={onRemove} style={iconBtnStyleVal} title="Remove module header" aria-label={`Remove module header ${title}`}>
            <X size={12} />
          </button>
        </span>
      )}
    </div>
  );
}
