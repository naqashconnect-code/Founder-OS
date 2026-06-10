/**
 * FounderOS - UI Orchestrator
 * Renders views, handles clocks, handles Kanban drag-and-drop, binds forms and tables.
 */

import { getAnalytics, PIPELINE_STAGES } from './crm.js';
import { getTodayTasks, suggestNextTask, getFocusRecommendation, isTaskOverdue } from './tasks.js';

// Active view state
let currentView = 'dashboard';
let taskFilter = 'all';

/**
 * Formats duration from seconds to a human-readable HH:MM:SS or MM:SS format.
 */
export function formatDuration(totalSeconds) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  
  if (h > 0) {
    return `${h}h ${m}m ${s}s`;
  }
  return `${m}m ${s}s`;
}

/**
 * Displays a quick toast notification to the user.
 */
export function showToast(message, isError = false) {
  const toast = document.getElementById('toast-notify');
  const msgEl = document.getElementById('toast-notify-message');
  const iconEl = toast.querySelector('.toast-icon');
  
  if (isError) {
    toast.style.borderColor = 'var(--danger)';
    iconEl.textContent = '✕';
    iconEl.style.color = 'var(--danger)';
  } else {
    toast.style.borderColor = 'var(--primary)';
    iconEl.textContent = '✓';
    iconEl.style.color = 'var(--success)';
  }
  
  msgEl.textContent = message;
  toast.classList.add('active');
  
  // Clear existing timeouts
  if (window.toastTimeout) clearTimeout(window.toastTimeout);
  window.toastTimeout = setTimeout(() => {
    toast.classList.remove('active');
  }, 3000);
}

/**
 * Updates the digital clock on the header.
 */
export function updateClock() {
  const clockTime = document.getElementById('clock-time');
  const clockDate = document.getElementById('clock-date');
  if (!clockTime || !clockDate) return;

  const now = new Date();
  
  // Format Time
  const timeStr = now.toLocaleTimeString([], { hour12: false });
  clockTime.textContent = timeStr;
  
  // Format Date
  const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
  clockDate.textContent = now.toLocaleDateString('en-US', options);
}

/**
 * Activates a view section and updates sidebar indicators.
 */
export function switchView(viewName, db) {
  currentView = viewName;
  
  // Update sidebar links
  document.querySelectorAll('.sidebar .nav-item').forEach(item => {
    if (item.dataset.view === viewName) {
      item.classList.add('active');
    } else {
      item.classList.remove('active');
    }
  });

  // Update visible view sections
  document.querySelectorAll('.view-section').forEach(section => {
    if (section.id === `${viewName}-view`) {
      section.classList.add('active');
    } else {
      section.classList.remove('active');
    }
  });

  // Update header text
  const titleText = document.getElementById('view-title-text');
  const subtitleText = document.getElementById('view-subtitle-text');
  
  const headers = {
    dashboard: { title: 'Founder Dashboard', subtitle: 'Focus on what moves the needle today.' },
    tasks: { title: 'Time-Blocked Tasks', subtitle: 'Manage your daily deep work slots.' },
    focus: { title: 'Deep Work Session', subtitle: 'Eliminate distractions. Build value.' },
    crm: { title: 'Agency CRM Pipeline', subtitle: 'Move leads closer to signed deals.' },
    history: { title: 'Deep Work Ledger', subtitle: 'Proof of work and daily reflections.' },
    settings: { title: 'OS Settings & Backups', subtitle: 'Import, export, or restore your database.' }
  };

  const meta = headers[viewName] || { title: 'FounderOS', subtitle: '' };
  titleText.textContent = meta.title;
  subtitleText.textContent = meta.subtitle;

  // Run render function
  renderView(viewName, db);
}

/**
 * Triggers rendering for a specific view name.
 */
