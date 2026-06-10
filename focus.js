/**
 * FounderOS - Focus Module
 * Manages active focus sessions, countdown timers, synthetic chime notifications,
 * reflection prompts, and session history logging.
 */

import { saveDB } from './storage.js';
import { toggleTaskStatus } from './tasks.js';

let activeSession = null;
let timerInterval = null;
let beforeUnloadHandler = null;

/**
 * Web Audio synthetic chime.
 * Generates a soft, pleasant dual-tone chime.
 */
export function playChime() {
  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    
    const ctx = new AudioContextClass();
    
    // First chime node (high note)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(880, ctx.currentTime); // A5
    osc1.frequency.exponentialRampToValueAtTime(1200, ctx.currentTime + 0.15);
    gain1.gain.setValueAtTime(0.15, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
    
    // Second chime node (harmonizing note)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(554.37, ctx.currentTime + 0.1); // C#5
    gain2.gain.setValueAtTime(0.15, ctx.currentTime + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.5);
    
    // Hook up nodes
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    
    // Play sound
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 1.2);
    osc2.start(ctx.currentTime + 0.1);
    osc2.stop(ctx.currentTime + 1.5);
  } catch (error) {
    console.warn('Audio chime failed to play: ', error);
  }
}

/**
 * Starts a new focus session.
 * @param {Object} task - The task object to focus on
 * @param {number} durationMinutes - The countdown duration in minutes
 * @param {Function} onTick - Callback executed every second with (remainingSeconds)
 * @param {Function} onComplete - Callback executed when time runs out
 */
export function startFocusSession(task, durationMinutes, onTick, onComplete) {
  if (activeSession) {
    throw new Error('A focus session is already active.');
  }

  const durationSeconds = durationMinutes * 60;
  activeSession = {
    task,
    startTime: Date.now(),
    durationSeconds,
    remainingSeconds: durationSeconds,
    status: 'running' // running, paused, finished
  };

  // Block browser unload
  beforeUnloadHandler = (e) => {
    e.preventDefault();
    e.returnValue = 'Focus session in progress. Are you sure you want to stop working?';
    return e.returnValue;
  };
  window.addEventListener('beforeunload', beforeUnloadHandler);

  // Start interval
  timerInterval = setInterval(() => {
    if (activeSession.remainingSeconds > 0) {
      activeSession.remainingSeconds--;
      onTick(activeSession.remainingSeconds);
    } else {
      clearInterval(timerInterval);
      activeSession.status = 'finished';
      playChime();
      onComplete();
    }
  }, 1000);

  return activeSession;
}

/**
 * Gets the current active session state.
 */
export function getActiveSession() {
  return activeSession;
}

/**
 * Cleans up the active timers and navigation restrictions.
 */
function cleanupSession() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
  if (beforeUnloadHandler) {
    window.removeEventListener('beforeunload', beforeUnloadHandler);
    beforeUnloadHandler = null;
  }
  activeSession = null;
}

/**
 * Logs a completed or stopped session to the database.
 * @param {Object} db - The database reference
 * @param {string} reflection - User's reflection comments
 * @param {string} link - Optional URL link for deliverables
 * @param {boolean} taskCompleted - Whether to mark the active task as completed
 */
export function saveFocusSession(db, reflection, link, taskCompleted) {
  if (!activeSession) return;

  const endTime = Date.now();
  const elapsedSeconds = Math.round((endTime - activeSession.startTime) / 1000);
  
  // Create history entry
  const sessionLog = {
    id: 'sess_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    taskName: activeSession.task.title,
    taskId: activeSession.task.id,
    startTime: activeSession.startTime,
    endTime: endTime,
    duration: elapsedSeconds,
    reflectionText: reflection.trim(),
    link: (link || '').trim()
  };

  db.sessions.push(sessionLog);

  // Handle task state
  if (taskCompleted) {
    const task = db.tasks.find(t => t.id === activeSession.task.id);
    if (task) {
      task.status = 'completed';
    }
  }

  saveDB(db);
  cleanupSession();
  return sessionLog;
}

/**
 * Aborts focus mode early, logging whatever time was completed.
 */
export function stopFocusSession(db, reflection, link, taskCompleted = false) {
  return saveFocusSession(db, reflection, link, taskCompleted);
}
