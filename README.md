# TaskMaster To-Do List App & STQA Testing Suite

TaskMaster is a responsive, completely local to-do workspace with browser `localStorage` persistence for registered accounts and per-user tasks. It retains priority and category fields, due dates, completion tracking, inline editing, search and filters, task reordering, delete/undo, JSON export, theme toggle, and QA reference modal.

## Requirements

- Node.js 18 or newer
- Python 3 and Selenium for browser integration tests (optional)

## Run the application

Install dependencies (if not already installed):

```powershell
npm install
```

Start the local server:

```powershell
npm start
```

Open <http://127.0.0.1:3000>. Register an account or sign in with an account you created. There are no demo credentials, preloaded accounts, or automatic logins. All registered accounts and tasks are persisted locally in browser `localStorage`, isolated per account.

## Tests

Run Jest unit tests:

```powershell
npm test
```

For local HTTP server checks or browser integration tests (keep `npm start` running in another terminal):

```powershell
python tests/integration/api_test.py
python -m pip install -r requirements.txt
python tests/integration/integration_test.py
```

## Project structure

```text
index.html                             TaskMaster interface
styles.css                             Responsive light/dark design system
script.js                              UI interactions, local auth, and localStorage persistence
server.js                              Local Node.js HTTP server (port 3000)
.env.example                           Optional port/environment template
tests/unit/test_script.test.js         Jest UI, auth, and localStorage persistence tests
tests/integration/api_test.py          Local HTTP server verification tests
tests/integration/integration_test.py  Selenium account and task persistence workflow
```
