/**
 * @jest-environment jsdom
 */
import {
  loadTasks,
  addTaskToDOM,
  saveTaskToLocalStorage,
  removeTaskFromLocalStorage,
  setupEventListeners,
  updateTaskInLocalStorage,
  reorderTasksInLocalStorage,
  getStoredTasks,
  registerUser,
  loginUser,
  logoutUser,
  getCurrentUser,
} from '../../script.js';

describe('To-Do List Functions (TaskMaster Unit Tests)', () => {
  beforeEach(() => {
    localStorage.clear();
    document.body.innerHTML = `
      <div id="input-wrapper">
        <input id="task-input" type="text" />
      </div>
      <button id="add-task">Add Task</button>
      <div id="input-error" hidden></div>
      <ul id="task-list"></ul>
    `;
  });

  test('UC-001: addTaskToDOM adds a task to the DOM', () => {
    addTaskToDOM('Test Task');

    const taskList = document.getElementById('task-list');
    expect(taskList.children.length).toBe(1);
    expect(taskList.textContent).toContain('Test Task');
    expect(taskList.textContent).toContain('Delete');
  });

  test('UC-002: saveTaskToLocalStorage saves a task', () => {
    saveTaskToLocalStorage('Test Task');

    const stored = getStoredTasks();
    expect(stored.length).toBe(1);
    expect(stored[0].text).toBe('Test Task');
  });

  test('UC-003: removeTaskFromLocalStorage removes a task', () => {
    saveTaskToLocalStorage('Test Task');
    expect(getStoredTasks().length).toBe(1);

    removeTaskFromLocalStorage('Test Task');
    expect(getStoredTasks().length).toBe(0);
  });

  test('UC-004: loadTasks loads tasks from local storage', () => {
    localStorage.setItem('tasks', JSON.stringify(['Stored Task 1', 'Stored Task 2']));

    loadTasks();

    const taskList = document.getElementById('task-list');
    expect(taskList.children.length).toBe(2);
    expect(taskList.textContent).toContain('Stored Task 1');
    expect(taskList.textContent).toContain('Stored Task 2');
  });

  test('add-task button triggers adding a task', () => {
    setupEventListeners();
    const input = document.getElementById('task-input');
    const addBtn = document.getElementById('add-task');

    input.value = 'Be Awesome!';
    addBtn.click();

    const taskList = document.getElementById('task-list');
    expect(taskList.children.length).toBe(1);
    expect(taskList.textContent).toContain('Be Awesome!');
    expect(input.value).toBe('');
    expect(getStoredTasks().length).toBe(1);
  });

  test('negative case: empty input shows validation error and does not add task', () => {
    setupEventListeners();
    const input = document.getElementById('task-input');
    const addBtn = document.getElementById('add-task');
    const errorEl = document.getElementById('input-error');

    input.value = '   ';
    addBtn.click();

    const taskList = document.getElementById('task-list');
    expect(taskList.children.length).toBe(0);
    expect(errorEl.hidden).toBe(false);
    expect(errorEl.textContent).toContain('Please enter a task');
  });

  test('clicking Delete button removes task from DOM and localStorage', () => {
    setupEventListeners();
    const input = document.getElementById('task-input');
    const addBtn = document.getElementById('add-task');

    input.value = 'Temporary Task';
    addBtn.click();

    const deleteBtn = document.querySelector('.delete-btn');
    expect(deleteBtn).not.toBeNull();
    deleteBtn.click();

    expect(document.getElementById('task-list').children.length).toBe(0);
    expect(getStoredTasks().length).toBe(0);
  });

  test('supports completing, editing, and reordering persisted tasks', () => {
    const t1 = saveTaskToLocalStorage('First Task');
    const t2 = saveTaskToLocalStorage('Second Task');

    updateTaskInLocalStorage(t1.id, { completed: true, text: 'Updated First Task' });
    reorderTasksInLocalStorage(t2.id, t1.id);

    const stored = getStoredTasks();
    expect(stored.map((t) => t.text)).toEqual(['Second Task', 'Updated First Task']);
    expect(stored[1].completed).toBe(true);
  });

  test('authentication isolates per-user tasks and clears session on logout', async () => {
    const reg = await registerUser({
      name: 'Anushka Gupta',
      email: 'anushka@example.com',
      password: 'Password123',
    });
    expect(getCurrentUser().email).toBe('anushka@example.com');
    expect(reg.token).toBeTruthy();

    saveTaskToLocalStorage('User Specific Task');
    expect(getStoredTasks().length).toBe(1);

    await logoutUser();
    expect(getCurrentUser()).toBeNull();

    // Signing back in restores isolated task scope
    await loginUser({ email: 'anushka@example.com', password: 'Password123' });
    expect(getStoredTasks().length).toBe(1);
    expect(getStoredTasks()[0].text).toBe('User Specific Task');
  });

  test('authentication rejects invalid credentials', async () => {
    await expect(
      loginUser({ email: 'missing@example.com', password: 'wrongpassword' })
    ).rejects.toThrow('Invalid email or password');
  });
});
