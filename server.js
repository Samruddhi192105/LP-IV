const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = __dirname;
const TOKEN_SECRET = process.env.TASKMASTER_SECRET || crypto.randomBytes(32).toString('hex');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

// In-memory user, session, and task stores
const users = new Map(); // email -> user record
const activeTokens = new Map(); // token -> userId
const tasksByUser = new Map(); // userId -> array of tasks

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function createSessionToken(userId) {
  const payload = `${userId}.${Date.now()}.${crypto.randomBytes(12).toString('hex')}`;
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex');
  const token = `${payload}.${sig}`;
  activeTokens.set(token, userId);
  return token;
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role || 'Member',
    createdAt: user.createdAt,
  };
}

function seedDemoUser() {
  const demoEmail = 'demo@taskmaster.app';
  if (users.has(demoEmail)) return;
  const demoUser = {
    id: 'user_demo_01',
    name: 'Samruddhi Ghawade',
    email: demoEmail,
    role: 'STQA Lead',
    passwordHash: hashPassword('Demo@123'),
    createdAt: new Date().toISOString(),
  };
  users.set(demoEmail, demoUser);
  tasksByUser.set(demoUser.id, [
    {
      id: 'task_demo_1',
      text: 'Verify Jest unit tests (UC-001 to UC-004)',
      completed: true,
      priority: 'high',
      category: 'Testing',
      dueDate: '',
      createdAt: new Date().toISOString(),
    },
    {
      id: 'task_demo_2',
      text: 'Review authenticated TaskMaster UI flow',
      completed: false,
      priority: 'medium',
      category: 'Work',
      dueDate: '',
      createdAt: new Date().toISOString(),
    },
  ]);
}

seedDemoUser();

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 1e6) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function getAuthenticatedUser(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  const userId = activeTokens.get(token);
  if (!userId) return null;
  for (const user of users.values()) {
    if (user.id === userId) return { user, token };
  }
  return null;
}

async function handleApiRequest(req, res, pathname) {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    });
    res.end();
    return;
  }

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { status: 'ok', app: 'TaskMaster', version: '1.1.0', auth: true });
  }

  // Auth: Register
  if (pathname === '/api/auth/register' && req.method === 'POST') {
    try {
      const raw = await readRequestBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const name = String(body.name || '').trim();
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      if (!name || name.length < 2) {
        return sendJson(res, 400, { error: 'Name must be at least 2 characters' });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address' });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: 'Password must be at least 6 characters' });
      }
      if (users.has(email)) {
        return sendJson(res, 409, { error: 'An account with this email already exists' });
      }

      const newUser = {
        id: `user_${Date.now().toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        name,
        email,
        role: 'Member',
        passwordHash: hashPassword(password),
        createdAt: new Date().toISOString(),
      };
      users.set(email, newUser);
      tasksByUser.set(newUser.id, []);
      const token = createSessionToken(newUser.id);
      return sendJson(res, 201, { status: 'success', token, user: sanitizeUser(newUser) });
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON body' });
    }
  }

  // Auth: Login
  if (pathname === '/api/auth/login' && req.method === 'POST') {
    try {
      const raw = await readRequestBody(req);
      const body = raw ? JSON.parse(raw) : {};
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');

      const user = users.get(email);
      if (!user || !verifyPassword(password, user.passwordHash)) {
        return sendJson(res, 401, { error: 'Invalid email or password' });
      }

      const token = createSessionToken(user.id);
      return sendJson(res, 200, { status: 'success', token, user: sanitizeUser(user) });
    } catch {
      return sendJson(res, 400, { error: 'Invalid JSON body' });
    }
  }

  // Auth: Current session
  if (pathname === '/api/auth/me' && req.method === 'GET') {
    const auth = getAuthenticatedUser(req);
    if (!auth) {
      return sendJson(res, 401, { error: 'Authentication required' });
    }
    return sendJson(res, 200, { user: sanitizeUser(auth.user) });
  }

  // Auth: Logout
  if (pathname === '/api/auth/logout' && req.method === 'POST') {
    const auth = getAuthenticatedUser(req);
    if (auth) {
      activeTokens.delete(auth.token);
    }
    return sendJson(res, 200, { status: 'logged_out' });
  }

  // Protected Task Endpoints (Require Bearer Token)
  if (pathname === '/api/tasks' || pathname.startsWith('/api/tasks/')) {
    const auth = getAuthenticatedUser(req);
    if (!auth) {
      return sendJson(res, 401, { error: 'Authentication required' });
    }
    const userTasks = tasksByUser.get(auth.user.id) || [];

    if (pathname === '/api/tasks' && req.method === 'GET') {
      return sendJson(res, 200, { tasks: userTasks });
    }

    if (pathname === '/api/tasks' && req.method === 'POST') {
      try {
        const raw = await readRequestBody(req);
        const body = raw ? JSON.parse(raw) : {};
        const taskText = String(body.task || body.text || '').trim();
        if (!taskText) {
          return sendJson(res, 400, { error: 'Task text is required' });
        }
        const newTask = {
          id: body.id || `api_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          text: taskText,
          task: taskText,
          completed: Boolean(body.completed),
          priority: body.priority || 'medium',
          category: body.category || 'General',
          dueDate: body.dueDate || '',
          createdAt: body.createdAt || new Date().toISOString(),
        };
        userTasks.push(newTask);
        tasksByUser.set(auth.user.id, userTasks);
        return sendJson(res, 201, { status: 'success', data: newTask });
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body' });
      }
    }

    if (pathname === '/api/tasks/sync' && req.method === 'POST') {
      try {
        const raw = await readRequestBody(req);
        const body = raw ? JSON.parse(raw) : {};
        if (!Array.isArray(body.tasks)) {
          return sendJson(res, 400, { error: 'tasks array is required' });
        }
        tasksByUser.set(auth.user.id, body.tasks);
        return sendJson(res, 200, { status: 'synced', count: body.tasks.length });
      } catch {
        return sendJson(res, 400, { error: 'Invalid JSON body' });
      }
    }

    if (pathname.startsWith('/api/tasks/') && req.method === 'DELETE') {
      const id = decodeURIComponent(pathname.replace('/api/tasks/', ''));
      const filtered = userTasks.filter((t) => t.id !== id);
      if (filtered.length === userTasks.length) {
        return sendJson(res, 404, { error: 'Task not found' });
      }
      tasksByUser.set(auth.user.id, filtered);
      return sendJson(res, 200, { status: 'deleted', id });
    }
  }

  return sendJson(res, 404, { error: 'Endpoint not found' });
}

function serveStaticFile(res, urlPath) {
  const safePath = urlPath === '/' ? '/index.html' : urlPath;
  const resolved = path.normalize(path.join(ROOT_DIR, safePath));

  if (!resolved.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(resolved, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(content);
  });
}

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (parsedUrl.pathname.startsWith('/api/')) {
    handleApiRequest(req, res, parsedUrl.pathname);
  } else {
    serveStaticFile(res, parsedUrl.pathname);
  }
});

if (require.main === module) {
  server.listen(PORT, '127.0.0.1', () => {
    console.log(`TaskMaster server running at http://127.0.0.1:${PORT}`);
  });
}

module.exports = { server };
