/**
 * FounderOS - Storage Engine
 * Handles reading and writing data to local storage with automatic backup/restore
 * and export/import functionality.
 */

const STORAGE_KEY = 'FounderOS_DB';

const INITIAL_DB = {
  version: 1,
  tasks: [],
  sessions: [],
  leads: [],
  activities: [],
  deals: [],
  backups: []
};

/**
 * Safely parses JSON.
 */
function safeParse(json, fallback) {
  try {
    return json ? JSON.parse(json) : fallback;
  } catch (e) {
    console.error('Failed to parse JSON', e);
    return fallback;
  }
}

/**
 * Loads the database from local storage, running recovery rules if needed.
 */
export function loadDB() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    console.warn('FounderOS_DB missing in localStorage. Checking for backup recovery...');
    return recoverFromBackup();
  }

  const db = safeParse(raw, null);
  if (!db || typeof db !== 'object' || !db.version) {
    console.error('FounderOS_DB corrupted in localStorage. Attempting backup recovery...');
    return recoverFromBackup();
  }

  // Ensure all required fields exist
  return sanitizeDB(db);
}

/**
 * Ensures all required collections exist on the database object.
 */
function sanitizeDB(db) {
  const sanitized = { ...INITIAL_DB, ...db };
  sanitized.tasks = Array.isArray(sanitized.tasks) ? sanitized.tasks : [];
  sanitized.sessions = Array.isArray(sanitized.sessions) ? sanitized.sessions : [];
  sanitized.leads = Array.isArray(sanitized.leads) ? sanitized.leads : [];
  sanitized.activities = Array.isArray(sanitized.activities) ? sanitized.activities : [];
  sanitized.deals = Array.isArray(sanitized.deals) ? sanitized.deals : [];
  sanitized.backups = Array.isArray(sanitized.backups) ? sanitized.backups : [];
  return sanitized;
}

/**
 * Recovers database from the latest snapshot in backups, or initializes a new one.
 */
function recoverFromBackup() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw) {
    const db = safeParse(raw, null);
    if (db && Array.isArray(db.backups) && db.backups.length > 0) {
      // Sort backups by timestamp descending, just in case
      const sortedBackups = [...db.backups].sort((a, b) => b.timestamp - a.timestamp);
      const latest = sortedBackups[0];
      console.log(`Recovering from backup snapshot taken at: ${new Date(latest.timestamp).toLocaleString()}`);
      
      const recoveredDB = sanitizeDB(latest.dataSnapshot);
      // Retain the existing backup history
      recoveredDB.backups = db.backups;
      
      // Save it back to apply recovery
      saveDB(recoveredDB, false); // Don't create another backup during recovery to avoid loops
      return recoveredDB;
    }
  }

  console.log('No backup found. Initializing safe new database...');
  const newDB = { ...INITIAL_DB };
  saveDB(newDB, false); // Save fresh db
  return newDB;
}

/**
 * Saves the database to local storage and creates a snapshot.
 * @param {Object} db - The database state to save
 * @param {boolean} createBackup - Whether to create a backup snapshot (defaults to true)
 */
export function saveDB(db, createBackup = true) {
  if (createBackup) {
    // 1. Create a snapshot excluding the backups array itself to avoid exponential growth
    const snapshot = JSON.parse(
      JSON.stringify({
        version: db.version || 1,
        tasks: db.tasks || [],
        sessions: db.sessions || [],
        leads: db.leads || [],
        activities: db.activities || [],
        deals: db.deals || []
      })
    );

    // 2. Prepend the new snapshot to the backups list
    const newBackup = {
      timestamp: Date.now(),
      dataSnapshot: snapshot
    };

    db.backups = db.backups || [];
    db.backups.unshift(newBackup);

    // 3. Keep only the last 20 snapshots
    if (db.backups.length > 20) {
      db.backups = db.backups.slice(0, 20);
    }
  }

  // 4. Save the entire database (with its backups list) to localStorage
  localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
}

/**
 * Exports the entire database (including backups) as a JSON file.
 */
export function exportDatabase(db) {
  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(db, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  
  const timestamp = new Date().toISOString().slice(0, 10);
  downloadAnchor.setAttribute("download", `founderos_backup_${timestamp}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();
}

/**
 * Imports a JSON string, validates it, and replaces the current database.
 * @param {string} jsonString - The JSON string representing the imported database
 * @returns {Object|null} - The restored database, or null if restoration failed
 */
export function importDatabase(jsonString) {
  const imported = safeParse(jsonString, null);
  if (!imported || typeof imported !== 'object') {
    throw new Error('Invalid database format. Must be a valid JSON object.');
  }

  // Basic validation that it's a FounderOS DB
  if (!imported.tasks || !imported.leads) {
    throw new Error('Database schema is missing key collections (tasks/leads).');
  }

  const restored = sanitizeDB(imported);
  
  // Make a backup snapshot of the current state before replacing it
  const currentDB = loadDB();
  saveDB(restored, true); // Save the imported DB and snapshot it
  
  return restored;
}
