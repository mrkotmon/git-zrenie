export function Choices({ label, value, options, onChange }) {
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.id === value),
  );
  return (
    <div className="settings-choice-row">
      <span>{label}</span>
      <div
        className="settings-segments"
        role="group"
        aria-label={label}
        style={{ '--segments': options.length, '--selected': selectedIndex }}
      >
        <span className="settings-segments__highlight" aria-hidden="true" />
        {options.map(({ id, label: text }) => (
          <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
