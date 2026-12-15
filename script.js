/**
 * TaskMaster To-Do List Application (v1.1)
 * Architecture: User Interface (Auth + Workspace) -> Application -> Scoped browser localStorage
 */

const THEME_KEY = 'taskmaster-theme';
const USERS_KEY = 'taskmaster-users';
const SESSION_KEY = 'taskmaster-session';
const TASKS_KEY_PREFIX = 'taskmaster-tasks:';
const TASK_CATEGORIES = new Set(['General', 'Work', 'Study', 'Personal', 'Testing']);
const TASK_PRIORITIES = new Set(['low', 'medium', 'high']);

let currentUser = null;
let taskCache = [];

const state = {
  authMode: 'login',
  filterStatus: 'all',
  filterPriority: 'all',
  filterCategory: 'all',
  searchQuery: '',
  draggedTaskId: null,
};

/* ==========================================================================
   Local Storage & Cryptography Helpers
   ========================================================================== */

function readStorageJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorageJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function generateId(prefix = 'task') {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${prefix}_${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function randomHex(byteLength = 16) {
  const bytes = new Uint8Array(byteLength);
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < byteLength; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function encodeUtf8(str) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(str);
  }
  const encoded = unescape(encodeURIComponent(str));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    bytes[i] = encoded.charCodeAt(i);
  }
  return bytes;
}

function sha256Bytes(messageBytes) {
  const k = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = messageBytes.length * 8;
  const paddedLen = Math.ceil((messageBytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(messageBytes);
  padded[messageBytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));

  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i += 1) {
      w[i] = view.getUint32(offset + i * 4, false);
    }
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }

    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i += 1) {
      const s1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + s1 + ch + k[i] + w[i]) >>> 0;
      const s0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (s0 + maj) >>> 0;

      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    h[0] = (h[0] + a) >>> 0;
    h[1] = (h[1] + b) >>> 0;
    h[2] = (h[2] + c) >>> 0;
    h[3] = (h[3] + d) >>> 0;
    h[4] = (h[4] + e) >>> 0;
    h[5] = (h[5] + f) >>> 0;
    h[6] = (h[6] + g) >>> 0;
    h[7] = (h[7] + hh) >>> 0;
  }

  return h.map((val) => val.toString(16).padStart(8, '0')).join('');
}

function timingSafeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function derivePbkdf2Hex(password, saltHex, iterations) {
  const keyMaterial = await globalThis.crypto.subtle.importKey(
    'raw',
    encodeUtf8(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await globalThis.crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: hexToBytes(saltHex),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  );
  return bytesToHex(derivedBits);
}

function deriveIteratedSha256Hex(password, saltHex, iterations) {
  let digest = sha256Bytes(encodeUtf8(`${saltHex}:${password}`));
  for (let i = 1; i < iterations; i += 1) {
    digest = sha256Bytes(encodeUtf8(`${saltHex}:${digest}`));
  }
  return digest;
}

async function hashPassword(password) {
  const saltHex = randomHex(16);
  if (typeof globalThis.crypto?.subtle?.importKey === 'function' &&
      typeof globalThis.crypto?.subtle?.deriveBits === 'function') {
    const iterations = 100000;
    const derivedHex = await derivePbkdf2Hex(password, saltHex, iterations);
    return `pbkdf2$${iterations}$${saltHex}$${derivedHex}`;
  }
  const iterations = 1000;
  const derivedHex = deriveIteratedSha256Hex(password, saltHex, iterations);
  return `sha256$${iterations}$${saltHex}$${derivedHex}`;
}

async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || password.length > 1024) return false;
  const [algorithm, iterStr, saltHex, expectedHex] = String(storedHash || '').split('$');
  const iterations = Number(iterStr);
  if (!Number.isInteger(iterations) || iterations < 1 ||
      !/^[0-9a-f]{32}$/i.test(saltHex || '') || !/^[0-9a-f]{64}$/i.test(expectedHex || '')) {
    return false;
  }

  if (algorithm === 'pbkdf2') {
    if (typeof globalThis.crypto?.subtle?.importKey !== 'function') return false;
    const actualHex = await derivePbkdf2Hex(password, saltHex, iterations);
    return timingSafeEqualHex(actualHex, expectedHex);
  }

  if (algorithm === 'sha256') {
    const actualHex = deriveIteratedSha256Hex(password, saltHex, iterations);
    return timingSafeEqualHex(actualHex, expectedHex);
  }

  return false;
}

/* ==========================================================================
   Session & Authentication Layer (localStorage)
   ========================================================================== */

function getStoredUsers() {
  const users = readStorageJson(USERS_KEY, []);
  return Array.isArray(users) ? users : [];
}

