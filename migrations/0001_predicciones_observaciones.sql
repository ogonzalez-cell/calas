-- Base para calibrar entrada y visibilidad sin tocar el logbook actual en KV.
CREATE TABLE IF NOT EXISTS forecast_snapshots (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  valid_at TEXT NOT NULL,
  point_id TEXT NOT NULL,
  lead_hours REAL,
  entry_level INTEGER,
  entry_probability REAL,
  wave_inside_m REAL,
  wave_outside_m REAL,
  period_s REAL,
  direction_deg REAL,
  wind_kmh REAL,
  wind_gust_kmh REAL,
  visibility_min_m REAL,
  visibility_max_m REAL,
  visibility_confidence TEXT,
  model_payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_forecast_point_valid
  ON forecast_snapshots(point_id, valid_at);

CREATE TABLE IF NOT EXISTS observations (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  point_id TEXT NOT NULL,
  diver TEXT,
  entry_difficulty INTEGER, -- 0 fácil, 1 incómoda, 2 difícil, 3 abortada
  exit_difficulty INTEGER,
  shore_surge INTEGER,      -- 0 bajo, 1 medio, 2 fuerte
  visibility_surface_m REAL,
  visibility_bottom_m REAL,
  current_level INTEGER,
  notes TEXT,
  forecast_snapshot_id TEXT REFERENCES forecast_snapshots(id)
);
CREATE INDEX IF NOT EXISTS idx_observations_point_time
  ON observations(point_id, observed_at);
