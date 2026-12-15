# TaskMaster To-Do List App & STQA Testing Suite

A modern, responsive, aesthetic To-Do List web application built according to the **SPPU STQA Mini Project Report ("Testing the TaskMaster To-Do List App")** by:

- **Anushka Hariom Gupta** (PRN: `72336722B`)
- **Utkarsha Anil Chavan** (PRN: `72336748F`)
- **Samruddhi Ramdas Ghawade** (PRN: `72336789C`)
- **Guide:** Ms. Manisha Desai — *Department of Computer Engineering, RMD Sinhgad School of Engineering, Warje, Pune (2026–27)*

---

## Features & Aesthetic UI Improvements

Addressing the UAT recommendations in the report, TaskMaster upgrades the classic To-Do interface with:
- **Refined Editorial Workspace**: Glassmorphic cards, ambient backdrop, Light/Dark theme toggle (persisted in `localStorage`).
- **Live Overview Metrics**: Total, Active, Completed counters + animated SVG completion progress ring.
- **Full System Architecture Support**:
  - **Add** tasks with Priority (`Low`, `Medium`, `High`), Category (`General`, `Work`, `Study`, `Personal`, `Testing`), and optional Due Date.
  - **Complete** tasks with animated checkboxes and progress tracking.
  - **Edit** tasks inline (double-click task text or click the Edit button; `Enter` saves, `Escape` cancels).
  - **Filter & Search** by status (`All`, `Active`, `Completed`), priority, and keyword search.
  - **Reorder** tasks via drag-and-drop or Up/Down controls.
  - **Delete** tasks with non-intrusive **Undo** toast notifications.
  - **Validation Feedback**: Shake animation + accessible error banner for empty submissions.
- **QA & Specs Modal**: Built-in architecture diagram and test matrix reference (`UC-001`..`UC-004`, `ST-001`..`ST-002`).

---

## Project Structure

```text
STQA project/
├── index.html                        # TaskMaster Semantic HTML5 UI
├── styles.css                        # Aesthetic design system (Light/Dark + Responsive)
├── script.js                         # Modular App Logic & Web Storage API adapter
├── server.js                         # Local HTTP static + /api/tasks REST server (port 3000)
├── package.json                      # Node scripts & Jest/Babel configuration
├── jest.config.cjs                   # JSDOM test configuration
├── babel.config.cjs                  # ES module transform for Jest
├── requirements.txt                  # Python Selenium dependency
└── tests/
    ├── unit/
    │   └── test_script.test.js       # Jest unit tests (UC-001 to UC-004 + edge cases)
    ├── integration/
    │   ├── integration_test.py       # Python Selenium end-to-end test suite
    │   └── api_test.py               # ST-002 REST API verification script
    └── selenium-ide/
        └── GK_ToDo.side              # Selenium IDE project file
```

---

## Getting Started

### 1. Install Node dependencies
```bash
npm install
```

### 2. Start the local server
```bash
npm start
```
Then open **http://127.0.0.1:3000** in your browser.

### 3. Run Automated Tests

- **Unit Tests (Jest + JSDOM — UC-001 to UC-004):**
  ```bash
  npm test
  ```

- **API Tests (ST-002 — requires `npm start` running):**
  ```bash
  npm run test:api
  ```

- **End-to-End Integration Tests (Python Selenium — ST-001, requires `selenium` + `npm start`):**
  ```bash
  pip install -r requirements.txt
  npm run test:e2e
  ```
