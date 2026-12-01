/**
 * Migrações versionadas. NUNCA edite uma migração já publicada: crie uma nova.
 * Cada migração roda dentro de uma transação.
 */
export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'schema_inicial',
    sql: `
CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
  style_id TEXT,
  aspect_ratio TEXT NOT NULL DEFAULT '9:16',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE stories (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  logline TEXT NOT NULL DEFAULT '',
  synopsis TEXT NOT NULL DEFAULT '',
  genre TEXT NOT NULL DEFAULT '',
  tone TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '',
  themes TEXT NOT NULL DEFAULT '',
  structure TEXT NOT NULL DEFAULT '',
  script TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'idea',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_stories_project ON stories(project_id);

CREATE TABLE scenes (
  id TEXT PRIMARY KEY,
  story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  visual_description TEXT NOT NULL DEFAULT '',
  narration TEXT NOT NULL DEFAULT '',
  character_ids TEXT NOT NULL DEFAULT '[]',
  image_prompt TEXT NOT NULL DEFAULT '',
  negative_prompt TEXT NOT NULL DEFAULT '',
  seed INTEGER,
  camera_fx TEXT NOT NULL DEFAULT 'none',
  style_id TEXT,
  duration_ms INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_scenes_story ON scenes(story_id, position);

CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  personality TEXT NOT NULL DEFAULT '',
  appearance TEXT NOT NULL DEFAULT '',
  wardrobe TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  visual_prompt TEXT NOT NULL DEFAULT '',
  reference_asset_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_characters_project ON characters(project_id);

CREATE TABLE world_entries (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  content TEXT NOT NULL DEFAULT '',
  canonical INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_world_project ON world_entries(project_id);

CREATE TABLE versions (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  origin TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  snapshot TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (entity_type, entity_id, version)
);
CREATE INDEX idx_versions_entity ON versions(entity_type, entity_id, version DESC);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  model TEXT NOT NULL,
  system_prompt TEXT NOT NULL DEFAULT '',
  context_refs TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content TEXT NOT NULL,
  status TEXT NOT NULL,
  provider_id TEXT,
  model TEXT,
  usage TEXT,
  error TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_messages_conv ON messages(conversation_id, created_at);

CREATE TABLE assets (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  origin TEXT NOT NULL,
  title TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes INTEGER NOT NULL DEFAULT 0,
  duration_ms INTEGER,
  width INTEGER,
  height INTEGER,
  tags TEXT NOT NULL DEFAULT '[]',
  favorite INTEGER NOT NULL DEFAULT 0,
  generation TEXT,
  correlation_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_assets_project ON assets(project_id, kind);

CREATE TABLE compositions (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  preset_id TEXT NOT NULL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  fps INTEGER NOT NULL,
  background TEXT NOT NULL DEFAULT '#000000',
  tracks TEXT NOT NULL DEFAULT '[]',
  subtitle_asset_id TEXT,
  style_id TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT NOT NULL,
  progress REAL NOT NULL DEFAULT 0,
  message TEXT NOT NULL DEFAULT '',
  project_id TEXT,
  correlation_id TEXT NOT NULL,
  result TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT
);
CREATE INDEX idx_jobs_status ON jobs(status, created_at);

CREATE TABLE logs (
  id TEXT PRIMARY KEY,
  ts TEXT NOT NULL,
  level TEXT NOT NULL,
  category TEXT NOT NULL,
  source TEXT NOT NULL,
  action TEXT NOT NULL,
  message TEXT NOT NULL,
  project_id TEXT,
  correlation_id TEXT,
  status TEXT NOT NULL,
  duration_ms INTEGER,
  details TEXT
);
CREATE INDEX idx_logs_ts ON logs(ts DESC);
CREATE INDEX idx_logs_cat ON logs(category, ts DESC);
CREATE INDEX idx_logs_corr ON logs(correlation_id);
CREATE INDEX idx_logs_project ON logs(project_id, ts DESC);

CREATE TABLE usage_records (
  id TEXT PRIMARY KEY,
  ts TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  model TEXT NOT NULL,
  operation TEXT NOT NULL,
  input_tokens INTEGER,
  output_tokens INTEGER,
  units REAL,
  unit_label TEXT,
  estimated_cost_usd REAL,
  project_id TEXT,
  correlation_id TEXT
);
CREATE INDEX idx_usage_ts ON usage_records(ts DESC);

CREATE TABLE publications (
  id TEXT PRIMARY KEY,
  project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,
  asset_ids TEXT NOT NULL DEFAULT '[]',
  title TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '',
  hashtags TEXT NOT NULL DEFAULT '[]',
  targets TEXT NOT NULL DEFAULT '[]',
  scheduled_for TEXT,
  publish_now INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL,
  remote_post_id TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  last_error TEXT,
  last_response TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE style_presets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'custom',
  description TEXT NOT NULL DEFAULT '',
  builtin INTEGER NOT NULL DEFAULT 0,
  data TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE provider_state (
  provider_id TEXT PRIMARY KEY,
  last_test_ok INTEGER,
  last_test_at TEXT,
  last_test_message TEXT,
  models_cache TEXT,
  models_cached_at TEXT
);
`,
  },
  {
    version: 2,
    name: 'videos_de_referencia',
    sql: `
CREATE TABLE reference_videos (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('url','file')),
  source_url TEXT NOT NULL DEFAULT '',
  asset_id TEXT REFERENCES assets(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'importing' CHECK (status IN ('importing','ready','analyzing','analyzed','failed')),
  meta TEXT,
  metrics TEXT,
  transcript TEXT NOT NULL DEFAULT '',
  transcript_source TEXT NOT NULL DEFAULT '',
  profile TEXT,
  profile_model TEXT NOT NULL DEFAULT '',
  skill_ids TEXT NOT NULL DEFAULT '[]',
  story_ids TEXT NOT NULL DEFAULT '[]',
  style_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_refvideos_project ON reference_videos(project_id, created_at DESC);

-- Biblioteca de skills (global, reaproveitada entre projetos)
CREATE TABLE skills (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('audio','animacao','design')),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  instructions TEXT NOT NULL DEFAULT '',
  prompt_hint TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  examples TEXT NOT NULL DEFAULT '[]',
  uses INTEGER NOT NULL DEFAULT 1,
  favorite INTEGER NOT NULL DEFAULT 0,
  origin TEXT NOT NULL DEFAULT 'ai' CHECK (origin IN ('ai','user')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (category, key)
);
`,
  },
];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;
