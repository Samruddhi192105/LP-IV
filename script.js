/**
 * TaskMaster To-Do List Application (v1.1)
 * Architecture: User Interface (Auth + Workspace) -> Application -> Scoped Web Storage + REST API
 */

const BASE_STORAGE_KEY = 'tasks';
const THEME_KEY = 'taskmaster-theme';
const SESSION_KEY = 'taskmaster_session';
const LOCAL_USERS_KEY = 'taskmaster_local_users';

const state = {
  authMode: 'login',
  filterStatus: 'all',
  filterPriority: 'all',
  filterCategory: 'all',
  searchQuery: '',
  draggedTaskId: null,
};

/* ==========================================================================
   Session & Authentication Layer
   ========================================================================== */

/**
 * Reads the active authenticated session from localStorage.
 * @returns {{ token: string, user: Object }|null}
 */
export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.user ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Returns the currently signed-in user object, or null.
 * @returns {Object|null}
 */
export function getCurrentUser() {
  return getSession()?.user || null;
}

/**
 * Persists the active session to localStorage.
 * @param {{ token: string, user: Object }|null} session
 */
function setSession(session) {
  if (!session) {
    localStorage.removeItem(SESSION_KEY);
    return;
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

/**
 * Computes the storage key for the active user (falls back to 'tasks' for unit tests / guest).
 * @returns {string}
 */
function getActiveStorageKey() {
  const user = getCurrentUser();
  return user && user.id ? `${BASE_STORAGE_KEY}_${user.id}` : BASE_STORAGE_KEY;
}

function getLocalUsers() {
  try {
    const raw = localStorage.getItem(LOCAL_USERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalUsers(users) {
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
}

function encodeLocalPassword(password) {
  let hash = 0;
  for (let i = 0; i < password.length; i += 1) {
    hash = (hash * 31 + password.charCodeAt(i)) >>> 0;
  }
  return `loc_${hash.toString(16)}_${password.length}`;
}

function canUseBackendApi() {
  return (
    typeof window !== 'undefined' &&
    typeof fetch === 'function' &&
    /^https?:$/.test(window.location?.protocol || '')
  );
}

/**
 * Registers a new user via API (or localStorage fallback in offline/JSDOM mode).
 * @param {{ name: string, email: string, password: string }} credentials
 * @returns {Promise<{ token: string, user: Object }>}
 */
export async function registerUser({ name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (cleanName.length < 2) {
    throw new Error('Name must be at least 2 characters.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanPassword.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  if (canUseBackendApi()) {
    try {
      const resp = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleanName, email: cleanEmail, password: cleanPassword }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Registration failed.');
      }
      const session = { token: data.token, user: data.user };
      setSession(session);
      return session;
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
    }
  }

  // Offline / JSDOM fallback
  const localUsers = getLocalUsers();
  if (localUsers.some((u) => u.email === cleanEmail)) {
    throw new Error('An account with this email already exists.');
  }
  const newUser = {
    id: `local_${Date.now().toString(36)}`,
    name: cleanName,
    email: cleanEmail,
    role: 'Member',
    passwordHash: encodeLocalPassword(cleanPassword),
    createdAt: new Date().toISOString(),
  };
  localUsers.push(newUser);
  saveLocalUsers(localUsers);
  const { passwordHash: _, ...safeUser } = newUser;
  const session = { token: `local_tok_${newUser.id}`, user: safeUser };
  setSession(session);
  return session;
}

/**
 * Authenticates an existing user via API (or localStorage fallback).
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ token: string, user: Object }>}
 */
export async function loginUser({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (!cleanEmail || !cleanPassword) {
    throw new Error('Please enter both email and password.');
  }

  if (canUseBackendApi()) {
    try {
      const resp = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password: cleanPassword }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Invalid email or password.');
      }
      const session = { token: data.token, user: data.user };
      setSession(session);
      return session;
    } catch (err) {
      if (!(err instanceof TypeError)) throw err;
    }
  }

  // Offline / JSDOM fallback (includes built-in demo user)
  const localUsers = getLocalUsers();
  const matched = localUsers.find((u) => u.email === cleanEmail);
  if (matched && matched.passwordHash === encodeLocalPassword(cleanPassword)) {
    const { passwordHash: _, ...safeUser } = matched;
    const session = { token: `local_tok_${matched.id}`, user: safeUser };
    setSession(session);
    return session;
  }

  if (cleanEmail === 'demo@taskmaster.app' && cleanPassword === 'Demo@123') {
    const demoUser = {
      id: 'user_demo_01',
      name: 'Samruddhi Ghawade',
      email: 'demo@taskmaster.app',
      role: 'STQA Lead',
    };
    const session = { token: 'local_tok_demo', user: demoUser };
    setSession(session);
    return session;
  }

  throw new Error('Invalid email or password.');
}

/**
 * Signs out the current user and clears the active session.
 */
export async function logoutUser() {
  const session = getSession();
  if (session?.token && canUseBackendApi()) {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      });
    } catch {
      // Ignore network errors on logout
    }
  }
  setSession(null);
  syncAuthUI();
}

/**
 * Evaluates password strength for visual feedback during registration.
 * @param {string} password
 * @returns {{ score: number, label: string, color: string, width: string }}
 */
function getPasswordStrength(password) {
  let score = 0;
  if (password.length >= 6) score += 1;
  if (password.length >= 10) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) score += 1;

  if (score <= 1) return { score, label: 'Weak', color: '#ef4444', width: '28%' };
  if (score <= 2) return { score, label: 'Fair', color: '#f59e0b', width: '60%' };
  return { score, label: 'Strong', color: '#10b981', width: '100%' };
}

