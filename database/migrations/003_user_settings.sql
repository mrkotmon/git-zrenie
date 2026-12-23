CREATE TABLE IF NOT EXISTS user_settings (
    user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    display_name VARCHAR(100),
    custom_avatar_url TEXT,
    default_screen VARCHAR(30),
    color_mode VARCHAR(20),
    accent_color VARCHAR(20),
    graph_theme VARCHAR(20),
    node_style VARCHAR(20),
    graph_view VARCHAR(20),
    graph_shadows BOOLEAN,
    show_graph_legend BOOLEAN,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
