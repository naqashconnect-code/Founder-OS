/**
 * FounderOS - Tasks Module
 * Handles task creation, deletion, status updates, and smart logic engines.
 */

import { saveDB } from './storage.js';

/**
 * Checks if a task is overdue.
 * @param {Object} task 
 * @param {Date} now 
 */
export function isTaskOverdue(task, now = new Date()) {
  if (task.status === 'completed') return false;
  if (!task.date) return false;

  // Format local date YYYY-MM-DD
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  if (task.date < todayStr) {
    return true;
  } else if (task.date === todayStr) {
    if (task.endTime) {
      const [hours, minutes] = task.endTime.split(':').map(Number);
      const endTimeObj = new Date(now);
      endTimeObj.setHours(hours, minutes, 0, 0);
      return now > endTimeObj;
    }
  }
  return false;
}

/**
 * Adds a new task to the database.
 */
export function addTask(db, { title, importance, note, date, startTime, endTime }) {
  if (!title || !title.trim()) {
    throw new Error('Task title is required.');
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  const newTask = {
    id: 'task_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    title: title.trim(),
    importance: ['High', 'Medium', 'Low'].includes(importance) ? importance : 'Medium',
    note: (note || '').trim(),
    status: 'pending',
    date: date || todayStr,
    startTime: startTime || '',
    endTime: endTime || '',
    createdAt: now.getTime(),
    createdAtStr: todayStr
  };

  db.tasks.push(newTask);
  saveDB(db);
  return newTask;
}

/**
 * Deletes a task by ID.
 */
export function deleteTask(db, taskId) {
  db.tasks = db.tasks.filter(t => t.id !== taskId);
  saveDB(db);
}

/**
 * Toggles a task status (pending/completed).
 */
export function toggleTaskStatus(db, taskId) {
  const task = db.tasks.find(t => t.id === taskId);
  if (task) {
    task.status = task.status === 'completed' ? 'pending' : 'completed';
    saveDB(db);
  }
  return task;
}

/**
 * Updates an existing task's fields.
 */
export function updateTask(db, taskId, updates) {
  const task = db.tasks.find(t => t.id === taskId);
  if (task) {
    if (updates.title !== undefined) task.title = updates.title.trim();
    if (updates.importance !== undefined) task.importance = updates.importance;
    if (updates.note !== undefined) task.note = updates.note.trim();
    if (updates.date !== undefined) task.date = updates.date;
    if (updates.startTime !== undefined) task.startTime = updates.startTime;
    if (updates.endTime !== undefined) task.endTime = updates.endTime;
    if (updates.status !== undefined) task.status = updates.status;
    saveDB(db);
  }
  return task;
}

/**
 * Filters tasks for the "Today View" (created today OR scheduled for today).
 */
export function getTodayTasks(tasks, now = new Date()) {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${day}`;

  return tasks.filter(task => {
    return task.date === todayStr || task.createdAtStr === todayStr;
  });
}

/**
 * Next Task Suggestion Engine
 * Suggests the single best task to focus on based on:
 * - High priority tasks first.
 * - Boost priority by 2 levels if overdue (so Low -> High, Medium -> High+, High -> Super-High).
 * - Show incomplete today tasks first within their priority brackets.
 * - Break ties by recommending the oldest created date.
 */
export function suggestNextTask(tasks, now = new Date()) {
  const pendingTasks = tasks.filter(t => t.status !== 'completed');
  if (pendingTasks.length === 0) return null;

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const sorted = [...pendingTasks].sort((a, b) => {
    // 1. Calculate overdue boost
    const aOverdue = isTaskOverdue(a, now);
    const bOverdue = isTaskOverdue(b, now);

    const basePri = { 'High': 3, 'Medium': 2, 'Low': 1 };
    let aPri = basePri[a.importance] || 2;
    let bPri = basePri[b.importance] || 2;

    if (aOverdue) aPri += 2;
    if (bOverdue) bPri += 2;

    // Compare effective priority
    if (aPri !== bPri) {
      return bPri - aPri;
    }

    // 2. Incomplete today check (scheduled for today or created today)
    const aIsToday = (a.date === todayStr || a.createdAtStr === todayStr);
    const bIsToday = (b.date === todayStr || b.createdAtStr === todayStr);

    if (aIsToday !== bIsToday) {
      return aIsToday ? -1 : 1; // Today's tasks first
    }

    // 3. Oldest created date
    return a.createdAt - b.createdAt;
  });

  return sorted[0];
}

/**
 * Focus Recommendation Engine
 * Recommends focus mode if the user has 3 or more incomplete High priority tasks.
 * @returns {Object} { shouldRecommend: boolean, count: number }
 */
export function getFocusRecommendation(tasks) {
  const pendingHighTasks = tasks.filter(t => t.status !== 'completed' && t.importance === 'High');
  return {
    shouldRecommend: pendingHighTasks.length >= 3,
    count: pendingHighTasks.length
  };
}
