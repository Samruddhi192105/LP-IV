/**
 * @jest-environment jsdom
 */
import {
  loadTasks,
  addTaskToDOM,
  getTasks,
  handleAddTask,
  registerUser,
  loginUser,
  logoutUser,
  restoreSession,
  getCurrentUser,
  syncAuthUI,
  setupEventListeners,
} from '../../script.js';

describe('TaskMaster UI, local auth, and localStorage persistence unit tests', () => {
  beforeEach(async () => {
    localStorage.clear();
    document.body.innerHTML = `
      <div id="auth-view"></div>
      <div id="workspace-view" hidden>
        <div id="user-avatar"></div>
        <div id="user-name"></div>
        <div id="user-email"></div>
        <div id="current-date-label"></div>
        <div id="input-wrapper">
          <input id="task-input" type="text" />
        </div>
        <select id="task-priority"><option value="medium" selected>Medium</option><option value="high">High</option></select>
        <select id="task-category"><option value="General" selected>General</option><option value="Work">Work</option></select>
        <input id="task-due" type="date" />
        <button id="add-task">Add Task</button>
        <div id="input-error" hidden></div>
        <ul id="task-list"></ul>
        <div id="toast-container"></div>
      </div>
    `;
    setupEventListeners();
    await logoutUser();
  });

  test('UC-001: addTaskToDOM adds a task to the DOM', () => {
    addTaskToDOM('Test Task');

    const taskList = document.getElementById('task-list');
    expect(taskList.children.length).toBe(1);
    expect(taskList.textContent).toContain('Test Task');
    expect(taskList.textContent).toContain('Delete');
  });

  test('UC-002: loads persisted tasks from localStorage for the signed-in user', async () => {
    const { user } = await registerUser({
      name: 'Test User',
      email: 'test@example.com',
      password: 'Password123',
    });

    localStorage.setItem(
      `taskmaster-tasks:${user.id}`,
      JSON.stringify([
        { id: 'task-1', text: 'Stored Task 1', completed: false },
        { id: 'task-2', text: 'Stored Task 2', completed: true },
      ]),
    );

    loadTasks();

    expect(document.getElementById('task-list').children).toHaveLength(2);
    expect(document.getElementById('task-list').textContent).toContain('Stored Task 1');
    expect(getTasks()).toHaveLength(2);
  });

  test('creates a task in localStorage and updates the task list', async () => {
    const { user } = await registerUser({
      name: 'Test User',
      email: 'create@example.com',
      password: 'Password123',
    });
    document.getElementById('task-input').value = 'Be Awesome!';

    await handleAddTask();

    const stored = JSON.parse(localStorage.getItem(`taskmaster-tasks:${user.id}`));
    expect(stored).toHaveLength(1);
    expect(stored[0].text).toBe('Be Awesome!');
    expect(getTasks()[0].text).toBe('Be Awesome!');
    expect(document.getElementById('task-input').value).toBe('');
  });

  test('negative case: empty input shows validation error and does not add task', async () => {
    await registerUser({
      name: 'Test User',
      email: 'negative@example.com',
      password: 'Password123',
    });
    const input = document.getElementById('task-input');
    const errorEl = document.getElementById('input-error');

    input.value = '   ';
    await handleAddTask();

    const taskList = document.getElementById('task-list');
    expect(taskList.children.length).toBe(0);
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toContain('Please enter a task');
  });

  test('task completion and delete operations persist in localStorage', async () => {
    const { user } = await registerUser({
      name: 'Test User',
      email: 'crud@example.com',
      password: 'Password123',
    });
    localStorage.setItem(
      `taskmaster-tasks:${user.id}`,
      JSON.stringify([{ id: 'task-1', text: 'Persist this task', completed: false }]),
    );
    loadTasks();

    document.querySelector('.task-checkbox').click();
    let stored = JSON.parse(localStorage.getItem(`taskmaster-tasks:${user.id}`));
    expect(stored[0].completed).toBe(true);

    document.querySelector('.delete-btn').click();
    stored = JSON.parse(localStorage.getItem(`taskmaster-tasks:${user.id}`));
    expect(stored).toHaveLength(0);
    expect(document.getElementById('task-list').children).toHaveLength(0);
  });

  test('inline edits and task ordering persist in localStorage', async () => {
    const { user } = await registerUser({
      name: 'Test User',
      email: 'reorder@example.com',
      password: 'Password123',
    });
    localStorage.setItem(
      `taskmaster-tasks:${user.id}`,
      JSON.stringify([
        { id: 'task-1', text: 'First task', completed: false },
        { id: 'task-2', text: 'Second task', completed: false },
      ]),
    );
    loadTasks();

    const firstTask = document.querySelector('.task-text');
    firstTask.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const editInput = document.querySelector('.task-edit-input');
    editInput.value = 'Edited task';
    editInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    let stored = JSON.parse(localStorage.getItem(`taskmaster-tasks:${user.id}`));
    expect(stored[0].text).toBe('Edited task');

    document.querySelector('[aria-label="Move task down"]').click();
    stored = JSON.parse(localStorage.getItem(`taskmaster-tasks:${user.id}`));
    expect(stored.map((task) => task.id)).toEqual(['task-2', 'task-1']);
  });

  test('real registration and login work without auto-login or demo credentials', async () => {
    expect(restoreSession()).toBeNull();
    syncAuthUI();
    expect(getCurrentUser()).toBeNull();
    expect(document.getElementById('auth-view').hidden).toBe(false);
    expect(document.getElementById('workspace-view').hidden).toBe(true);

    const registration = await registerUser({
      name: 'Alice Local',
      email: 'alice@example.com',
      password: 'Password123',
    });
    expect(registration.user.email).toBe('alice@example.com');
    expect(registration.user.passwordHash).toBeUndefined();
    expect(getCurrentUser().email).toBe('alice@example.com');

    const storedUsers = JSON.parse(localStorage.getItem('taskmaster-users'));
    expect(storedUsers).toHaveLength(1);
    expect(storedUsers[0].passwordHash).not.toContain('Password123');

    await expect(
      registerUser({
        name: 'Duplicate Alice',
        email: 'alice@example.com',
        password: 'Password123',
      }),
    ).rejects.toThrow('An account with this email already exists.');

    await logoutUser();
    expect(getCurrentUser()).toBeNull();
    expect(restoreSession()).toBeNull();

    await expect(
      loginUser({ email: 'alice@example.com', password: 'wrongpassword' }),
    ).rejects.toThrow('Invalid email or password.');
    expect(getCurrentUser()).toBeNull();

    await loginUser({ email: 'alice@example.com', password: 'Password123' });
    expect(getCurrentUser().email).toBe('alice@example.com');
    expect(restoreSession().email).toBe('alice@example.com');
  });

  test('tasks remain isolated per account in localStorage', async () => {
    await registerUser({
      name: 'Alice',
      email: 'alice.iso@example.com',
      password: 'Password123',
    });
    document.getElementById('task-input').value = 'Alice private task';
    await handleAddTask();
    expect(getTasks()).toHaveLength(1);

    await logoutUser();
    expect(getTasks()).toHaveLength(0);

    await registerUser({
      name: 'Bob',
      email: 'bob.iso@example.com',
      password: 'Password123',
    });
    loadTasks();
    expect(getTasks()).toHaveLength(0);
    expect(document.getElementById('task-list').children).toHaveLength(0);

    await logoutUser();
    await loginUser({ email: 'alice.iso@example.com', password: 'Password123' });
    loadTasks();
    expect(getTasks()).toHaveLength(1);
    expect(getTasks()[0].text).toBe('Alice private task');
  });
});
