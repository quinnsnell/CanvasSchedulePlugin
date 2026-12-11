/**
 * SidebarSection — a titled sidebar block whose body can be collapsed.
 *
 * The open/closed state is remembered per section in localStorage, so an
 * instructor who has finished placing modules can tuck the list away and
 * it stays tucked away on the next visit. `forceOpen` shows the body
 * without changing the remembered state (e.g. a drop target during a drag).
 */

import React, { useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { T, FONT_MONO } from '../theme.js';

const KEY = (id) => `planner-sidebar-open:${id}`;

function readOpen(id, fallback) {
  try {
    const v = localStorage.getItem(KEY(id));
    if (v === '1') return true;
    if (v === '0') return false;
  } catch {}
  return fallback;
}

export default function SidebarSection({ id, title, icon, count, defaultOpen = true, forceOpen = false, children }) {
  const [open, setOpen] = useState(() => readOpen(id, defaultOpen));
  const toggle = () => {
    setOpen((o) => {
      try { localStorage.setItem(KEY(id), o ? '0' : '1'); } catch {}
      return !o;
    });
  };
  const shown = open || forceOpen;
  const Chevron = shown ? ChevronDown : ChevronRight;

  return (
    <section>
      <button
        type="button"
        onClick={toggle}
        aria-expanded={shown}
        aria-controls={`sidebar-${id}`}
        style={{
          all: 'unset', boxSizing: 'border-box', width: '100%', cursor: 'pointer',
          display: 'flex', alignItems: 'center', gap: 6,
          fontFamily: FONT_MONO, fontSize: '10px', letterSpacing: '0.2em',
          textTransform: 'uppercase', color: T.muted,
          marginBottom: shown ? 8 : 0, padding: '2px 0',
        }}
      >
        <Chevron size={12} />
        {icon}
        <span style={{ flex: 1 }}>{title}</span>
        {count != null && (
          <span style={{ letterSpacing: '0.04em', color: T.faint }}>{count}</span>
        )}
      </button>
      {shown && <div id={`sidebar-${id}`}>{children}</div>}
    </section>
  );
}