export function renderView(viewName, db) {
  switch (viewName) {
    case 'dashboard':
      renderDashboard(db);
      break;
    case 'tasks':
      renderTasks(db);
      break;
    case 'focus':
      renderFocusSetup(db);
      break;
    case 'crm':
      renderCRM(db);
      break;
    case 'history':
      renderHistory(db);
      break;
    case 'settings':
      renderSettings(db);
      break;
  }
}

/**
 * Renders the dashboard analytics cards, engines, and task listings.
 */
function renderDashboard(db) {
  const analytics = getAnalytics(db);
  const dashboardMetrics = document.getElementById('dashboard-metrics');
  
  // Format closed won deal value
  const totalRev = analytics.revenue.total.toLocaleString();
  const paidRev = analytics.revenue.paid.toLocaleString();

  // 1. Render metrics row
  dashboardMetrics.innerHTML = `
    <div class="metric-card">
      <span class="metric-label">Completed Tasks</span>
      <span class="metric-value">${analytics.completedTasks} / ${analytics.totalTasks}</span>
      <span class="metric-subtitle">Total pending: ${db.tasks.filter(t => t.status !== 'completed').length}</span>
    </div>
    <div class="metric-card">
      <span class="metric-label">Focus Time Today</span>
      <span class="metric-value">${analytics.focusTimeToday} mins</span>
      <span class="metric-subtitle">Permanent focus sessions: ${db.sessions.length}</span>
    </div>
    <div class="metric-card">
      <span class="metric-label">Lead Conversion</span>
      <span class="metric-value">${analytics.conversionRate}%</span>
      <span class="metric-subtitle">Total agency leads: ${analytics.totalLeads}</span>
    </div>
    <div class="metric-card">
      <span class="metric-label">Closed Revenue</span>
      <span class="metric-value">$${totalRev}</span>
      <span class="metric-subtitle">$${paidRev} collected ($${analytics.revenue.pending.toLocaleString()} pending)</span>
    </div>
  `;

  // 2. Focus recommendation banner
  const focusBanner = document.getElementById('focus-banner');
  const rec = getFocusRecommendation(db.tasks);
  if (rec.shouldRecommend) {
    document.getElementById('high-tasks-count').textContent = rec.count;
    focusBanner.style.display = 'flex';
  } else {
    focusBanner.style.display = 'none';
  }

  // 3. Next Task Recommendation Engine
  const nextTask = suggestNextTask(db.tasks);
  const suggTitle = document.getElementById('suggested-task-title');
  const suggNote = document.getElementById('suggested-task-note');
  const suggFooter = document.getElementById('suggested-task-footer');
  const suggTag = document.getElementById('suggested-task-priority');
  
  if (nextTask) {
    suggTitle.textContent = nextTask.title;
    suggNote.textContent = nextTask.note || 'No notes attached to this task.';
    
    // Check if task is overdue
    const isOverdue = isTaskOverdue(nextTask);
    suggTag.style.display = 'inline-block';
    
    if (isOverdue) {
      suggTag.className = 'task-tag overdue';
      suggTag.textContent = 'OVERDUE 🔥';
    } else {
      suggTag.className = `task-tag ${nextTask.importance.toLowerCase()}`;
      suggTag.textContent = nextTask.importance;
    }
    
    // Show scheduled time if available
    let timeStr = 'Scheduled: Today';
    if (nextTask.startTime) {
      timeStr = `Scheduled: ${nextTask.startTime} ${nextTask.endTime ? '- ' + nextTask.endTime : ''}`;
    }
    document.getElementById('suggested-task-meta').textContent = timeStr;
    suggFooter.style.display = 'flex';

    // Click handler for focus button
    const focusBtn = document.getElementById('suggested-task-focus-btn');
    focusBtn.onclick = () => {
      // Switch to focus pick setup and pre-fill task
      switchView('focus', db);
      document.getElementById('focus-task-select').value = nextTask.id;
    };
  } else {
    suggTitle.textContent = 'All Caught Up! 🎉';
    suggNote.textContent = 'No pending tasks left to do. Create a new task below.';
    suggTag.style.display = 'none';
    suggFooter.style.display = 'none';
  }

  // 4. Today view list
  const todayTasks = getTodayTasks(db.tasks);
  const todayList = document.getElementById('today-tasks-list');
  document.getElementById('today-tasks-count-badge').textContent = `${todayTasks.length} task${todayTasks.length === 1 ? '' : 's'}`;

  renderTaskListHTML(todayTasks, todayList, db);
}

