export const SETTINGS_DEFAULTS = Object.freeze({
  display_name: null,
  custom_avatar_url: null,
  default_screen: 'graph',
  color_mode: 'dark',
  accent_color: 'red',
  graph_theme: 'graphite',
  node_style: 'spheres',
  graph_view: 'iso',
  graph_shadows: true,
  show_graph_legend: false,
});

const OPTIONS = {
  default_screen: ['graph', 'onboarding', 'lead'],
  color_mode: ['dark', 'light', 'system'],
  accent_color: ['red', 'blue', 'turquoise', 'pink', 'yellow'],
  graph_theme: ['graphite', 'paper', 'blueprint'],
  node_style: ['commits', 'spheres', 'rings', 'flat'],
  graph_view: ['iso', 'top', 'side'],
};

export function validSettingsPatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return false;
  return Object.entries(patch).every(([key, value]) => {
    if (Object.hasOwn(OPTIONS, key)) return OPTIONS[key].includes(value);
    if (key === 'graph_shadows' || key === 'show_graph_legend') return typeof value === 'boolean';
    if (key === 'display_name')
      return (
        value === null ||
        (typeof value === 'string' && value.trim().length > 0 && value.length <= 100)
      );
    if (key === 'custom_avatar_url')
      return (
        value === null ||
        (typeof value === 'string' &&
          value.length <= 2800000 &&
          /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(value))
      );
    return false;
  });
}

export async function getUserSettings(db, userId) {
  const { rows } = await db.query('SELECT * FROM user_settings WHERE user_id = $1', [userId]);
  if (!rows[0]) return { ...SETTINGS_DEFAULTS };
  return Object.fromEntries(
    Object.entries(SETTINGS_DEFAULTS).map(([key, fallback]) => [key, rows[0][key] ?? fallback]),
  );
}

export async function updateUserSettings(db, userId, patch) {
  const keys = Object.keys(patch);
  if (keys.length) {
    const columns = keys.join(', ');
    const values = keys.map((_, index) => `$${index + 2}`).join(', ');
    const updates = keys.map((key) => `${key} = EXCLUDED.${key}`).join(', ');
    await db.query(
      `INSERT INTO user_settings (user_id, ${columns}) VALUES ($1, ${values}) ON CONFLICT (user_id) DO UPDATE SET ${updates}, updated_at = NOW()`,
      [userId, ...keys.map((key) => patch[key])],
    );
  }
  return getUserSettings(db, userId);
}
