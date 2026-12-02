const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const app = express();
const PORT = 3000;

const DATA_DIR = path.join(__dirname, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const TASKS_FILE = path.join(DATA_DIR, 'tasks.json');

const sessions = {};
const productionCache = {};
const holidaysCache = {};

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function hashPassword(password) {
    return crypto.createHash('sha256').update(String(password)).digest('hex');
}

function initStorage() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (!fs.existsSync(USERS_FILE)) {
        const defaultUsers = [
            {
                id: 1,
                name: 'Администратор',
                login: 'admin',
                department: 'Управление',
                passwordHash: hashPassword('admin123'),
                role: 'admin',
                status: 'approved',
                createdAt: new Date().toISOString()
            }
        ];
        fs.writeFileSync(USERS_FILE, JSON.stringify(defaultUsers, null, 2), 'utf8');
    }

    if (!fs.existsSync(TASKS_FILE)) {
        fs.writeFileSync(TASKS_FILE, JSON.stringify([], null, 2), 'utf8');
    }
}

function readJson(filePath, fallback) {
    try {
        const raw = fs.readFileSync(filePath, 'utf8');
        return JSON.parse(raw);
    } catch (e) {
        return fallback;
    }
}

function writeJson(filePath, data) {
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

function sanitizeUser(user) {
    return {
        id: user.id,
        name: user.name,
        login: user.login,
        department: user.department,
        role: user.role,
        status: user.status,
        createdAt: user.createdAt
    };
}

function requireAuth(req, res, next) {
    const token = req.headers['x-auth-token'];
    if (!token || !sessions[token]) {
        return res.status(401).json({ error: 'Требуется авторизация' });
    }

    const users = readJson(USERS_FILE, []);
    const user = users.find(function (u) { return u.id === sessions[token].userId; });

    if (!user || user.status !== 'approved') {
        delete sessions[token];
        return res.status(401).json({ error: 'Сессия недействительна' });
    }

    req.user = user;
    req.token = token;
    next();
}

function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') {
        return res.status(403).json({ error: 'Доступ разрешен только администратору' });
    }
    next();
}

// Авторизация и регистрация

app.post('/api/register', function (req, res) {
    const name = (req.body.name || '').trim();
    const login = (req.body.login || '').trim().toLowerCase();
    const password = (req.body.password || '').trim();
    const department = (req.body.department || '').trim() || 'Общий отдел';

    if (!name || !login || password.length < 4) {
        return res.status(400).json({ error: 'Заполните все поля (пароль от 4 символов)' });
    }

    const users = readJson(USERS_FILE, []);
    const exists = users.some(function (u) { return u.login === login; });

    if (exists) {
        return res.status(400).json({ error: 'Пользователь с таким логином уже существует' });
    }

    const newUser = {
        id: Date.now(),
        name: name,
        login: login,
        department: department,
        passwordHash: hashPassword(password),
        role: 'user',
        status: 'pending',
        createdAt: new Date().toISOString()
    };

    users.push(newUser);
    writeJson(USERS_FILE, users);

    res.status(201).json({
        message: 'Заявка на регистрацию создана. Ожидайте одобрения администратора.'
    });
});

app.post('/api/login', function (req, res) {
    const login = (req.body.login || '').trim().toLowerCase();
    const password = (req.body.password || '').trim();

    const users = readJson(USERS_FILE, []);
    const user = users.find(function (u) { return u.login === login; });

    if (!user || user.passwordHash !== hashPassword(password)) {
        return res.status(401).json({ error: 'Неверный логин или пароль' });
    }

    if (user.status === 'pending') {
        return res.status(403).json({ error: 'Аккаунт еще не одобрен администратором' });
    }

    if (user.status === 'rejected') {
        return res.status(403).json({ error: 'Заявка на регистрацию была отклонена' });
    }

    const token = crypto.randomBytes(24).toString('hex');
    sessions[token] = { userId: user.id };

    res.json({
        token: token,
        user: sanitizeUser(user)
    });
});

app.get('/api/me', requireAuth, function (req, res) {
    res.json({ user: sanitizeUser(req.user) });
});

app.post('/api/logout', requireAuth, function (req, res) {
    delete sessions[req.token];
    res.json({ ok: true });
});

// Пользователи и администрирование

app.get('/api/users', requireAuth, function (req, res) {
    const users = readJson(USERS_FILE, []);
    const approved = [];
    for (let i = 0; i < users.length; i++) {
        if (users[i].status === 'approved') {
            approved.push(sanitizeUser(users[i]));
        }
    }
    res.json(approved);
});

