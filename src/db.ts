import Database from 'better-sqlite3';
import type { Database as SqliteDatabase } from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

export type Database = SqliteDatabase;
export type UserRole = 'student' | 'admin';
export type LoanStatus =
  | 'pending' | 'approved' | 'rejected' | 'lent' | 'returned' | 'cancelled';

export interface UserRow { id: string; name: string; role: UserRole; }
export interface DeviceRow {
  id: string;
  name: string;
  code: string;
  category: string;
  location: string;
  total_quantity: number;
  available_quantity: number;
}
export interface LoanRow {
  id: number;
  device_id: string;
  user_id: string;
  quantity: number;
  status: LoanStatus;
  due_date: string;
  reject_reason: string | null;
  requested_at: string;
  reviewed_at: string | null;
  lent_at: string | null;
  returned_at: string | null;
}

export function createDatabase(filename = ':memory:'): Database {
  if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const db = new Database(filename);
  db.pragma('foreign_keys = ON');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'admin'))
    );
    CREATE TABLE IF NOT EXISTS devices (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL,
      location TEXT NOT NULL DEFAULT '',
      total_quantity INTEGER NOT NULL CHECK (total_quantity >= 0),
      available_quantity INTEGER NOT NULL CHECK (
        available_quantity >= 0 AND available_quantity <= total_quantity
      )
    );
    CREATE TABLE IF NOT EXISTS loans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id TEXT NOT NULL REFERENCES devices(id),
      user_id TEXT NOT NULL REFERENCES users(id),
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      status TEXT NOT NULL CHECK (
        status IN ('pending', 'approved', 'rejected', 'lent', 'returned', 'cancelled')
      ),
      due_date TEXT NOT NULL,
      reject_reason TEXT,
      requested_at TEXT NOT NULL DEFAULT (datetime('now')),
      reviewed_at TEXT,
      lent_at TEXT,
      returned_at TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_loans_user ON loans(user_id);
    CREATE INDEX IF NOT EXISTS idx_loans_device ON loans(device_id);
    CREATE INDEX IF NOT EXISTS idx_loans_status ON loans(status);
  `);

  const deviceColumns = db.prepare('PRAGMA table_info(devices)').all() as Array<{ name: string }>;
  if (!deviceColumns.some((column) => column.name === 'location')) {
    db.exec("ALTER TABLE devices ADD COLUMN location TEXT NOT NULL DEFAULT ''");
  }

  // 旧库补数据：迁移只加列不会自动填值，否则页面显示"未登记"
  const knownLocations: Record<string, string> = {
    'device-1': 'A-201 仪器柜',
    'device-2': 'A-203 器材架',
    'device-3': 'B-101 焊接台'
  };
  const missing = db.prepare("SELECT id FROM devices WHERE location IS NULL OR location = ''").all() as Array<{ id: string }>;
  for (const row of missing) {
    const location = knownLocations[row.id];
    if (location) db.prepare('UPDATE devices SET location = ? WHERE id = ?').run(location, row.id);
  }

  const count = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (count.count === 0) {
    const user = db.prepare('INSERT INTO users (id, name, role) VALUES (?, ?, ?)');
    user.run('student-1', '学生甲', 'student');
    user.run('student-2', '学生乙', 'student');
    user.run('admin-1', '实验管理员', 'admin');

    const device = db.prepare(`
      INSERT INTO devices (id, name, code, category, location, total_quantity, available_quantity)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    device.run('device-1', '数字示波器', 'OSC-1001', '测量仪器', 'A-201 仪器柜', 5, 5);
    device.run('device-2', '数字万用表', 'DMM-2001', '测量仪器', 'A-203 器材架', 8, 8);
    device.run('device-3', '恒温电烙铁', 'SOLDER-3001', '焊接工具', 'B-101 焊接台', 10, 10);
  }
  return db;
}