/* ==========================================================================
   Storage Layer (Web Storage API Adapter)
   ========================================================================== */

function generateId() {
  return `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeTask(taskInput) {
  if (typeof taskInput === 'string') {
    return {
      id: generateId(),
      text: taskInput.trim(),
      completed: false,
      priority: 'medium',
      category: 'General',
      dueDate: '',
      createdAt: new Date().toISOString(),
    };
  }
  return {
    id: taskInput.id || generateId(),
    text: String(taskInput.text || '').trim(),
    completed: Boolean(taskInput.completed),
    priority: taskInput.priority || 'medium',
    category: taskInput.category || 'General',
    dueDate: taskInput.dueDate || '',
    createdAt: taskInput.createdAt || new Date().toISOString(),
  };
}

/**
 * Retrieves all stored tasks from localStorage for the active scope.
 * @returns {Array<Object|string>}
 */
export function getStoredTasks() {
  try {
    const raw = localStorage.getItem(getActiveStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredTasks(tasks) {
  localStorage.setItem(getActiveStorageKey(), JSON.stringify(tasks));
}

/**
 * Saves a single task to localStorage.
 * @param {string|Object} task
 * @returns {Object}
 */
export function saveTaskToLocalStorage(task) {
  const tasks = getStoredTasks();
  const normalized = normalizeTask(task);
  if (!normalized.text) return normalized;
  tasks.push(normalized);
  writeStoredTasks(tasks);
  return normalized;
}

/**
 * Removes a task from localStorage by id or matching text.
 * @param {string|Object} taskToRemove
 */
export function removeTaskFromLocalStorage(taskToRemove) {
  const tasks = getStoredTasks();
  const targetId = typeof taskToRemove === 'object' && taskToRemove !== null ? taskToRemove.id : null;
  const targetText =
    typeof taskToRemove === 'string'
      ? taskToRemove.trim()
      : String(taskToRemove?.text || '').trim();

  let removedOnce = false;
  const updated = tasks.filter((item) => {
    if (removedOnce) return true;
    const itemId = typeof item === 'object' && item !== null ? item.id : null;
    const itemText = typeof item === 'string' ? item.trim() : String(item?.text || '').trim();

    const isMatch = targetId ? itemId === targetId : itemText === targetText;
    if (isMatch) {
      removedOnce = true;
      return false;
    }
    return true;
  });

  writeStoredTasks(updated);
}

export function updateTaskInLocalStorage(id, updates) {
  const tasks = getStoredTasks().map((item) => {
    const normalized = normalizeTask(item);
    if (normalized.id === id) {
      return { ...normalized, ...updates };
    }
    return normalized;
  });
  writeStoredTasks(tasks);
}

export function reorderTasksInLocalStorage(sourceId, targetId) {
  if (!sourceId || !targetId || sourceId === targetId) return;
  const tasks = getStoredTasks().map(normalizeTask);
  const fromIndex = tasks.findIndex((t) => t.id === sourceId);
  const toIndex = tasks.findIndex((t) => t.id === targetId);
  if (fromIndex === -1 || toIndex === -1) return;

  const [moved] = tasks.splice(fromIndex, 1);
  tasks.splice(toIndex, 0, moved);
  writeStoredTasks(tasks);
}

function moveTaskByOffset(taskId, direction) {
  const tasks = getStoredTasks().map(normalizeTask);
  const idx = tasks.findIndex((t) => t.id === taskId);
  const nextIdx = idx + direction;
  if (idx === -1 || nextIdx < 0 || nextIdx >= tasks.length) return;

  [tasks[idx], tasks[nextIdx]] = [tasks[nextIdx], tasks[idx]];
  writeStoredTasks(tasks);
  loadTasks();
}

/* ==========================================================================
   UI Feedback & Metrics Helpers
   ========================================================================== */

function showValidationError(message) {
  const errorEl = document.getElementById('input-error');
  const wrapper = document.getElementById('input-wrapper');
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  }
  if (wrapper) {
    wrapper.classList.remove('shake');
    void wrapper.offsetWidth;
    wrapper.classList.add('shake');
  }
}

function clearValidationError() {
  const errorEl = document.getElementById('input-error');
  const wrapper = document.getElementById('input-wrapper');
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }
  if (wrapper) {
    wrapper.classList.remove('shake');
  }
}

function showToast(message, onUndo = null) {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = 'toast';

  const msgSpan = document.createElement('span');
  msgSpan.textContent = message;
  toast.appendChild(msgSpan);

  if (typeof onUndo === 'function') {
    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'toast-undo';
    undoBtn.textContent = 'Undo';
    undoBtn.addEventListener('click', () => {
      onUndo();
      toast.remove();
    });
    toast.appendChild(undoBtn);
  }

  container.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}

function updateMetricsAndEmptyState() {
  const tasks = getStoredTasks().map(normalizeTask);
  const total = tasks.length;
  const completed = tasks.filter((t) => t.completed).length;
  const active = total - completed;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = String(val);
  };

  setText('stat-total', total);
  setText('stat-active', active);
  setText('stat-completed', completed);
  setText('stat-percent', `${percent}%`);
  setText('count-all', total);
  setText('count-active', active);
  setText('count-completed', completed);

  const caption = document.getElementById('progress-caption');
  if (caption) {
    if (total === 0) caption.textContent = 'Ready to begin';
    else if (percent === 100) caption.textContent = 'All tasks done!';
    else caption.textContent = `${active} remaining`;
  }

  const ring = document.getElementById('progress-ring-circle');
  if (ring) {
    const circumference = 113.1;
    ring.style.strokeDashoffset = String(circumference - (circumference * percent) / 100);
  }

  const linearFill = document.getElementById('linear-progress-fill');
  if (linearFill) {
    linearFill.style.width = `${percent}%`;
  }

  const list = document.getElementById('task-list');
  const emptyState = document.getElementById('empty-state');
  const emptyTitle = document.getElementById('empty-title');
  const emptySubtitle = document.getElementById('empty-subtitle');
  if (emptyState && list) {
    const visibleCount = list.children.length;
    emptyState.hidden = visibleCount > 0;
    if (visibleCount === 0 && emptyTitle && emptySubtitle) {
      if (total > 0) {
        emptyTitle.textContent = 'No matching tasks';
        emptySubtitle.textContent = 'Try adjusting your active filter or search query.';
      } else {
        emptyTitle.textContent = 'All clear for now';
        emptySubtitle.textContent = 'Add your first task above or click Samples to explore TaskMaster.';
      }
    }
  }
}

function formatDueBadge(dueDate, isCompleted) {
  if (!dueDate) return { label: '', cls: '' };
  const todayStr = new Date().toISOString().slice(0, 10);
  if (!isCompleted && dueDate < todayStr) {
    return { label: `Overdue (${dueDate})`, cls: ' overdue' };
  }
  if (dueDate === todayStr) {
    return { label: 'Due Today', cls: ' today' };
  }
  return { label: dueDate, cls: '' };
}

/* ==========================================================================
   DOM Rendering & Task Interactions
   ========================================================================== */

function matchesFilters(task) {
  if (state.filterStatus === 'active' && task.completed) return false;
  if (state.filterStatus === 'completed' && !task.completed) return false;
  if (state.filterPriority !== 'all' && task.priority !== state.filterPriority) return false;
  if (state.filterCategory !== 'all' && task.category !== state.filterCategory) return false;
  if (state.searchQuery) {
    const q = state.searchQuery.toLowerCase();
    const haystack = `${task.text} ${task.category} ${task.priority}`.toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  return true;
}

/**
 * Adds a task item to #task-list.
 * @param {string|Object} taskInput
 * @returns {HTMLLIElement|null}
 */
export function addTaskToDOM(taskInput) {
  const taskList = document.getElementById('task-list');
  if (!taskList) return null;

  const task = normalizeTask(taskInput);
  if (!task.text) return null;

  const li = document.createElement('li');
  li.className = `task-item${task.completed ? ' completed' : ''}`;
  li.dataset.id = task.id;
  li.dataset.priority = task.priority;
  li.draggable = true;

  const checkboxBtn = document.createElement('button');
  checkboxBtn.type = 'button';
  checkboxBtn.className = 'task-checkbox';
  checkboxBtn.setAttribute('aria-label', task.completed ? 'Mark task active' : 'Mark task completed');
  checkboxBtn.innerHTML = task.completed
    ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
    : '';
  checkboxBtn.addEventListener('click', () => {
    const nextCompleted = !li.classList.contains('completed');
    li.classList.toggle('completed', nextCompleted);
    checkboxBtn.setAttribute('aria-label', nextCompleted ? 'Mark task active' : 'Mark task completed');
    checkboxBtn.innerHTML = nextCompleted
      ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
      : '';
    updateTaskInLocalStorage(task.id, { completed: nextCompleted });
    task.completed = nextCompleted;
    if (!matchesFilters(task)) {
      li.remove();
    }
    updateMetricsAndEmptyState();
  });

  const content = document.createElement('div');
  content.className = 'task-content';

  const textSpan = document.createElement('span');
  textSpan.className = 'task-text';
  textSpan.textContent = task.text;

  const beginInlineEdit = () => {
    if (content.querySelector('.task-edit-input')) return;
    const editInput = document.createElement('input');
    editInput.type = 'text';
    editInput.className = 'task-edit-input';
    editInput.value = task.text;
    editInput.maxLength = 160;

    const commitEdit = () => {
      const nextText = editInput.value.trim();
      if (nextText) {
        task.text = nextText;
        textSpan.textContent = nextText;
        updateTaskInLocalStorage(task.id, { text: nextText });
        showToast('Task updated');
      }
      editInput.replaceWith(textSpan);
    };

    editInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commitEdit();
      else if (e.key === 'Escape') editInput.replaceWith(textSpan);
    });
    editInput.addEventListener('blur', commitEdit);

    textSpan.replaceWith(editInput);
    editInput.focus();
    editInput.select();
  };

  textSpan.addEventListener('dblclick', beginInlineEdit);
  content.appendChild(textSpan);

  const metaRow = document.createElement('div');
  metaRow.className = 'task-meta';

  const priorityBadge = document.createElement('span');
  priorityBadge.className = `badge badge-priority-${task.priority}`;
  priorityBadge.textContent = task.priority.charAt(0).toUpperCase() + task.priority.slice(1);
  metaRow.appendChild(priorityBadge);

  if (task.category) {
    const catBadge = document.createElement('span');
    catBadge.className = 'badge badge-category';
    catBadge.textContent = task.category;
    metaRow.appendChild(catBadge);
  }

  if (task.dueDate) {
    const dueInfo = formatDueBadge(task.dueDate, task.completed);
    const dueBadge = document.createElement('span');
    dueBadge.className = `badge badge-due${dueInfo.cls}`;
    dueBadge.textContent = dueInfo.label;
    metaRow.appendChild(dueBadge);
  }

  content.appendChild(metaRow);

  const actions = document.createElement('div');
  actions.className = 'task-actions';

  const moveUpBtn = document.createElement('button');
  moveUpBtn.type = 'button';
  moveUpBtn.className = 'row-icon-btn';
  moveUpBtn.title = 'Move up';
  moveUpBtn.setAttribute('aria-label', 'Move task up');
  moveUpBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m18 15-6-6-6 6"/></svg>';
  moveUpBtn.addEventListener('click', () => moveTaskByOffset(task.id, -1));

  const moveDownBtn = document.createElement('button');
  moveDownBtn.type = 'button';
  moveDownBtn.className = 'row-icon-btn';
  moveDownBtn.title = 'Move down';
  moveDownBtn.setAttribute('aria-label', 'Move task down');
  moveDownBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>';
  moveDownBtn.addEventListener('click', () => moveTaskByOffset(task.id, 1));

  const editBtn = document.createElement('button');
  editBtn.type = 'button';
  editBtn.className = 'row-icon-btn';
  editBtn.title = 'Edit task';
  editBtn.setAttribute('aria-label', 'Edit task');
  editBtn.innerHTML =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/></svg>';
  editBtn.addEventListener('click', beginInlineEdit);

  const deleteBtn = document.createElement('button');
  deleteBtn.type = 'button';
  deleteBtn.className = 'delete-btn';
  deleteBtn.textContent = 'Delete';
  deleteBtn.addEventListener('click', () => {
    const snapshot = { ...task };
    li.remove();
    removeTaskFromLocalStorage(snapshot);
    updateMetricsAndEmptyState();
    showToast(`Removed "${snapshot.text}"`, () => {
      saveTaskToLocalStorage(snapshot);
      loadTasks();
    });
  });

  actions.append(moveUpBtn, moveDownBtn, editBtn, deleteBtn);

  li.addEventListener('dragstart', () => {
    state.draggedTaskId = task.id;
    li.classList.add('dragging');
  });
  li.addEventListener('dragend', () => {
    state.draggedTaskId = null;
    li.classList.remove('dragging');
    taskList.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
  });
  li.addEventListener('dragover', (e) => {
    e.preventDefault();
    if (state.draggedTaskId && state.draggedTaskId !== task.id) {
      li.classList.add('drag-over');
    }
  });
  li.addEventListener('dragleave', () => {
    li.classList.remove('drag-over');
  });
  li.addEventListener('drop', (e) => {
    e.preventDefault();
    li.classList.remove('drag-over');
    if (state.draggedTaskId && state.draggedTaskId !== task.id) {
      reorderTasksInLocalStorage(state.draggedTaskId, task.id);
      loadTasks();
    }
  });

  li.append(checkboxBtn, content, actions);
  taskList.appendChild(li);
  updateMetricsAndEmptyState();
  return li;
}

/**
 * Loads tasks from localStorage and renders matching items into #task-list.
 */
export function loadTasks() {
  const taskList = document.getElementById('task-list');
  if (taskList) {
    taskList.innerHTML = '';
  }

  const tasks = getStoredTasks().map(normalizeTask);
  tasks.forEach((task) => {
    if (matchesFilters(task)) {
      addTaskToDOM(task);
    }
  });

  updateMetricsAndEmptyState();
}

export function handleAddTask() {
  const taskInput = document.getElementById('task-input');
  if (!taskInput) return null;

  const text = taskInput.value.trim();
  if (!text) {
    showValidationError('Please enter a task description before adding.');
    taskInput.focus();
    return null;
  }

  clearValidationError();

  const priorityEl = document.getElementById('task-priority');
  const categoryEl = document.getElementById('task-category');
  const dueEl = document.getElementById('task-due');

  const newTask = normalizeTask({
    text,
    priority: priorityEl ? priorityEl.value : 'medium',
    category: categoryEl ? categoryEl.value : 'General',
    dueDate: dueEl ? dueEl.value : '',
  });

  const saved = saveTaskToLocalStorage(newTask);
  if (matchesFilters(saved)) {
    addTaskToDOM(saved);
  } else {
    updateMetricsAndEmptyState();
  }

  taskInput.value = '';
  if (dueEl) dueEl.value = '';
  taskInput.focus();
  showToast('Task added');
  return saved;
}

/* ==========================================================================
   Theme, Auth View Switching & Header Polish
   ========================================================================== */

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Ignore storage restriction errors
  }
}

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function updateUserHeader() {
  const user = getCurrentUser();
  const avatarEl = document.getElementById('user-avatar');
  const nameEl = document.getElementById('user-name');
  const emailEl = document.getElementById('user-email');
  const dateLabel = document.getElementById('current-date-label');

  if (user) {
    const initials = user.name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part[0].toUpperCase())
      .join('');
    if (avatarEl) avatarEl.textContent = initials || 'U';
    if (nameEl) nameEl.textContent = user.name;
    if (emailEl) emailEl.textContent = user.email;
  }

  if (dateLabel) {
    const formatted = new Date().toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
    const firstName = user?.name ? `, ${user.name.split(/\s+/)[0]}` : '';
    dateLabel.textContent = `${getTimeGreeting()}${firstName} • ${formatted}`;
  }
}

/**
 * Toggles visibility between #auth-view and #workspace-view based on active session.
 */
export function syncAuthUI() {
  const authView = document.getElementById('auth-view');
  const workspaceView = document.getElementById('workspace-view');
  if (!authView || !workspaceView) return;

  const user = getCurrentUser();
  if (user) {
    authView.hidden = true;
    workspaceView.hidden = false;
    updateUserHeader();
    loadTasks();
  } else {
    workspaceView.hidden = true;
    authView.hidden = false;
  }
}

function setAuthMode(mode) {
  state.authMode = mode;
  const isRegister = mode === 'register';

  const nameGroup = document.getElementById('auth-name-group');
  const strengthWrap = document.getElementById('password-strength');
  const submitBtn = document.getElementById('auth-submit-btn');
  const passwordInput = document.getElementById('auth-password');
  const authError = document.getElementById('auth-error');

  if (nameGroup) nameGroup.hidden = !isRegister;
  if (strengthWrap) strengthWrap.hidden = !isRegister || !(passwordInput && passwordInput.value);
  if (authError) authError.hidden = true;

  if (passwordInput) {
    passwordInput.setAttribute('autocomplete', isRegister ? 'new-password' : 'current-password');
  }

  if (submitBtn) {
    const span = submitBtn.querySelector('span');
    if (span) span.textContent = isRegister ? 'Create Account' : 'Sign In to Workspace';
  }

  document.querySelectorAll('.auth-tab').forEach((tab) => {
    const active = tab.dataset.authMode === mode;
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
}

function showAuthError(message) {
  const errorEl = document.getElementById('auth-error');
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  }
}

async function seedDemoTasksIfEmpty() {
  if (getStoredTasks().length > 0) return;
  const session = getSession();
  if (session?.token && canUseBackendApi()) {
    try {
      const resp = await fetch('/api/tasks', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      if (resp.ok) {
        const data = await resp.json();
        if (Array.isArray(data.tasks) && data.tasks.length > 0) {
          writeStoredTasks(data.tasks);
          return;
        }
      }
    } catch {
      // Fall through to local seed
    }
  }
  [
    { text: 'Verify Jest unit tests (UC-001 to UC-004)', priority: 'high', category: 'Testing', completed: true },
    { text: 'Review authenticated TaskMaster UI flow', priority: 'medium', category: 'Work', completed: false },
  ].forEach((t) => saveTaskToLocalStorage(t));
}

/**
 * Attaches all application and authentication event listeners safely.
 */
export function setupEventListeners() {
  // Auth mode tabs
  document.querySelectorAll('.auth-tab').forEach((tab) => {
    if (tab.dataset.listenerAttached) return;
    tab.dataset.listenerAttached = 'true';
    tab.addEventListener('click', () => {
      setAuthMode(tab.dataset.authMode || 'login');
    });
  });

  // Password visibility toggle
  const togglePwdBtn = document.getElementById('toggle-password-btn');
  const authPassword = document.getElementById('auth-password');
  if (togglePwdBtn && authPassword && !togglePwdBtn.dataset.listenerAttached) {
    togglePwdBtn.dataset.listenerAttached = 'true';
    togglePwdBtn.addEventListener('click', () => {
      const isHidden = authPassword.type === 'password';
      authPassword.type = isHidden ? 'text' : 'password';
      togglePwdBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password');
    });
  }

  // Password strength meter
  if (authPassword && !authPassword.dataset.strengthAttached) {
    authPassword.dataset.strengthAttached = 'true';
    authPassword.addEventListener('input', () => {
      const strengthWrap = document.getElementById('password-strength');
      const strengthFill = document.getElementById('strength-fill');
      const strengthLabel = document.getElementById('strength-label');
      if (!strengthWrap || !strengthFill || !strengthLabel) return;

      if (state.authMode !== 'register' || !authPassword.value) {
        strengthWrap.hidden = true;
        return;
      }

      const info = getPasswordStrength(authPassword.value);
      strengthWrap.hidden = false;
      strengthFill.style.width = info.width;
      strengthFill.style.backgroundColor = info.color;
      strengthLabel.textContent = info.label;
    });
  }

  // Auth form submission
  const authForm = document.getElementById('auth-form');
  if (authForm && !authForm.dataset.listenerAttached) {
    authForm.dataset.listenerAttached = 'true';
    authForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const nameVal = document.getElementById('auth-name')?.value || '';
      const emailVal = document.getElementById('auth-email')?.value || '';
      const passwordVal = document.getElementById('auth-password')?.value || '';

      try {
        if (state.authMode === 'register') {
          await registerUser({ name: nameVal, email: emailVal, password: passwordVal });
          showToast('Account created! Welcome to TaskMaster.');
        } else {
          await loginUser({ email: emailVal, password: passwordVal });
          showToast('Signed in successfully');
        }
        authForm.reset();
        syncAuthUI();
      } catch (err) {
        showAuthError(err.message || 'Authentication failed.');
      }
    });
  }

  // Quick Demo Login
  const demoBtn = document.getElementById('demo-login-btn');
  if (demoBtn && !demoBtn.dataset.listenerAttached) {
    demoBtn.dataset.listenerAttached = 'true';
    demoBtn.addEventListener('click', async () => {
      try {
        await loginUser({ email: 'demo@taskmaster.app', password: 'Demo@123' });
        await seedDemoTasksIfEmpty();
        syncAuthUI();
        showToast('Signed in as Demo User');
      } catch (err) {
        showAuthError(err.message || 'Demo login failed.');
      }
    });
  }

  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn && !logoutBtn.dataset.listenerAttached) {
    logoutBtn.dataset.listenerAttached = 'true';
    logoutBtn.addEventListener('click', () => {
      logoutUser();
      showToast('Signed out');
    });
  }

  // Core Task Inputs
  const addButton = document.getElementById('add-task');
  const taskInput = document.getElementById('task-input');

  if (addButton && !addButton.dataset.listenerAttached) {
    addButton.dataset.listenerAttached = 'true';
    addButton.addEventListener('click', handleAddTask);
  }

  if (taskInput && !taskInput.dataset.listenerAttached) {
    taskInput.dataset.listenerAttached = 'true';
    taskInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleAddTask();
      }
    });
    taskInput.addEventListener('input', () => {
      if (taskInput.value.trim()) clearValidationError();
    });
  }

  // Filter tabs
  document.querySelectorAll('.filter-tab').forEach((tab) => {
    if (tab.dataset.listenerAttached) return;
    tab.dataset.listenerAttached = 'true';
    tab.addEventListener('click', () => {
      document.querySelectorAll('.filter-tab').forEach((t) => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      state.filterStatus = tab.dataset.filter || 'all';
      loadTasks();
    });
  });

  // Search, Priority & Category filters
  const searchInput = document.getElementById('search-tasks');
  if (searchInput && !searchInput.dataset.listenerAttached) {
    searchInput.dataset.listenerAttached = 'true';
    searchInput.addEventListener('input', (e) => {
      state.searchQuery = e.target.value.trim();
      loadTasks();
    });
  }

  const priorityFilter = document.getElementById('filter-priority');
  if (priorityFilter && !priorityFilter.dataset.listenerAttached) {
    priorityFilter.dataset.listenerAttached = 'true';
    priorityFilter.addEventListener('change', (e) => {
      state.filterPriority = e.target.value;
      loadTasks();
    });
  }

  const categoryFilter = document.getElementById('filter-category');
  if (categoryFilter && !categoryFilter.dataset.listenerAttached) {
    categoryFilter.dataset.listenerAttached = 'true';
    categoryFilter.addEventListener('change', (e) => {
      state.filterCategory = e.target.value;
      loadTasks();
    });
  }

  // Clear Completed
  const clearCompletedBtn = document.getElementById('clear-completed-btn');
  if (clearCompletedBtn && !clearCompletedBtn.dataset.listenerAttached) {
    clearCompletedBtn.dataset.listenerAttached = 'true';
    clearCompletedBtn.addEventListener('click', () => {
      const tasks = getStoredTasks().map(normalizeTask);
      const remaining = tasks.filter((t) => !t.completed);
      const removedCount = tasks.length - remaining.length;
      if (removedCount === 0) {
        showToast('No completed tasks to clear');
        return;
      }
      writeStoredTasks(remaining);
      loadTasks();
      showToast(`Cleared ${removedCount} completed task${removedCount > 1 ? 's' : ''}`);
    });
  }

  // Sample Tasks loader
  const sampleBtn = document.getElementById('load-samples-btn');
  if (sampleBtn && !sampleBtn.dataset.listenerAttached) {
    sampleBtn.dataset.listenerAttached = 'true';
    sampleBtn.addEventListener('click', () => {
      const samples = [
        { text: 'Review Jest unit test assertions (UC-001 to UC-004)', priority: 'high', category: 'Testing' },
        { text: 'Run Selenium end-to-end verification suite', priority: 'medium', category: 'Study' },
        { text: 'Be Awesome!', priority: 'low', category: 'Personal' },
      ];
      samples.forEach((s) => saveTaskToLocalStorage(s));
      loadTasks();
      showToast('Loaded sample tasks');
    });
  }

  // Export JSON
  const exportBtn = document.getElementById('export-tasks-btn');
  if (exportBtn && !exportBtn.dataset.listenerAttached) {
    exportBtn.dataset.listenerAttached = 'true';
    exportBtn.addEventListener('click', () => {
      const tasks = getStoredTasks().map(normalizeTask);
      const blob = new Blob([JSON.stringify(tasks, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'taskmaster-tasks.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      showToast('Exported tasks to JSON');
    });
  }

  // Theme Toggles (shared across Auth & Workspace headers)
  const savedTheme = (() => {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  })();
  if (savedTheme === 'dark' || savedTheme === 'light') {
    applyTheme(savedTheme);
  }

  document.querySelectorAll('.theme-toggle-btn').forEach((btn) => {
    if (btn.dataset.listenerAttached) return;
    btn.dataset.listenerAttached = 'true';
    btn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme') || 'light';
      applyTheme(current === 'light' ? 'dark' : 'light');
    });
  });

  // QA & Specs Modal
  const openModalBtn = document.getElementById('open-qa-modal');
  const closeModalBtn = document.getElementById('close-qa-modal');
  const modal = document.getElementById('qa-modal');
  if (openModalBtn && modal && !openModalBtn.dataset.listenerAttached) {
    openModalBtn.dataset.listenerAttached = 'true';
    openModalBtn.addEventListener('click', () => {
      modal.hidden = false;
    });
  }
  if (closeModalBtn && modal && !closeModalBtn.dataset.listenerAttached) {
    closeModalBtn.dataset.listenerAttached = 'true';
    closeModalBtn.addEventListener('click', () => {
      modal.hidden = true;
    });
  }
  if (modal && !modal.dataset.listenerAttached) {
    modal.dataset.listenerAttached = 'true';
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.hidden = true;
    });
  }

  // Keyboard shortcuts ('/' search, 'n' new task)
  if (!document.body.dataset.shortcutsAttached) {
    document.body.dataset.shortcutsAttached = 'true';
    document.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (!getCurrentUser()) return;

      if (e.key === '/' && searchInput) {
        e.preventDefault();
        searchInput.focus();
      } else if (e.key.toLowerCase() === 'n' && taskInput) {
        e.preventDefault();
        taskInput.focus();
      }
    });
  }

  updateUserHeader();
}

// Browser bootstrap
if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    setupEventListeners();
    syncAuthUI();
    if (!document.getElementById('auth-view')) {
      loadTasks();
    }
  });
}