app.get('/api/admin/users', requireAuth, requireAdmin, function (req, res) {
    const users = readJson(USERS_FILE, []);
    const result = users.map(sanitizeUser);
    res.json(result);
});

app.patch('/api/admin/users/:id/approve', requireAuth, requireAdmin, function (req, res) {
    const users = readJson(USERS_FILE, []);
    const target = users.find(function (u) { return String(u.id) === String(req.params.id); });

    if (!target) {
        return res.status(404).json({ error: 'Пользователь не найден' });
    }

    target.status = 'approved';
    writeJson(USERS_FILE, users);
    res.json({ user: sanitizeUser(target) });
});

app.patch('/api/admin/users/:id/reject', requireAuth, requireAdmin, function (req, res) {
    const users = readJson(USERS_FILE, []);
    const target = users.find(function (u) { return String(u.id) === String(req.params.id); });

    if (!target) {
        return res.status(404).json({ error: 'Пользователь не найден' });
    }
    if (target.id === req.user.id) {
        return res.status(400).json({ error: 'Нельзя отклонить свою учетную запись' });
    }

    target.status = 'rejected';
    writeJson(USERS_FILE, users);
    res.json({ user: sanitizeUser(target) });
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, function (req, res) {
    const users = readJson(USERS_FILE, []);
    if (String(req.user.id) === String(req.params.id)) {
        return res.status(400).json({ error: 'Нельзя удалить свою учетную запись' });
    }

    const updated = users.filter(function (u) { return String(u.id) !== String(req.params.id); });
    writeJson(USERS_FILE, updated);
    res.json({ ok: true });
});

// Задачи и планировщик

app.get('/api/tasks', requireAuth, function (req, res) {
    const tasks = readJson(TASKS_FILE, []);

    if (req.user.role === 'admin') {
        return res.json(tasks);
    }

    const visible = tasks.filter(function (t) {
        return t.assigneeId === 'all' ||
            String(t.assigneeId) === String(req.user.id) ||
            String(t.createdBy) === String(req.user.id);
    });

    res.json(visible);
});

app.post('/api/tasks', requireAuth, function (req, res) {
    const title = (req.body.title || '').trim();
    const date = (req.body.date || '').trim();
    const time = (req.body.time || '10:00').trim();
    const category = req.body.category || 'other';
    const priority = req.body.priority || 'normal';

    if (!title || !date) {
        return res.status(400).json({ error: 'Укажите дату и название задачи' });
    }

    let assigneeId = req.user.id;
    let assigneeName = req.user.name;

    if (req.user.role === 'admin' && req.body.assigneeId) {
        if (req.body.assigneeId === 'all') {
            assigneeId = 'all';
            assigneeName = 'Все сотрудники';
        } else {
            const users = readJson(USERS_FILE, []);
            const target = users.find(function (u) {
                return String(u.id) === String(req.body.assigneeId) && u.status === 'approved';
            });
            if (target) {
                assigneeId = target.id;
                assigneeName = target.name + ' (' + target.department + ')';
            }
        }
    }

    const newTask = {
        id: Date.now() + Math.floor(Math.random() * 1000),
        date: date,
        title: title,
        time: time,
        category: category,
        priority: priority,
        assigneeId: assigneeId,
        assigneeName: assigneeName,
        createdBy: req.user.id,
        createdByRole: req.user.role,
        done: false
    };

    const tasks = readJson(TASKS_FILE, []);
    tasks.push(newTask);
    writeJson(TASKS_FILE, tasks);

    res.status(201).json(newTask);
});

app.patch('/api/tasks/:id/toggle', requireAuth, function (req, res) {
    const tasks = readJson(TASKS_FILE, []);
    const task = tasks.find(function (t) { return String(t.id) === String(req.params.id); });

    if (!task) {
        return res.status(404).json({ error: 'Задача не найдена' });
    }

    const canEdit = req.user.role === 'admin' ||
        task.assigneeId === 'all' ||
        String(task.assigneeId) === String(req.user.id) ||
        String(task.createdBy) === String(req.user.id);

    if (!canEdit) {
        return res.status(403).json({ error: 'Нет прав на изменение этой задачи' });
    }

    task.done = !task.done;
    writeJson(TASKS_FILE, tasks);
    res.json(task);
});

app.delete('/api/tasks/:id', requireAuth, function (req, res) {
    const tasks = readJson(TASKS_FILE, []);
    const task = tasks.find(function (t) { return String(t.id) === String(req.params.id); });

    if (!task) {
        return res.status(404).json({ error: 'Задача не найдена' });
    }

    if (req.user.role !== 'admin' && String(task.createdBy) !== String(req.user.id)) {
        return res.status(403).json({ error: 'Удалить задачу администратора может только администратор' });
    }

    const updated = tasks.filter(function (t) { return String(t.id) !== String(req.params.id); });
    writeJson(TASKS_FILE, updated);
    res.json({ ok: true });
});

app.post('/api/tasks/import', requireAuth, function (req, res) {
    const incoming = req.body.tasks;
    if (!Array.isArray(incoming)) {
        return res.status(400).json({ error: 'Ожидается массив задач в JSON' });
    }

    const tasks = readJson(TASKS_FILE, []);
    let added = 0;

    for (let i = 0; i < incoming.length; i++) {
        const item = incoming[i];
        if (!item || !item.title || !item.date) continue;

        tasks.push({
            id: Date.now() + i + Math.floor(Math.random() * 1000),
            date: String(item.date),
            title: String(item.title),
            time: item.time || '10:00',
            category: item.category || 'other',
            priority: item.priority || 'normal',
            assigneeId: req.user.role === 'admin' && item.assigneeId ? item.assigneeId : req.user.id,
            assigneeName: req.user.role === 'admin' && item.assigneeName ? item.assigneeName : req.user.name,
            createdBy: req.user.id,
            createdByRole: req.user.role,
            done: Boolean(item.done)
        });
        added++;
    }

    writeJson(TASKS_FILE, tasks);
    res.json({ added: added });
});

// Модуль производственного календаря и праздников (внешние API)

function buildFallbackMonth(year, month, daysCount) {
    const result = [];
    for (let day = 1; day <= daysCount; day++) {
        const weekDay = new Date(year, month, day).getDay();
        result.push(weekDay === 0 || weekDay === 6 ? '1' : '0');
    }
    return result;
}

app.get('/api/calendar/production', async function (req, res) {
    const year = parseInt(req.query.year, 10);
    const month = parseInt(req.query.month, 10);
    const country = (req.query.country || 'ru').toLowerCase();

    const monthNum = month + 1;
    const monthStr = monthNum < 10 ? '0' + monthNum : String(monthNum);
    const cacheKey = country + '_' + year + '_' + monthStr;
    const daysCount = new Date(year, month + 1, 0).getDate();

    if (productionCache[cacheKey]) {
        return res.json({ data: productionCache[cacheKey], fromApi: true });
    }

    const url = 'https://isdayoff.ru/api/getdata?year=' + year + '&month=' + monthStr + '&cc=' + country + '&pre=1';

    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('HTTP ' + response.status);

        const text = (await response.text()).trim();
        if (text.length !== daysCount) throw new Error('Invalid length');

        const daysArray = text.split('');
        productionCache[cacheKey] = daysArray;
        res.json({ data: daysArray, fromApi: true });
    } catch (err) {
        res.json({ data: buildFallbackMonth(year, month, daysCount), fromApi: false });
    }
});

app.get('/api/calendar/holidays', async function (req, res) {
    const year = parseInt(req.query.year, 10);
    const country = (req.query.country || 'ru').toLowerCase();
    const cacheKey = country + '_' + year;

    if (holidaysCache[cacheKey]) {
        return res.json(holidaysCache[cacheKey]);
    }

    const url = 'https://date.nager.at/api/v3/PublicHolidays/' + year + '/' + country.toUpperCase();

    try {
        const response = await fetch(url);
        if (!response.ok) throw new Error('HTTP ' + response.status);

        const list = await response.json();
        const map = {};
        for (let i = 0; i < list.length; i++) {
            map[list[i].date] = list[i].localName || list[i].name;
        }

        holidaysCache[cacheKey] = map;
        res.json(map);
    } catch (err) {
        res.json({});
    }
});

app.post('/api/calendar/clear-cache', requireAuth, function (req, res) {
    for (const k in productionCache) delete productionCache[k];
    for (const k in holidaysCache) delete holidaysCache[k];
    res.json({ ok: true });
});

initStorage();

app.listen(PORT, function () {
    console.log('Сервер запущен: http://localhost:' + PORT);
});