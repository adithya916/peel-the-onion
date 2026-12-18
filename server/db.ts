import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { mkdirSync } from "fs";
import { dirname } from "path";
import * as schema from "@shared/schema";

const DB_PATH = process.env.DATABASE_PATH || "./data/peel-the-onion.db";

mkdirSync(dirname(DB_PATH), { recursive: true });

const sqlite = new Database(DB_PATH);
sqlite.pragma("journal_mode = WAL");
sqlite.pragma("foreign_keys = ON");

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS tor_nodes (
    id TEXT PRIMARY KEY,
    fingerprint TEXT NOT NULL UNIQUE,
    nickname TEXT NOT NULL,
    ip_address TEXT NOT NULL,
    or_port INTEGER NOT NULL,
    node_type TEXT NOT NULL,
    flags TEXT,
    bandwidth INTEGER,
    country TEXT,
    last_seen INTEGER,
    metadata TEXT
  );

  CREATE TABLE IF NOT EXISTS traffic_flows (
    id TEXT PRIMARY KEY,
    file_name TEXT NOT NULL,
    uploaded_at INTEGER,
    packet_count INTEGER NOT NULL,
    total_size INTEGER NOT NULL,
    duration INTEGER,
    metadata TEXT,
    parsed_data TEXT
  );

  CREATE TABLE IF NOT EXISTS correlations (
    id TEXT PRIMARY KEY,
    entry_node_id TEXT REFERENCES tor_nodes(id),
    exit_node_id TEXT REFERENCES tor_nodes(id),
    traffic_flow_id TEXT REFERENCES traffic_flows(id),
    correlation_score INTEGER NOT NULL,
    confidence TEXT NOT NULL,
    timestamp INTEGER,
    metadata TEXT
  );

  CREATE TABLE IF NOT EXISTS forensic_reports (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    generated_at INTEGER,
    report_type TEXT NOT NULL,
    node_count INTEGER,
    correlation_count INTEGER,
    confidence_average INTEGER,
    data TEXT NOT NULL,
    exported INTEGER DEFAULT 0
  );
`);

export const db = drizzle(sqlite, { schema });
