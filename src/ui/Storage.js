/**
 * Lightweight localStorage persistence for the antique Oracle Logbook (签簿) and user UI preferences.
 */

const HISTORY_KEY = 'qiantong_history_v1';
const PREFS_KEY = 'qiantong_prefs_v1';
const MAX_RECORDS = 30;

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveReadingToHistory(reading, topic = 'overall') {
  try {
    const list = loadHistory();
    const record = {
      id: reading.id,
      timestamp: reading.timestamp,
      shortDate: reading.pillars.shortDate,
      pillars: reading.pillars.formatted,
      overallGrade: reading.overallGrade,
      overallBadge: reading.overallBadge,
      finalScore: reading.finalScore,
      topic,
      summary: reading.byTopic(topic),
      sticks: reading.sticks.map((s) => ({
        id: s.id,
        label: s.label,
        ganzhi: s.ganzhi,
        hexagram: s.hexagram,
        element: s.element,
        grade: s.grade,
        role: s.role.name
      }))
    };
    list.unshift(record);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, MAX_RECORDS)));
    return record;
  } catch {
    return null;
  }
}

export function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore storage quota / privacy errors
  }
}

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function savePrefs(partial) {
  try {
    const cur = loadPrefs();
    localStorage.setItem(PREFS_KEY, JSON.stringify({ ...cur, ...partial }));
  } catch {
    // ignore
  }
}