function saveStoredUsers(users) {
  writeStorageJson(USERS_KEY, users);
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

function saveActiveSession(userId) {
  writeStorageJson(SESSION_KEY, { userId });
}

function clearActiveSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore storage restriction errors
  }
}

function resetFilterControls() {
  state.filterStatus = 'all';
  state.filterPriority = 'all';
  state.filterCategory = 'all';
  state.searchQuery = '';

  const searchInput = document.getElementById('search-tasks');
  if (searchInput) searchInput.value = '';
  const priorityFilter = document.getElementById('filter-priority');
  if (priorityFilter) priorityFilter.value = 'all';
  const categoryFilter = document.getElementById('filter-category');
  if (categoryFilter) categoryFilter.value = 'all';
  document.querySelectorAll('.filter-tab').forEach((tab) => {
    const active = tab.dataset.filter === 'all';
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
  });
}

/**
 * Returns the currently signed-in user object, or null.
 * @returns {Object|null}
 */
export function getCurrentUser() {
  return currentUser;
}

/**
 * Registers a persistent account in localStorage.
 * @param {{ name: string, email: string, password: string }} credentials
 * @returns {Promise<{ status: string, user: Object }>}
 */
export async function registerUser({ name, email, password }) {
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (cleanName.length < 2) {
    throw new Error('Name must be at least 2 characters.');
  }
  if (cleanName.length > 120) {
    throw new Error('Name must be 120 characters or fewer.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 320) {
    throw new Error('Please enter a valid email address.');
  }
  if (cleanPassword.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  if (cleanPassword.length > 1024) {
    throw new Error('Password must be 1024 characters or fewer.');
  }

  const users = getStoredUsers();
  if (users.some((u) => u.email === cleanEmail)) {
    throw new Error('An account with this email already exists.');
  }

  const passwordHash = await hashPassword(cleanPassword);
  const newUser = {
    id: generateId('user'),
    name: cleanName,
    email: cleanEmail,
    passwordHash,
    createdAt: new Date().toISOString(),
  };

  users.push(newUser);
  saveStoredUsers(users);
  writeTasksForUser(newUser.id, []);
  saveActiveSession(newUser.id);

  currentUser = sanitizeUser(newUser);
  taskCache = [];
  resetFilterControls();

  return { status: 'success', user: currentUser };
}

/**
 * Authenticates an existing account stored in localStorage.
 * @param {{ email: string, password: string }} credentials
 * @returns {Promise<{ status: string, user: Object }>}
 */
export async function loginUser({ email, password }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPassword = String(password || '');

  if (!cleanEmail || !cleanPassword) {
    throw new Error('Please enter both email and password.');
  }

  const users = getStoredUsers();
  const matched = users.find((u) => u.email === cleanEmail);
  if (!matched || !(await verifyPassword(cleanPassword, matched.passwordHash))) {
    throw new Error('Invalid email or password.');
  }

  saveActiveSession(matched.id);
  currentUser = sanitizeUser(matched);
  taskCache = readTasksForUser(currentUser.id);
  resetFilterControls();

  return { status: 'success', user: currentUser };
}

/**
 * Signs out the current user and clears the active session.
 */
export async function logoutUser() {
  clearActiveSession();
  currentUser = null;
  taskCache = [];
  resetFilterControls();
  syncAuthUI();
}

/**
 * Restores an existing session from localStorage without auto-login.
 * @returns {Object|null}
 */
export function restoreSession() {
  const session = readStorageJson(SESSION_KEY, null);
  if (!session || typeof session.userId !== 'string') {
    currentUser = null;
    taskCache = [];
    return null;
  }

  const users = getStoredUsers();
  const matched = users.find((u) => u.id === session.userId);
  if (!matched) {
    clearActiveSession();
    currentUser = null;
    taskCache = [];
    return null;
  }

  currentUser = sanitizeUser(matched);
  taskCache = readTasksForUser(currentUser.id);
  return currentUser;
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
   localStorage Task Persistence Layer
   ========================================================================== */

function getTasksStorageKey(userId) {
  return `${TASKS_KEY_PREFIX}${userId}`;
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function normalizeTask(taskInput) {
  if (typeof taskInput === 'string') {
    return {
      id: generateId('task'),
      text: taskInput.trim(),
      completed: false,
      priority: 'medium',
      category: 'General',
      dueDate: '',
      createdAt: new Date().toISOString(),
    };
  }
  const priority = TASK_PRIORITIES.has(taskInput.priority) ? taskInput.priority : 'medium';
  const category = TASK_CATEGORIES.has(taskInput.category) ? taskInput.category : 'General';
  const rawDue = taskInput.dueDate ? String(taskInput.dueDate) : '';
  const dueDate = rawDue && isValidDate(rawDue) ? rawDue : '';
  return {
    id: taskInput.id || generateId('task'),
    text: String(taskInput.text || '').trim(),
    completed: Boolean(taskInput.completed),
    priority,
    category,
    dueDate,
    createdAt: taskInput.createdAt || new Date().toISOString(),
  };
}

function readTasksForUser(userId) {
  if (!userId) return [];
  const stored = readStorageJson(getTasksStorageKey(userId), []);
  if (!Array.isArray(stored)) return [];
  return stored.map(normalizeTask).filter((task) => Boolean(task.text));
}

function writeTasksForUser(userId, tasks) {
  if (!userId) return;
  writeStorageJson(getTasksStorageKey(userId), tasks.map(normalizeTask));
}

export function getTasks() {
  if (!currentUser) return [];
  return taskCache;
}

function validateTaskChanges(input, previous = {}) {
  const hasText = Object.prototype.hasOwnProperty.call(input, 'text') ||
    Object.prototype.hasOwnProperty.call(input, 'task');
  const text = hasText ? String(input.text ?? input.task ?? '').trim() : previous.text;
  if (!text) throw new Error('Task text is required.');
  if (text.length > 160) throw new Error('Task text must be 160 characters or fewer.');

  const completed = Object.prototype.hasOwnProperty.call(input, 'completed')
    ? input.completed
    : previous.completed ?? false;
  if (typeof completed !== 'boolean') throw new Error('completed must be a boolean.');

  const priority = input.priority === undefined ? previous.priority || 'medium' : String(input.priority);
  if (!TASK_PRIORITIES.has(priority)) throw new Error('Invalid task priority.');

  const category = input.category === undefined ? previous.category || 'General' : String(input.category);
  if (!TASK_CATEGORIES.has(category)) throw new Error('Invalid task category.');

  const dueDate = input.dueDate === undefined ? previous.dueDate || '' : String(input.dueDate || '');
  if (dueDate && !isValidDate(dueDate)) throw new Error('Due date must be a valid YYYY-MM-DD date.');

  return { text, completed, priority, category, dueDate };
}

function createTask(taskInput, insertIndex = null) {
  if (!currentUser) {
    throw new Error('Please sign in to manage tasks.');
  }
  const validated = validateTaskChanges(taskInput);
  const newTask = normalizeTask({
    id: taskInput.id || generateId('task'),
    createdAt: taskInput.createdAt || new Date().toISOString(),
    ...validated,
  });

  const tasks = readTasksForUser(currentUser.id);
  if (typeof insertIndex === 'number' && insertIndex >= 0 && insertIndex <= tasks.length) {
    tasks.splice(insertIndex, 0, newTask);
  } else {
    tasks.push(newTask);
  }
  writeTasksForUser(currentUser.id, tasks);
  taskCache = tasks;
  loadTasks();
  return newTask;
}

function updateTask(id, changes) {
  if (!currentUser) {
    throw new Error('Please sign in to manage tasks.');
  }
  const tasks = readTasksForUser(currentUser.id);
  const index = tasks.findIndex((task) => task.id === id);
  if (index < 0) {
    throw new Error('Task not found.');
  }

  const validated = validateTaskChanges(changes, tasks[index]);
  const updated = normalizeTask({ ...tasks[index], ...validated });
  tasks[index] = updated;
  writeTasksForUser(currentUser.id, tasks);
  taskCache = tasks;
  loadTasks();
  return updated;
}

function deleteTask(id) {
  if (!currentUser) {
    throw new Error('Please sign in to manage tasks.');
  }
  const tasks = readTasksForUser(currentUser.id);
  const index = tasks.findIndex((task) => task.id === id);
  if (index < 0) return -1;

  tasks.splice(index, 1);
  writeTasksForUser(currentUser.id, tasks);
  taskCache = tasks;
  loadTasks();
  return index;
}

function replaceTaskOrder(orderedTasks) {
  if (!currentUser) {
    throw new Error('Please sign in to manage tasks.');
  }
  const normalized = orderedTasks.map(normalizeTask);
  writeTasksForUser(currentUser.id, normalized);
  taskCache = normalized;
  loadTasks();
}

function moveTaskByOffset(taskId, direction) {
  const tasks = [...getTasks()];
  const index = tasks.findIndex((task) => task.id === taskId);
  const nextIndex = index + direction;
  if (index < 0 || nextIndex < 0 || nextIndex >= tasks.length) return;
  [tasks[index], tasks[nextIndex]] = [tasks[nextIndex], tasks[index]];
  replaceTaskOrder(tasks);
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
  const tasks = getTasks().map(normalizeTask);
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
        emptySubtitle.textContent = 'Add your first task above to get started.';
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
    try {
      updateTask(task.id, { completed: nextCompleted });
    } catch (error) {
      showToast(error.message || 'Could not update task.');
    }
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

    let editFinished = false;
    const commitEdit = () => {
      if (editFinished) return;
      editFinished = true;
      const nextText = editInput.value.trim();
      if (nextText && nextText !== task.text) {
        try {
          updateTask(task.id, { text: nextText });
          showToast('Task updated');
        } catch (error) {
          showToast(error.message || 'Could not update task.');
          loadTasks();
        }
      } else {
        editInput.replaceWith(textSpan);
      }
    };

    editInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commitEdit();
      else if (e.key === 'Escape') {
        editFinished = true;
        editInput.replaceWith(textSpan);
      }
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
    const ownerId = currentUser?.id;
    const snapshot = { ...task };
    try {
      const removedIndex = deleteTask(snapshot.id);
      showToast(`Removed "${snapshot.text}"`, () => {
        if (!currentUser || currentUser.id !== ownerId) return;
        try {
          createTask(snapshot, removedIndex);
        } catch (error) {
          showToast(error.message || 'Could not restore task.');
        }
      });
    } catch (error) {
      showToast(error.message || 'Could not delete task.');
    }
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
      const tasks = [...getTasks()];
      const sourceIndex = tasks.findIndex((item) => item.id === state.draggedTaskId);
      const targetIndex = tasks.findIndex((item) => item.id === task.id);
      if (sourceIndex < 0 || targetIndex < 0) return;
      const [moved] = tasks.splice(sourceIndex, 1);
      tasks.splice(targetIndex, 0, moved);
      try {
        replaceTaskOrder(tasks);
      } catch (error) {
        showToast(error.message || 'Could not reorder tasks.');
      }
    }
  });

  li.append(checkboxBtn, content, actions);
  taskList.appendChild(li);
  updateMetricsAndEmptyState();
  return li;
}

/**
 * Loads the signed-in user's tasks from browser localStorage and renders them.
 */
export function loadTasks() {
  const taskList = document.getElementById('task-list');
  if (taskList) {
    taskList.innerHTML = '';
  }

  taskCache = currentUser ? readTasksForUser(currentUser.id) : [];

  const tasks = getTasks().map(normalizeTask);
  tasks.forEach((task) => {
    if (matchesFilters(task)) {
      addTaskToDOM(task);
    }
  });

  updateMetricsAndEmptyState();
}

export async function handleAddTask() {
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

  const newTask = {
    text,
    priority: priorityEl ? priorityEl.value : 'medium',
    category: categoryEl ? categoryEl.value : 'General',
    dueDate: dueEl ? dueEl.value : '',
  };
  try {
    const saved = createTask(newTask);
    taskInput.value = '';
    if (dueEl) dueEl.value = '';
    taskInput.focus();
    showToast('Task added');
    return saved;
  } catch (error) {
    showToast(error.message || 'Could not add task.');
    return null;
  }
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
  const nameInput = document.getElementById('auth-name');
  const authError = document.getElementById('auth-error');

  if (nameGroup) nameGroup.hidden = !isRegister;
  if (nameInput) nameInput.required = isRegister;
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
      const authError = document.getElementById('auth-error');
      const strengthWrap = document.getElementById('password-strength');

      try {
        if (state.authMode === 'register') {
          await registerUser({ name: nameVal, email: emailVal, password: passwordVal });
          showToast('Account created! Welcome to TaskMaster.');
        } else {
          await loginUser({ email: emailVal, password: passwordVal });
          showToast('Signed in successfully');
        }
        if (authError) authError.hidden = true;
        if (strengthWrap) strengthWrap.hidden = true;
        authForm.reset();
        syncAuthUI();
      } catch (err) {
        showAuthError(err.message || 'Authentication failed.');
      }
    });
  }

  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn && !logoutBtn.dataset.listenerAttached) {
    logoutBtn.dataset.listenerAttached = 'true';
    logoutBtn.addEventListener('click', async () => {
      try {
        await logoutUser();
        showToast('Signed out');
      } catch (error) {
        showToast(error.message || 'Could not sign out. Please try again.');
      }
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
      if (!currentUser) return;
      const tasks = readTasksForUser(currentUser.id);
      const remaining = tasks.filter((task) => !task.completed);
      const clearedCount = tasks.length - remaining.length;
      if (clearedCount === 0) {
        showToast('No completed tasks to clear');
        return;
      }
      writeTasksForUser(currentUser.id, remaining);
      taskCache = remaining;
      loadTasks();
      showToast(`Cleared ${clearedCount} completed task${clearedCount === 1 ? '' : 's'}`);
    });
  }

  // Export JSON
  const exportBtn = document.getElementById('export-tasks-btn');
  if (exportBtn && !exportBtn.dataset.listenerAttached) {
    exportBtn.dataset.listenerAttached = 'true';
    exportBtn.addEventListener('click', () => {
      const tasks = getTasks().map(normalizeTask);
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
    restoreSession();
    syncAuthUI();
  });
}
