import { useState } from 'react';

const SHOWN = 8;

/** Длинный список сворачиваем стилем, а не убираем строки: в PDF должны попасть все. */
export function useExtra(total) {
  const [open, setOpen] = useState(false);
  return {
    total,
    open,
    onToggle: () => setOpen(!open),
    classOf: (index) => (index >= SHOWN && !open ? 'report-extra' : undefined),
  };
}

export default function MoreButton({ total, open, onToggle }) {
  if (total <= SHOWN) return null;
  return (
    <button type="button" className="report-more" aria-expanded={open} onClick={onToggle}>
      {open ? 'Свернуть' : `Показать все: ${total}`}
    </button>
  );
}