/**
 * Renders the Tasks module view.
 */
function renderTasks(db) {
  const taskList = document.getElementById('tasks-manager-list');
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  let filtered = [...db.tasks];

  if (taskFilter === 'today') {
    filtered = filtered.filter(t => t.date === todayStr || t.createdAtStr === todayStr);
  } else if (taskFilter === 'upcoming') {
    filtered = filtered.filter(t => t.date > todayStr && t.status !== 'completed');
  } else if (taskFilter === 'overdue') {
    filtered = filtered.filter(t => isTaskOverdue(t));
  } else if (taskFilter === 'completed') {
    filtered = filtered.filter(t => t.status === 'completed');
  }

  // Sort: Overdue first, then High priority, then Medium, then Low, then date
  filtered.sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'completed' ? 1 : -1;
    }
    const aOver = isTaskOverdue(a);
    const bOver = isTaskOverdue(b);
    if (aOver !== bOver) return aOver ? -1 : 1;

    const basePri = { High: 3, Medium: 2, Low: 1 };
    const aPri = basePri[a.importance] || 2;
    const bPri = basePri[b.importance] || 2;
    if (aPri !== bPri) return bPri - aPri;

    return a.date.localeCompare(b.date) || a.createdAt - b.createdAt;
  });

  renderTaskListHTML(filtered, taskList, db);

  // Sync filter bar buttons visual status
  document.querySelectorAll('#tasks-filter-bar .filter-btn').forEach(btn => {
    if (btn.dataset.filter === taskFilter) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

/**
 * Renders a task list into a target element.
 */
function renderTaskListHTML(tasks, containerElement, db) {
  containerElement.innerHTML = '';
  
  if (tasks.length === 0) {
    containerElement.innerHTML = `
      <div style="text-align: center; padding: 2rem; color: var(--text-dark); font-size: 0.9rem;">
        No tasks matching this filter.
      </div>
    `;
    return;
  }

  tasks.forEach(task => {
    const isOverdueTask = isTaskOverdue(task);
    const isHigh = task.importance === 'High';
    const isMedium = task.importance === 'Medium';
    const isLow = task.importance === 'Low';
    
    const priorityClass = isHigh ? 'high-priority' : (isMedium ? 'medium-priority' : 'low-priority');
    const checkedClass = task.status === 'completed' ? 'checked' : '';
    const completedCardClass = task.status === 'completed' ? 'completed' : '';

    const card = document.createElement('div');
    card.className = `task-card ${priorityClass} ${completedCardClass}`;
    
    // Scheduled Date + Time formatting
    let timeLabel = '';
    if (task.date) {
      const parts = task.date.split('-');
      // format date as "Jun 10"
      const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
      const formattedDate = dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      
      timeLabel = formattedDate;
      if (task.startTime) {
        timeLabel += ` • ${task.startTime}`;
        if (task.endTime) timeLabel += ` - ${task.endTime}`;
      }
    }

    // Build the visual elements
    card.innerHTML = `
      <div class="task-info-side">
        <div class="task-check ${checkedClass}" data-id="${task.id}"></div>
        <div class="task-details">
          <div class="task-title">${escapeHTML(task.title)}</div>
          <div class="task-time-meta">
            ${isOverdueTask ? `<span class="task-tag overdue">Overdue</span>` : `<span class="task-tag ${task.importance.toLowerCase()}">${task.importance}</span>`}
            <span>${timeLabel}</span>
            ${task.note ? `<span style="color: var(--text-dark); max-width: 250px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">(${escapeHTML(task.note)})</span>` : ''}
          </div>
        </div>
      </div>
      <div class="task-actions">
        ${task.status !== 'completed' ? `
          <button class="btn btn-secondary start-focus-task-btn" data-id="${task.id}" style="padding: 0.35rem 0.75rem; font-size: 0.75rem;">
            ⏱️ Focus
          </button>
        ` : ''}
        <button class="btn-icon-only delete-task-btn" data-id="${task.id}" title="Delete task">
          <svg viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;

    // Hook listeners
    card.querySelector('.task-check').onclick = () => {
      task.status = task.status === 'completed' ? 'pending' : 'completed';
      saveDB(db);
      renderView(currentView, db);
      showToast(task.status === 'completed' ? 'Task completed! 🎉' : 'Task marked pending.');
    };

    const focusBtn = card.querySelector('.start-focus-task-btn');
    if (focusBtn) {
      focusBtn.onclick = () => {
        switchView('focus', db);
        document.getElementById('focus-task-select').value = task.id;
      };
    }

    card.querySelector('.delete-task-btn').onclick = () => {
      if (confirm('Delete this task?')) {
        db.tasks = db.tasks.filter(t => t.id !== task.id);
        saveDB(db);
        renderView(currentView, db);
        showToast('Task deleted.');
      }
    };

    containerElement.appendChild(card);
  });
}

/**
 * Prepares the focus task selection dropdown setup.
 */
function renderFocusSetup(db) {
  const selectEl = document.getElementById('focus-task-select');
  selectEl.innerHTML = '';

  const pendingTasks = db.tasks.filter(t => t.status !== 'completed');
  if (pendingTasks.length === 0) {
    selectEl.innerHTML = '<option value="" disabled selected>No pending tasks found. Create one first!</option>';
    return;
  }

  // Sort tasks using the Suggestion Engine order
  const sorted = [...pendingTasks].sort((a, b) => {
    const aOver = isTaskOverdue(a);
    const bOver = isTaskOverdue(b);
    if (aOver !== bOver) return aOver ? -1 : 1;

    const basePri = { High: 3, Medium: 2, Low: 1 };
    const aPri = basePri[a.importance] || 2;
    const bPri = basePri[b.importance] || 2;
    if (aPri !== bPri) return bPri - aPri;
    return a.createdAt - b.createdAt;
  });

  sorted.forEach(task => {
    const option = document.createElement('option');
    option.value = task.id;
    const overdueLabel = isTaskOverdue(task) ? ' [OVERDUE]' : '';
    option.textContent = `[${task.importance}] ${task.title}${overdueLabel}`;
    selectEl.appendChild(option);
  });
}

/**
 * Clean HTML Escaper to avoid XSS in user text input.
 */
function escapeHTML(str) {
  return str.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

/**
 * Formats phone number into WhatsApp clean string.
 */
function getWhatsAppCleanPhone(phone) {
  return phone.replace(/\D/g, '');
}

/**
 * Renders the Kanban CRM interface.
 */
function renderCRM(db) {
  const container = document.getElementById('kanban-board');
  const metricsContainer = document.getElementById('crm-pipeline-metrics');
  const analytics = getAnalytics(db);

  // Render CRM specific metrics
  metricsContainer.innerHTML = `
    <div class="metric-card">
      <span class="metric-label">Total Pipeline Deals</span>
      <span class="metric-value">$${analytics.revenue.total.toLocaleString()}</span>
      <span class="metric-subtitle">Across all converted contracts</span>
    </div>
    <div class="metric-card" style="border-color: var(--success);">
      <span class="metric-label">Collected Fees (Paid)</span>
      <span class="metric-value" style="color: var(--success);">$${analytics.revenue.paid.toLocaleString()}</span>
      <span class="metric-subtitle">Fully paid deals</span>
    </div>
    <div class="metric-card" style="border-color: var(--warning);">
      <span class="metric-label">Uncollected Fees (Partial/Pending)</span>
      <span class="metric-value" style="color: var(--warning);">$${(analytics.revenue.pending + analytics.revenue.partial).toLocaleString()}</span>
      <span class="metric-subtitle">$${analytics.revenue.partial.toLocaleString()} partial, $${analytics.revenue.pending.toLocaleString()} invoiced</span>
    </div>
  `;

  // Clear board
  container.innerHTML = '';

  // Render Kanban Columns
  PIPELINE_STAGES.forEach(stage => {
    const stageLeads = db.leads.filter(l => l.status === stage);
    
    const col = document.createElement('div');
    col.className = 'kanban-column';
    col.dataset.stage = stage;

    col.innerHTML = `
      <div class="kanban-column-header">
        <h3>${stage}</h3>
        <span class="kanban-column-count">${stageLeads.length}</span>
      </div>
      <div class="kanban-column-cards" data-stage="${stage}">
        <!-- Card elements -->
      </div>
    `;

    const cardsContainer = col.querySelector('.kanban-column-cards');

    // Drag-and-Drop Column Handlers
    cardsContainer.addEventListener('dragover', (e) => {
      e.preventDefault();
      cardsContainer.classList.add('drag-over');
    });

    cardsContainer.addEventListener('dragleave', () => {
      cardsContainer.classList.remove('drag-over');
    });

    cardsContainer.addEventListener('drop', (e) => {
      e.preventDefault();
      cardsContainer.classList.remove('drag-over');
      const leadId = e.dataTransfer.getData('text/plain');
      
      if (leadId) {
        if (stage === 'Converted') {
          // Trigger the closed-won deal configuration dialog
          const dealModal = document.getElementById('deal-modal');
          const leadIdInput = document.getElementById('deal-lead-id');
          const dealValueInput = document.getElementById('deal-value');
          const dealServiceInput = document.getElementById('deal-service');
          
          leadIdInput.value = leadId;
          
          // Check if lead already has a deal
          const existingDeal = db.deals.find(d => d.leadId === leadId);
          if (existingDeal) {
            dealValueInput.value = existingDeal.value;
            dealServiceInput.value = existingDeal.serviceType;
            document.getElementById('deal-payment').value = existingDeal.paymentStatus;
          } else {
            dealValueInput.value = '';
            dealServiceInput.value = '';
            document.getElementById('deal-payment').value = 'paid';
          }
          
          dealModal.classList.add('active');
        } else {
          // Standard lead move
          const lead = db.leads.find(l => l.id === leadId);
          const oldStatus = lead.status;
          
          lead.status = stage;
          if (oldStatus === 'Converted') {
            db.deals = db.deals.filter(d => d.leadId !== leadId);
          }
          saveDB(db);
          renderCRM(db);
          showToast(`Lead moved to ${stage}`);
        }
      }
    });

    // Render Lead Cards inside column
    if (stageLeads.length === 0) {
      cardsContainer.innerHTML = '<div style="text-align: center; padding: 1.5rem; font-size: 0.75rem; color: var(--text-dark);">Drop leads here</div>';
    } else {
      stageLeads.forEach(lead => {
        const card = document.createElement('div');
        card.className = 'lead-card';
        card.draggable = true;
        card.dataset.id = lead.id;

        // Find associated deal if Converted
        let dealHTML = '';
        if (stage === 'Converted') {
          const deal = db.deals.find(d => d.leadId === lead.id);
          if (deal) {
            dealHTML = `<div class="lead-deal-value">$${deal.value.toLocaleString()} • ${deal.paymentStatus.toUpperCase()}</div>`;
          }
        }

        // Comm buttons
        let commsHTML = '';
        if (lead.phone) {
          const wpClean = getWhatsAppCleanPhone(lead.phone);
          commsHTML = `
            <div class="communication-links">
              <a href="tel:${lead.phone}" title="Call client">📞</a>
              ${wpClean ? `<a href="https://wa.me/${wpClean}" target="_blank" title="WhatsApp client">💬</a>` : ''}
            </div>
          `;
        }

        card.innerHTML = `
          <div class="lead-name">${escapeHTML(lead.name)}</div>
          ${lead.company ? `<div class="lead-company">${escapeHTML(lead.company)}</div>` : ''}
          <div class="lead-meta">
            ${lead.interest ? `<span class="lead-pill interest">${escapeHTML(lead.interest)}</span>` : ''}
            ${lead.source ? `<span class="lead-pill">From: ${escapeHTML(lead.source)}</span>` : ''}
          </div>
          ${dealHTML}
          <div class="lead-actions">
            ${commsHTML}
            <div style="display:flex; gap: 0.25rem; margin-left: auto;">
              <!-- Navigation flow helper buttons for mobile click support -->
              <button class="btn-icon-only edit-lead-btn" data-id="${lead.id}" title="Edit lead details">
                ✏️
              </button>
              <button class="btn-icon-only delete-lead-btn" data-id="${lead.id}" title="Delete lead">
                ❌
              </button>
            </div>
          </div>
        `;

        // Card Drag start
        card.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', lead.id);
          card.style.opacity = '0.5';
        });

        card.addEventListener('dragend', () => {
          card.style.opacity = '1';
        });

        // Edit button handler
        card.querySelector('.edit-lead-btn').onclick = (e) => {
          e.stopPropagation();
          openLeadModal(lead);
        };

        // Delete button handler
        card.querySelector('.delete-lead-btn').onclick = (e) => {
          e.stopPropagation();
          if (confirm(`Are you sure you want to delete lead ${lead.name}?`)) {
            db.leads = db.leads.filter(l => l.id !== lead.id);
            db.deals = db.deals.filter(d => d.leadId !== lead.id);
            saveDB(db);
            renderCRM(db);
            showToast('Lead deleted successfully.');
          }
        };

        cardsContainer.appendChild(card);
      });
    }

    container.appendChild(col);
  });
}

/**
 * Triggers rendering for focus sessions log.
 */
function renderHistory(db) {
  const tbody = document.getElementById('history-table-body');
  tbody.innerHTML = '';

  if (db.sessions.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; color: var(--text-dark);">
          No deep focus sessions completed yet. Focus on a task to log metrics!
        </td>
      </tr>
    `;
    return;
  }

  // Sort sessions: newest first
  const sorted = [...db.sessions].sort((a, b) => b.startTime - a.startTime);

  sorted.forEach(sess => {
    const tr = document.createElement('tr');
    const dateStr = new Date(sess.startTime).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

    const durationStr = formatDuration(sess.duration);
    const escapedLink = sess.link ? escapeHTML(sess.link) : '';
    const linkHTML = sess.link ? `<a href="${escapedLink}" target="_blank" style="color: var(--accent); text-decoration: none;">View link</a>` : '—';

    tr.innerHTML = `
      <td style="font-weight: 600;">${escapeHTML(sess.taskName)}</td>
      <td>${dateStr}</td>
      <td>${durationStr}</td>
      <td class="history-reflection" title="${escapeHTML(sess.reflectionText)}">${escapeHTML(sess.reflectionText)}</td>
      <td>${linkHTML}</td>
    `;
    tbody.appendChild(tr);
  });
}

/**
 * Handles database panel values, backups, sizes in settings page.
 */
function renderSettings(db) {
  const metricsSettings = document.getElementById('db-metrics-settings');
  const backupsContainer = document.getElementById('backups-container');

  // Compute database size estimation
  const dbJSON = JSON.stringify(db);
  const dbSizeKB = (dbJSON.length / 1024).toFixed(2);

  metricsSettings.innerHTML = `
    <div class="metric-card" style="padding: 1rem;">
      <span class="metric-label">DB Total Size</span>
      <span class="metric-value" style="font-size: 1.35rem;">${dbSizeKB} KB</span>
    </div>
    <div class="metric-card" style="padding: 1rem;">
      <span class="metric-label">Tasks Count</span>
      <span class="metric-value" style="font-size: 1.35rem;">${db.tasks.length} items</span>
    </div>
    <div class="metric-card" style="padding: 1rem;">
      <span class="metric-label">Leads Count</span>
      <span class="metric-value" style="font-size: 1.35rem;">${db.leads.length} leads</span>
    </div>
    <div class="metric-card" style="padding: 1rem;">
      <span class="metric-label">Saved Sessions</span>
      <span class="metric-value" style="font-size: 1.35rem;">${db.sessions.length} logs</span>
    </div>
  `;

  // Render list of recovery snapshots
  backupsContainer.innerHTML = '';
  if (!db.backups || db.backups.length === 0) {
    backupsContainer.innerHTML = '<div style="color: var(--text-dark); text-align: center; font-size: 0.85rem;">No local backup snapshots available.</div>';
    return;
  }

  db.backups.forEach((b, index) => {
    const item = document.createElement('div');
    item.className = 'backup-item';
    const dateStr = new Date(b.timestamp).toLocaleString();
    
    // Calculate items count inside backup
    const tCount = b.dataSnapshot.tasks ? b.dataSnapshot.tasks.length : 0;
    const lCount = b.dataSnapshot.leads ? b.dataSnapshot.leads.length : 0;

    item.innerHTML = `
      <div class="backup-time">
        <div>Snapshot #${index + 1} - ${dateStr}</div>
        <div style="font-size: 0.7rem; color: var(--text-dark); margin-top: 0.15rem;">
          Contains: ${tCount} tasks, ${lCount} leads
        </div>
      </div>
      <div class="backup-actions">
        <button class="btn btn-secondary restore-backup-btn" data-index="${index}" style="padding: 0.35rem 0.65rem; font-size: 0.75rem;">
          Restore
        </button>
      </div>
    `;

    // Hook restore handler
    item.querySelector('.restore-backup-btn').onclick = () => {
      if (confirm(`Are you sure you want to rollback to database snapshot from ${dateStr}? Your current unsaved changes will be snapshotted but replaced.`)) {
        // Rollback
        const chosen = db.backups[index].dataSnapshot;
        
        // Before replacing, keep backups list
        const backupsList = db.backups;
        
        // Deep copy snapshot
        const restored = JSON.parse(JSON.stringify(chosen));
        restored.backups = backupsList;
        
        // Save database & reload page (or update and render)
        localStorage.setItem('FounderOS_DB', JSON.stringify(restored));
        
        showToast('Database rolled back successfully! Reloading...');
        setTimeout(() => location.reload(), 1000);
      }
    };

    backupsContainer.appendChild(item);
  });
}

/**
 * Handles opening the CRM lead Modal.
 */
export function openLeadModal(lead = null) {
  const modal = document.getElementById('lead-modal');
  const title = document.getElementById('lead-modal-title');
  
  // Clear or fill form
  document.getElementById('lead-id').value = lead ? lead.id : '';
  document.getElementById('lead-name').value = lead ? lead.name : '';
  document.getElementById('lead-company').value = lead ? lead.company : '';
  document.getElementById('lead-phone').value = lead ? lead.phone : '';
  document.getElementById('lead-source').value = lead ? lead.source : '';
  document.getElementById('lead-interest').value = lead ? lead.interest : '';
  document.getElementById('lead-notes').value = lead ? lead.notes : '';

  title.textContent = lead ? 'Edit Agency Lead' : 'Add New Agency Lead';
  modal.classList.add('active');
}

/**
 * Set filter state and re-render tasks view.
 */
export function setTaskFilter(filter, db) {
  taskFilter = filter;
  renderTasks(db);
}
