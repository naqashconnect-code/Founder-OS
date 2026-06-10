/**
 * FounderOS - Application Bootstrap
 * Binds DOM event listeners, forms, drag-and-drop, and triggers clocks/renders.
 */

import { loadDB, saveDB, exportDatabase, importDatabase } from './storage.js';
import { addTask } from './tasks.js';
import { addLead, updateLead, updateLeadStatus } from './crm.js';
import { startFocusSession, stopFocusSession, getActiveSession } from './focus.js';
import { 
  updateClock, 
  switchView, 
  renderView, 
  showToast, 
  openLeadModal, 
  setTaskFilter 
} from './ui.js';

// Central database state
let db = null;

// Global state trackers
let currentActiveView = 'dashboard';
let focusSecondsLeft = 0;

/**
 * Checks if a deep focus session is currently running.
 */
function isFocusActive() {
  const sess = getActiveSession();
  return sess !== null && sess.status === 'running';
}

/**
 * Initializes the application.
 */
function init() {
  // 1. Load the database (with recovery failsafes)
  db = loadDB();

  // 2. Start digital clock widget
  updateClock();
  setInterval(updateClock, 1000);

  // 3. Render the default home screen
  switchView('dashboard', db);

  // 4. Setup all DOM event bindings
  bindNavigation();
  bindTaskForms();
  bindCRMForms();
  bindFocusSession();
  bindSettingsPane();
  
  // Set default dates to today's date for task creation input forms
  setDefaultFormDates();

  console.log('FounderOS database loaded. Ready.');
}

/**
 * Sets date inputs default value to today.
 */
function setDefaultFormDates() {
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  
  const taskDateInput = document.getElementById('task-date');
  if (taskDateInput) {
    taskDateInput.value = todayStr;
    taskDateInput.min = todayStr;
  }
}

/**
 * Sets up sidebar view switching with deep focus lockups.
 */
function bindNavigation() {
  document.querySelectorAll('.sidebar .nav-item').forEach(item => {
    item.addEventListener('click', (e) => {
      e.preventDefault();
      
      if (isFocusActive()) {
        alert('Deep work focus session in progress. You cannot navigate away. Complete or stop the session first.');
        return;
      }
      
      const view = item.dataset.view;
      currentActiveView = view;
      switchView(view, db);
    });
  });

  // Focus Recommendation Banner Button
  const focusBannerBtn = document.getElementById('focus-banner-btn');
  focusBannerBtn.addEventListener('click', () => {
    if (isFocusActive()) return;
    switchView('focus', db);
  });
}

/**
 * Handles Task Additions and Filtering.
 */
