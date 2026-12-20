import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const DIR = path.join(homedir(), '.grab');
const FILE = path.join(DIR, 'history.json');
const MAX = 200;

function load() {
  try {
    const data = JSON.parse(readFileSync(FILE, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

export function addHistory(entry) {
  try {
    mkdirSync(DIR, { recursive: true });
    const list = load();
    list.push(entry);
    writeFileSync(FILE, JSON.stringify(list.slice(-MAX), null, 2));
  } catch {}
}

export function getHistory() {
  return load();
}

export function clearHistory() {
  mkdirSync(DIR, { recursive: true });
  writeFileSync(FILE, '[]');
}

export { FILE as HISTORY_FILE };