function bindTaskForms() {
  // Quick Add Form (Dashboard)
  const quickForm = document.getElementById('quick-add-task-form');
  quickForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const title = document.getElementById('quick-task-title').value;
    const importance = document.getElementById('quick-task-importance').value;
    const startTime = document.getElementById('quick-task-start').value;
    const endTime = document.getElementById('quick-task-end').value;
    const note = document.getElementById('quick-task-note').value;
    
    try {
      addTask(db, {
        title,
        importance,
        note,
        startTime,
        endTime,
        date: '' // Default today inside tasks.js
      });
      
      quickForm.reset();
      renderView(currentActiveView, db);
      showToast('Task added successfully! 🔴');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Full Structured Add Form (Tasks view)
  const fullForm = document.getElementById('full-add-task-form');
  fullForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const title = document.getElementById('task-title').value;
    const importance = document.getElementById('task-importance').value;
    const date = document.getElementById('task-date').value;
    const startTime = document.getElementById('task-start').value;
    const endTime = document.getElementById('task-end').value;
    const note = document.getElementById('task-note').value;
    
    try {
      addTask(db, {
        title,
        importance,
        date,
        startTime,
        endTime,
        note
      });
      
      fullForm.reset();
      setDefaultFormDates();
      renderView(currentActiveView, db);
      showToast('Structured task created! 📆');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Task Filter tab bar click triggers
  document.getElementById('tasks-filter-bar').addEventListener('click', (e) => {
    const btn = e.target.closest('.filter-btn');
    if (!btn) return;
    
    const filter = btn.dataset.filter;
    setTaskFilter(filter, db);
  });
}

/**
 * Handles Leads, Deals and CRM pipelines.
 */
function bindCRMForms() {
  const addLeadBtn = document.getElementById('add-lead-btn');
  const closeLeadModalBtn = document.getElementById('close-lead-modal-btn');
  const cancelLeadModalBtn = document.getElementById('cancel-lead-modal-btn');
  const leadForm = document.getElementById('lead-form');
  const dealForm = document.getElementById('deal-form');

  // Trigger modal open for fresh lead
  addLeadBtn.addEventListener('click', () => openLeadModal(null));
  
  // Close triggers
  closeLeadModalBtn.addEventListener('click', () => {
    document.getElementById('lead-modal').classList.remove('active');
  });
  cancelLeadModalBtn.addEventListener('click', () => {
    document.getElementById('lead-modal').classList.remove('active');
  });

  // Save Lead form submission (Adds OR Updates)
  leadForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const id = document.getElementById('lead-id').value;
    const name = document.getElementById('lead-name').value;
    const company = document.getElementById('lead-company').value;
    const phone = document.getElementById('lead-phone').value;
    const source = document.getElementById('lead-source').value;
    const interest = document.getElementById('lead-interest').value;
    const notes = document.getElementById('lead-notes').value;

    try {
      if (id) {
        // Edit update
        updateLead(db, id, { name, company, phone, source, interest, notes });
        showToast('Lead updated.');
      } else {
        // Create new
        addLead(db, { name, company, phone, source, interest, notes });
        showToast('New lead added to New stage! 📈');
      }
      
      document.getElementById('lead-modal').classList.remove('active');
      leadForm.reset();
      renderView(currentActiveView, db);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Save Deal details when lead is Converted
  dealForm.addEventListener('submit', (e) => {
    e.preventDefault();
    
    const leadId = document.getElementById('deal-lead-id').value;
    const value = document.getElementById('deal-value').value;
    const serviceType = document.getElementById('deal-service').value;
    const paymentStatus = document.getElementById('deal-payment').value;

    try {
      updateLeadStatus(db, leadId, 'Converted', { value, serviceType, paymentStatus });
      
      document.getElementById('deal-modal').classList.remove('active');
      dealForm.reset();
      renderView(currentActiveView, db);
      showToast('Deal closed! Converted to revenue! 💰');
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

/**
 * Handles Deep Work Focus overlays and ticks.
 */
function bindFocusSession() {
  const focusSetupForm = document.getElementById('focus-setup-form');
  const durationSelect = document.getElementById('focus-duration-select');
  const customDurationContainer = document.getElementById('focus-custom-duration-container');
  
  const focusOverlay = document.getElementById('fullscreen-focus-overlay');
  const overlayTimer = document.getElementById('focus-overlay-timer');
  const overlayTitle = document.getElementById('focus-overlay-title');
  const overlayPriority = document.getElementById('focus-overlay-priority');
  const timerBox = document.getElementById('focus-timer-box');
  
  const completeBtn = document.getElementById('focus-complete-btn');
  const stopBtn = document.getElementById('focus-stop-btn');
  const reflectionForm = document.getElementById('reflection-form');

  // Toggle custom minutes container
  durationSelect.addEventListener('change', () => {
    if (durationSelect.value === 'custom') {
      customDurationContainer.style.display = 'block';
    } else {
      customDurationContainer.style.display = 'none';
    }
  });

  // Launch focus overlay
  focusSetupForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const taskId = document.getElementById('focus-task-select').value;
    const task = db.tasks.find(t => t.id === taskId);
    
    if (!task) {
      showToast('Select a valid task.', true);
      return;
    }

    let durationMins = parseInt(durationSelect.value);
    if (durationSelect.value === 'custom') {
      durationMins = parseInt(document.getElementById('focus-custom-minutes').value) || 25;
    }

    // Launch focus mode logic
    try {
      startFocusSession(
        task,
        durationMins,
        // Tick callback
        (secondsRemaining) => {
          focusSecondsLeft = secondsRemaining;
          updateFocusDisplay();
        },
        // Complete/Timeout callback
        () => {
          overlayTimer.textContent = "00:00";
          timerBox.classList.remove('pulse');
          
          // Trigger reflection popup directly
          document.getElementById('reflection-modal').classList.add('active');
        }
      );

      // Show Fullscreen Focus Mode
      overlayTitle.textContent = task.title;
      overlayPriority.textContent = task.importance;
      overlayPriority.className = `focus-task-tag ${task.importance.toLowerCase()}`;
      
      focusOverlay.classList.add('active');
      timerBox.classList.add('pulse');
      
      updateFocusDisplay();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Stop session early button
  stopBtn.addEventListener('click', () => {
    if (confirm('Stop focus session early? We will save whatever time you completed.')) {
      timerBox.classList.remove('pulse');
      document.getElementById('reflection-modal').classList.add('active');
    }
  });

  // Complete session button
  completeBtn.addEventListener('click', () => {
    timerBox.classList.remove('pulse');
    // Save completion flag in modal submit later
    document.getElementById('reflection-modal').classList.add('active');
  });

  // Save reflection and session log
  reflectionForm.addEventListener('submit', (e) => {
    e.preventDefault();

    const reflectionText = document.getElementById('reflection-text').value;
    const linkText = document.getElementById('reflection-link').value;
    
    // Check if the user marked it completed or clicked the green check
    const isCompleted = true; // Default complete task on logging reflection

    // Stop and save log
    stopFocusSession(db, reflectionText, linkText, isCompleted);
    
    // Hide modals/overlays
    document.getElementById('reflection-modal').classList.remove('active');
    focusOverlay.classList.remove('active');
    
    reflectionForm.reset();
    
    // Refresh UI
    switchView('dashboard', db);
    showToast('Focus session logged! Outstanding effort! 🧠');
  });

  // Update timer output formatted MM:SS
  function updateFocusDisplay() {
    const mins = Math.floor(focusSecondsLeft / 60);
    const secs = focusSecondsLeft % 60;
    overlayTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
}

/**
 * Handles database operations in settings (import, export, rollback, reset).
 */
function bindSettingsPane() {
  const exportBtn = document.getElementById('export-db-btn');
  const triggerImportBtn = document.getElementById('trigger-import-btn');
  const importInput = document.getElementById('import-db-input');
  const nukeBtn = document.getElementById('nuke-db-btn');

  // Export
  exportBtn.addEventListener('click', () => {
    exportDatabase(db);
    showToast('JSON database exported! 💾');
  });

  // Trigger file selection dialog
  triggerImportBtn.addEventListener('click', () => {
    importInput.click();
  });

  // Process Import
  importInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const restored = importDatabase(event.target.result);
        if (restored) {
          db = restored;
          showToast('Database restored successfully! Reloading...');
          setTimeout(() => location.reload(), 1000);
        }
      } catch (err) {
        showToast('Restoration failed: ' + err.message, true);
      }
    };
    reader.readAsText(file);
  });

  // Factory reset
  nukeBtn.addEventListener('click', () => {
    if (confirm('WARNING: This will delete all tasks, leads, sessions, and backup snapshots! This action CANNOT be undone. Proceed?')) {
      if (confirm('Final confirmation: Reset to factory settings?')) {
        localStorage.removeItem('FounderOS_DB');
        showToast('Database nuked. Resetting...');
        setTimeout(() => location.reload(), 1000);
      }
    }
  });
}

// Start application
window.onload = init;
