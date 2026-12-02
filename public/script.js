const MONTH_NAMES = [
    'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
    'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

const WEEKDAYS_SHORT = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];

const CATEGORY_LABELS = {
    meeting: 'Совещание',
    deadline: 'Дедлайн',
    trip: 'Командировка',
    other: 'Задача'
};

const today = new Date();
const todayKey = formatDateKey(today.getFullYear(), today.getMonth(), today.getDate());

let currentUser = null;
let approvedUsers = [];
let currentYear = today.getFullYear();
let currentMonth = today.getMonth();
let currentCountry = 'ru';
let weekNorm = 40;
let selectedDateKey = todayKey;

let currentMonthCodes = [];
let currentYearHolidays = {};
let tasksList = [];

const authView = document.getElementById('authView');
const appView = document.getElementById('appView');
const tabLoginBtn = document.getElementById('tabLoginBtn');
const tabRegBtn = document.getElementById('tabRegBtn');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');
const authMessage = document.getElementById('authMessage');

const statusDot = document.getElementById('statusDot');
const apiStatus = document.getElementById('apiStatus');
const currentUserBadge = document.getElementById('currentUserBadge');
const adminToggleBtn = document.getElementById('adminToggleBtn');
const pendingCounter = document.getElementById('pendingCounter');
const adminSection = document.getElementById('adminSection');
const pendingUsersList = document.getElementById('pendingUsersList');
const approvedUsersList = document.getElementById('approvedUsersList');
const footerRoleInfo = document.getElementById('footerRoleInfo');

const countrySelect = document.getElementById('countrySelect');
const normSelect = document.getElementById('normSelect');

const statWorkDays = document.getElementById('statWorkDays');
const statOffDays = document.getElementById('statOffDays');
const statShortDays = document.getElementById('statShortDays');
const statHours = document.getElementById('statHours');
const statTasks = document.getElementById('statTasks');

const monthYearTitle = document.getElementById('monthYearTitle');
const calendarGrid = document.getElementById('calendarGrid');
const filterCategory = document.getElementById('filterCategory');
const filterAssignee = document.getElementById('filterAssignee');
const searchInput = document.getElementById('searchInput');

const heroDayNum = document.getElementById('heroDayNum');
const heroMonth = document.getElementById('heroMonth');
const heroYear = document.getElementById('heroYear');
const heroWeekday = document.getElementById('heroWeekday');
const selectedDayStatus = document.getElementById('selectedDayStatus');
const selectedHolidayName = document.getElementById('selectedHolidayName');
const dotMatrix = document.getElementById('dotMatrix');

const dayTaskCount = document.getElementById('dayTaskCount');
const taskList = document.getElementById('taskList');
const taskForm = document.getElementById('taskForm');
const dayWarning = document.getElementById('dayWarning');
const assigneeFieldWrap = document.getElementById('assigneeFieldWrap');
const taskAssigneeSelect = document.getElementById('taskAssigneeSelect');
const monthHolidaysList = document.getElementById('monthHolidaysList');

function formatDateKey(year, month, day) {
    const m = month + 1 < 10 ? '0' + (month + 1) : String(month + 1);
    const d = day < 10 ? '0' + day : String(day);
    return year + '-' + m + '-' + d;
}

function showAuthMessage(text, isSuccess) {
    authMessage.textContent = text;
    authMessage.className = 'auth-message' + (isSuccess ? ' is-success' : '');
    authMessage.hidden = false;
}

function hideAuthMessage() {
    authMessage.hidden = true;
}

function switchAuthTab(mode) {
    hideAuthMessage();
    if (mode === 'login') {
        tabLoginBtn.classList.add('is-active');
        tabRegBtn.classList.remove('is-active');
        loginForm.hidden = false;
        registerForm.hidden = true;
    } else {
        tabRegBtn.classList.add('is-active');
        tabLoginBtn.classList.remove('is-active');
        loginForm.hidden = true;
        registerForm.hidden = false;
    }
}

async function initApp() {
    if (!getToken()) {
        showAuthScreen();
        return;
    }

    try {
        const res = await apiRequest('/api/me', 'GET');
        currentUser = res.user;
        await openWorkspace();
    } catch (err) {
        setToken('');
        showAuthScreen();
    }
}

function showAuthScreen() {
    currentUser = null;
    appView.hidden = true;
    authView.hidden = false;
    adminSection.hidden = true;
}

async function openWorkspace() {
    authView.hidden = true;
    appView.hidden = false;

    const roleLabel = currentUser.role === 'admin' ? 'ADMIN' : 'USER';
    currentUserBadge.textContent = currentUser.name + ' // ' + roleLabel;
    footerRoleInfo.textContent = 'ROLE: ' + roleLabel + ' // ' + currentUser.department.toUpperCase();

    if (currentUser.role === 'admin') {
        adminToggleBtn.hidden = false;
        assigneeFieldWrap.hidden = false;
        filterAssignee.hidden = false;
        await loadAdminUsers();
    } else {
        adminToggleBtn.hidden = true;
        adminSection.hidden = true;
        assigneeFieldWrap.hidden = true;
        filterAssignee.hidden = true;
    }

    await loadTasksFromServer();
    await renderCalendar();
}

async function loadTasksFromServer() {
    try {
        tasksList = await apiRequest('/api/tasks', 'GET');
    } catch (err) {
        tasksList = [];
    }
}

async function loadAdminUsers() {
    try {
        const allUsers = await apiRequest('/api/admin/users', 'GET');
        const pending = [];
        approvedUsers = [];

        for (let i = 0; i < allUsers.length; i++) {
            if (allUsers[i].status === 'pending') {
                pending.push(allUsers[i]);
            } else if (allUsers[i].status === 'approved') {
                approvedUsers.push(allUsers[i]);
            }
        }

        if (pending.length > 0) {
            pendingCounter.textContent = pending.length;
            pendingCounter.hidden = false;
        } else {
            pendingCounter.hidden = true;
        }

        renderAdminLists(pending, approvedUsers);
        fillAssigneeSelects();
    } catch (err) {
        console.error(err);
    }
}

function renderAdminLists(pending, approved) {
    pendingUsersList.innerHTML = '';
    if (pending.length === 0) {
        const li = document.createElement('li');
        li.className = 'empty-note';
        li.textContent = 'Новых заявок на регистрацию нет.';
        pendingUsersList.appendChild(li);
    } else {
        for (let i = 0; i < pending.length; i++) {
            const u = pending[i];
            const li = document.createElement('li');
            li.className = 'user-row';

            const info = document.createElement('div');
            const name = document.createElement('p');
            name.className = 'user-row-name';
            name.textContent = u.name;
            const meta = document.createElement('p');
            meta.className = 'user-row-meta';
            meta.textContent = '@' + u.login + ' // ' + u.department;
            info.appendChild(name);
            info.appendChild(meta);

            const actions = document.createElement('div');
            actions.className = 'user-row-actions';

            const okBtn = document.createElement('button');
            okBtn.type = 'button';
            okBtn.className = 'btn-small ok';
            okBtn.textContent = 'ОДОБРИТЬ';
            okBtn.addEventListener('click', function () {
                approveUser(u.id);
            });

            const rejBtn = document.createElement('button');
            rejBtn.type = 'button';
            rejBtn.className = 'btn-small danger';
            rejBtn.textContent = 'ОТКЛОНИТЬ';
            rejBtn.addEventListener('click', function () {
                rejectUser(u.id);
            });

            actions.appendChild(okBtn);
            actions.appendChild(rejBtn);
            li.appendChild(info);
            li.appendChild(actions);
            pendingUsersList.appendChild(li);
        }
    }

    approvedUsersList.innerHTML = '';
    for (let i = 0; i < approved.length; i++) {
        const u = approved[i];
        const li = document.createElement('li');
        li.className = 'user-row';

        const info = document.createElement('div');
        const name = document.createElement('p');
        name.className = 'user-row-name';
        name.textContent = u.name + (u.role === 'admin' ? ' [ADMIN]' : '');
        const meta = document.createElement('p');
        meta.className = 'user-row-meta';
        meta.textContent = '@' + u.login + ' // ' + u.department;
        info.appendChild(name);
        info.appendChild(meta);

        li.appendChild(info);

        if (u.id !== currentUser.id) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-small';
            delBtn.textContent = 'УДАЛИТЬ';
            delBtn.addEventListener('click', function () {
                deleteUser(u.id);
            });
            li.appendChild(delBtn);
        }

        approvedUsersList.appendChild(li);
    }
}

function fillAssigneeSelects() {
    taskAssigneeSelect.innerHTML = '';
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'Всем сотрудникам (общая)';
    taskAssigneeSelect.appendChild(allOpt);

    filterAssignee.innerHTML = '';
    const filterAll = document.createElement('option');
    filterAll.value = 'all_filter';
    filterAll.textContent = 'ВСЕ СОТРУДНИКИ';
    filterAssignee.appendChild(filterAll);

    const filterCommon = document.createElement('option');
    filterCommon.value = 'all';
    filterCommon.textContent = 'ТОЛЬКО ОБЩИЕ';
    filterAssignee.appendChild(filterCommon);

    for (let i = 0; i < approvedUsers.length; i++) {
        const u = approvedUsers[i];
        const opt1 = document.createElement('option');
        opt1.value = u.id;
        opt1.textContent = u.name + ' (' + u.department + ')';
        taskAssigneeSelect.appendChild(opt1);

        const opt2 = document.createElement('option');
        opt2.value = u.id;
        opt2.textContent = u.name;
        filterAssignee.appendChild(opt2);
    }
}

async function approveUser(userId) {
    try {
        await apiRequest('/api/admin/users/' + userId + '/approve', 'PATCH');
        await loadAdminUsers();
    } catch (err) {
        alert(err.message);
    }
}

async function rejectUser(userId) {
    try {
        await apiRequest('/api/admin/users/' + userId + '/reject', 'PATCH');
        await loadAdminUsers();
    } catch (err) {
        alert(err.message);
    }
}

async function deleteUser(userId) {
    if (!confirm('Удалить учетную запись сотрудника?')) return;
    try {
        await apiRequest('/api/admin/users/' + userId, 'DELETE');
        await loadAdminUsers();
    } catch (err) {
        alert(err.message);
    }
}

function getFilteredDayTasks(dateKey) {
    const cat = filterCategory.value;
    const assigneeFilter = filterAssignee.value;
    const query = searchInput.value.trim().toLowerCase();
    const result = [];

    for (let i = 0; i < tasksList.length; i++) {
        const t = tasksList[i];
        if (t.date !== dateKey) continue;

        const matchCat = cat === 'all' || t.category === cat;
        const matchAssignee = currentUser.role !== 'admin' ||
            assigneeFilter === 'all_filter' ||
            String(t.assigneeId) === String(assigneeFilter);

        const text = (t.title + ' ' + (t.assigneeName || '')).toLowerCase();
        const matchQuery = !query || text.indexOf(query) !== -1;

        if (matchCat && matchAssignee && matchQuery) {
            result.push(t);
        }
    }
    return result;
}

function countDayTasksRaw(dateKey) {
    let count = 0;
    for (let i = 0; i < tasksList.length; i++) {
        if (tasksList[i].date === dateKey) count++;
    }
    return count;
}

async function renderCalendar() {
    monthYearTitle.textContent = MONTH_NAMES[currentMonth] + ' ' + currentYear;
    apiStatus.textContent = 'API: ЗАГРУЗКА...';
    statusDot.className = 'status-dot';

    const prodResult = await fetchProductionMonth(currentYear, currentMonth, currentCountry);
    currentMonthCodes = prodResult.data;
    currentYearHolidays = await fetchPublicHolidays(currentYear, currentCountry);

    if (prodResult.fromApi) {
        apiStatus.textContent = 'API: ONLINE // ' + currentCountry.toUpperCase();
        statusDot.className = 'status-dot online';
    } else {
        apiStatus.textContent = 'API: OFFLINE // ЛОКАЛЬНЫЙ РАСЧЕТ';
        statusDot.className = 'status-dot offline';
    }

    updateStats();
    drawCalendarGrid();
    drawDotMatrix();
    renderMonthHolidays();
    renderSelectedDay();
}

function updateStats() {
    let work = 0;
    let off = 0;
    let shortDays = 0;

    for (let i = 0; i < currentMonthCodes.length; i++) {
        const code = currentMonthCodes[i];
        if (code === '1') {
            off++;
        } else if (code === '2') {
            work++;
            shortDays++;
        } else {
            work++;
        }
    }

    const dailyNorm = weekNorm / 5;
    const totalHours = Math.round((work * dailyNorm - shortDays) * 10) / 10;

    const monthPrefix = currentYear + '-' + (currentMonth + 1 < 10 ? '0' + (currentMonth + 1) : (currentMonth + 1)) + '-';
    let monthTasks = 0;
    for (let i = 0; i < tasksList.length; i++) {
        if (tasksList[i].date.startsWith(monthPrefix)) {
            monthTasks++;
        }
    }

    statWorkDays.textContent = work;
    statOffDays.textContent = off;
    statShortDays.textContent = shortDays;
    statHours.textContent = totalHours + ' ч';
    statTasks.textContent = monthTasks;
}

function drawCalendarGrid() {
    calendarGrid.innerHTML = '';

    const firstWeekDay = new Date(currentYear, currentMonth, 1).getDay();
    const startOffset = firstWeekDay === 0 ? 6 : firstWeekDay - 1;
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
    const hasFilter = filterCategory.value !== 'all' ||
        searchInput.value.trim() !== '' ||
        (currentUser && currentUser.role === 'admin' && filterAssignee.value !== 'all_filter');

    for (let i = 0; i < startOffset; i++) {
        const empty = document.createElement('div');
        empty.className = 'day-cell empty';
        empty.setAttribute('aria-hidden', 'true');
        calendarGrid.appendChild(empty);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = formatDateKey(currentYear, currentMonth, day);
        const code = currentMonthCodes[day - 1] || '0';
        const holiday = currentYearHolidays[dateKey] || '';
        const tasks = getFilteredDayTasks(dateKey);

        const cell = document.createElement('button');
        cell.type = 'button';
        cell.className = 'day-cell';

        if (code === '1') cell.classList.add('day-off');
        if (code === '2') cell.classList.add('day-short');
        if (dateKey === todayKey) cell.classList.add('is-today');
        if (dateKey === selectedDateKey) cell.classList.add('is-selected');
        if (hasFilter && tasks.length === 0) cell.classList.add('is-dimmed');

        const top = document.createElement('div');
        top.className = 'cell-top';

        const num = document.createElement('span');
        num.className = 'cell-num';
        num.textContent = day < 10 ? '0' + day : day;
        top.appendChild(num);

        if (code === '2') {
            const tag = document.createElement('span');
            tag.className = 'cell-tag tag-short';
            tag.textContent = '-1Ч';
            top.appendChild(tag);
        } else if (code === '1' && holiday) {
            const tag = document.createElement('span');
            tag.className = 'cell-tag';
            tag.textContent = 'ПРЗ';
            top.appendChild(tag);
        }

        cell.appendChild(top);

        if (holiday) {
            const hol = document.createElement('span');
            hol.className = 'cell-holiday';
            hol.textContent = holiday;
            hol.title = holiday;
            cell.appendChild(hol);
        }

        if (tasks.length > 0) {
            const wrap = document.createElement('div');
            wrap.className = 'cell-tasks';

            const limit = 2;
            for (let t = 0; t < Math.min(tasks.length, limit); t++) {
                const pill = document.createElement('span');
                pill.className = 'task-pill cat-' + tasks[t].category + ' priority-' + tasks[t].priority;
                pill.textContent = tasks[t].time + ' ' + tasks[t].title;
                wrap.appendChild(pill);
            }

            if (tasks.length > limit) {
                const more = document.createElement('span');
                more.className = 'more-label';
                more.textContent = '+' + (tasks.length - limit) + ' еще';
                wrap.appendChild(more);
            }

            cell.appendChild(wrap);
        }

        cell.addEventListener('click', function () {
            selectDate(dateKey);
        });

        calendarGrid.appendChild(cell);
    }
}

function drawDotMatrix() {
    dotMatrix.innerHTML = '';

    const firstWeekDay = new Date(currentYear, currentMonth, 1).getDay();
    const startOffset = firstWeekDay === 0 ? 6 : firstWeekDay - 1;
    const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();

    for (let i = 0; i < startOffset; i++) {
        const li = document.createElement('li');
        li.className = 'matrix-spacer';
        li.setAttribute('aria-hidden', 'true');
        dotMatrix.appendChild(li);
    }

    for (let day = 1; day <= daysInMonth; day++) {
        const dateKey = formatDateKey(currentYear, currentMonth, day);
        const code = currentMonthCodes[day - 1] || '0';

        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'matrix-dot-btn';
        btn.title = day + ' ' + MONTH_NAMES[currentMonth];
        btn.setAttribute('aria-label', dateKey);

        if (dateKey < todayKey) btn.classList.add('is-past');
        if (code === '1') btn.classList.add('is-off');
        if (code === '2') btn.classList.add('is-short');
        if (countDayTasksRaw(dateKey) > 0) btn.classList.add('has-tasks');
        if (dateKey === selectedDateKey) btn.classList.add('is-selected');

        btn.addEventListener('click', function () {
            selectDate(dateKey);
        });

        li.appendChild(btn);
        dotMatrix.appendChild(li);
    }
}

function selectDate(dateKey) {
    selectedDateKey = dateKey;
    drawCalendarGrid();
    drawDotMatrix();
    renderSelectedDay();
}

function renderSelectedDay() {
    const parts = selectedDateKey.split('-');
    const year = parseInt(parts[0], 10);
    const month = parseInt(parts[1], 10) - 1;
    const day = parseInt(parts[2], 10);
    const dateObj = new Date(year, month, day);

    heroDayNum.textContent = day < 10 ? '0' + day : day;
    heroDayNum.setAttribute('datetime', selectedDateKey);
    heroMonth.textContent = MONTH_NAMES[month];
    heroYear.textContent = year;
    heroWeekday.textContent = WEEKDAYS_SHORT[dateObj.getDay()];

    let dayCode = '0';
    if (year === currentYear && month === currentMonth && currentMonthCodes[day - 1]) {
        dayCode = currentMonthCodes[day - 1];
    } else {
        const w = dateObj.getDay();
        dayCode = (w === 0 || w === 6) ? '1' : '0';
    }

    if (dayCode === '1') {
        selectedDayStatus.textContent = 'ВЫХОДНОЙ';
        selectedDayStatus.className = 'day-badge status-off';
        dayWarning.hidden = false;
    } else if (dayCode === '2') {
        selectedDayStatus.textContent = 'СОКРАЩ. -1Ч';
        selectedDayStatus.className = 'day-badge status-short';
        dayWarning.hidden = true;
    } else {
        selectedDayStatus.textContent = 'РАБОЧИЙ';
        selectedDayStatus.className = 'day-badge';
        dayWarning.hidden = true;
    }

    const holiday = currentYearHolidays[selectedDateKey];
    selectedHolidayName.textContent = holiday ? '// ' + holiday : '';

    renderTaskList();
}

function renderTaskList() {
    taskList.innerHTML = '';
    const tasks = getFilteredDayTasks(selectedDateKey);
    dayTaskCount.textContent = tasks.length;

    if (tasks.length === 0) {
        const li = document.createElement('li');
        li.className = 'empty-note';
        li.textContent = 'Событий на выбранную дату нет.';
        taskList.appendChild(li);
        return;
    }

    tasks.sort(function (a, b) {
        return a.time.localeCompare(b.time);
    });

    for (let i = 0; i < tasks.length; i++) {
        const task = tasks[i];
        const li = document.createElement('li');

        const article = document.createElement('article');
        article.className = 'task-card cat-' + task.category + (task.done ? ' is-done' : '');

        const info = document.createElement('div');

        const title = document.createElement('p');
        title.className = 'task-title';
        title.textContent = (task.priority === 'high' ? '[!] ' : '') + task.title;

        const meta = document.createElement('p');
        meta.className = 'task-meta';
        meta.textContent = task.time + ' // ' + (CATEGORY_LABELS[task.category] || 'Задача') + ' // ' + task.assigneeName;

        info.appendChild(title);
        info.appendChild(meta);

        if (task.createdByRole === 'admin' && task.assigneeId !== currentUser.id) {
            const tag = document.createElement('span');
            tag.className = 'admin-tag';
            tag.textContent = task.assigneeId === 'all' ? 'ОБЩАЯ ОТ АДМИНА' : 'НАЗНАЧЕНО АДМИНОМ';
            info.appendChild(tag);
        }

        const controls = document.createElement('div');
        controls.className = 'task-controls';

        const doneBtn = document.createElement('button');
        doneBtn.type = 'button';
        doneBtn.title = 'Отметить выполненным';
        doneBtn.textContent = task.done ? '↺' : '✓';
        doneBtn.addEventListener('click', function () {
            toggleTask(task.id);
        });
        controls.appendChild(doneBtn);

        const canDelete = currentUser.role === 'admin' || String(task.createdBy) === String(currentUser.id);
        if (canDelete) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn-del';
            delBtn.title = 'Удалить';
            delBtn.textContent = '✕';
            delBtn.addEventListener('click', function () {
                deleteTask(task.id);
            });
            controls.appendChild(delBtn);
        }

        article.appendChild(info);
        article.appendChild(controls);
        li.appendChild(article);
        taskList.appendChild(li);
    }
}

function renderMonthHolidays() {
    monthHolidaysList.innerHTML = '';
    const monthStr = currentMonth + 1 < 10 ? '0' + (currentMonth + 1) : String(currentMonth + 1);
    const prefix = currentYear + '-' + monthStr + '-';
    const dates = Object.keys(currentYearHolidays).sort();
    let count = 0;

    for (let i = 0; i < dates.length; i++) {
        if (dates[i].startsWith(prefix)) {
            const dayNum = dates[i].split('-')[2];
            const li = document.createElement('li');

            const timeEl = document.createElement('time');
            timeEl.setAttribute('datetime', dates[i]);
            timeEl.textContent = dayNum + '.' + monthStr;

            const nameEl = document.createElement('span');
            nameEl.textContent = currentYearHolidays[dates[i]];

            li.appendChild(nameEl);
            li.appendChild(timeEl);
            monthHolidaysList.appendChild(li);
            count++;
        }
    }

    if (count === 0) {
        const li = document.createElement('li');
        li.className = 'empty-note';
        li.textContent = 'Государственных праздников в этом месяце нет.';
        monthHolidaysList.appendChild(li);
    }
}

async function toggleTask(taskId) {
    try {
        await apiRequest('/api/tasks/' + taskId + '/toggle', 'PATCH');
        await loadTasksFromServer();
        renderTaskList();
    } catch (err) {
        alert(err.message);
    }
}

async function deleteTask(taskId) {
    try {
        await apiRequest('/api/tasks/' + taskId, 'DELETE');
        await loadTasksFromServer();
        updateStats();
        drawCalendarGrid();
        drawDotMatrix();
        renderTaskList();
    } catch (err) {
        alert(err.message);
    }
}

function changeMonth(delta) {
    currentMonth += delta;
    if (currentMonth < 0) {
        currentMonth = 11;
        currentYear--;
    } else if (currentMonth > 11) {
        currentMonth = 0;
        currentYear++;
    }
    selectedDateKey = formatDateKey(currentYear, currentMonth, 1);
    renderCalendar();
}

// События авторизации

tabLoginBtn.addEventListener('click', function () { switchAuthTab('login'); });
tabRegBtn.addEventListener('click', function () { switchAuthTab('register'); });

loginForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    hideAuthMessage();

    const login = document.getElementById('loginInput').value.trim();
    const password = document.getElementById('passwordInput').value.trim();

    try {
        const res = await apiRequest('/api/login', 'POST', { login: login, password: password });
        setToken(res.token);
        currentUser = res.user;
        loginForm.reset();
        await openWorkspace();
    } catch (err) {
        showAuthMessage(err.message, false);
    }
});

registerForm.addEventListener('submit', async function (event) {
    event.preventDefault();
    hideAuthMessage();

    const payload = {
        name: document.getElementById('regName').value.trim(),
        department: document.getElementById('regDepartment').value.trim(),
        login: document.getElementById('regLogin').value.trim(),
        password: document.getElementById('regPassword').value.trim()
    };

    try {
        const res = await apiRequest('/api/register', 'POST', payload);
        registerForm.reset();
        switchAuthTab('login');
        showAuthMessage(res.message, true);
    } catch (err) {
        showAuthMessage(err.message, false);
    }
});

document.getElementById('logoutBtn').addEventListener('click', async function () {
    try {
        await apiRequest('/api/logout', 'POST');
    } catch (err) {}
    setToken('');
    showAuthScreen();
});

// События панели администратора и планировщика

adminToggleBtn.addEventListener('click', async function () {
    adminSection.hidden = !adminSection.hidden;
    if (!adminSection.hidden) {
        await loadAdminUsers();
    }
});

document.getElementById('closeAdminBtn').addEventListener('click', function () {
    adminSection.hidden = true;
});

taskForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    const titleInput = document.getElementById('taskTitle');
    const timeInput = document.getElementById('taskTime');
    const categoryInput = document.getElementById('taskCategory');
    const priorityInput = document.getElementById('taskPriority');

    const payload = {
        date: selectedDateKey,
        title: titleInput.value.trim(),
        time: timeInput.value || '10:00',
        category: categoryInput.value,
        priority: priorityInput.value
    };

    if (currentUser.role === 'admin') {
        payload.assigneeId = taskAssigneeSelect.value;
    }

    try {
        await apiRequest('/api/tasks', 'POST', payload);
        titleInput.value = '';
        await loadTasksFromServer();
        updateStats();
        drawCalendarGrid();
        drawDotMatrix();
        renderTaskList();
    } catch (err) {
        alert(err.message);
    }
});

document.getElementById('prevMonthBtn').addEventListener('click', function () { changeMonth(-1); });
document.getElementById('nextMonthBtn').addEventListener('click', function () { changeMonth(1); });
document.getElementById('heroPrevBtn').addEventListener('click', function () { changeMonth(-1); });
document.getElementById('heroNextBtn').addEventListener('click', function () { changeMonth(1); });

document.getElementById('todayBtn').addEventListener('click', function () {
    currentYear = today.getFullYear();
    currentMonth = today.getMonth();
    selectedDateKey = todayKey;
    renderCalendar();
});

countrySelect.addEventListener('change', function () {
    currentCountry = countrySelect.value;
    renderCalendar();
});

normSelect.addEventListener('change', function () {
    weekNorm = parseInt(normSelect.value, 10);
    updateStats();
});

document.getElementById('syncBtn').addEventListener('click', async function () {
    try {
        await apiRequest('/api/calendar/clear-cache', 'POST');
    } catch (err) {}
    await renderCalendar();
});

filterCategory.addEventListener('change', function () {
    drawCalendarGrid();
    renderTaskList();
});

filterAssignee.addEventListener('change', function () {
    drawCalendarGrid();
    renderTaskList();
});

searchInput.addEventListener('input', function () {
    drawCalendarGrid();
    renderTaskList();
});

document.getElementById('exportBtn').addEventListener('click', function () {
    const json = JSON.stringify(tasksList, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'corp-calendar-tasks.json';
    link.click();
    URL.revokeObjectURL(url);
});

document.getElementById('importInput').addEventListener('change', function (event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function (e) {
        try {
            const parsed = JSON.parse(e.target.result);
            await apiRequest('/api/tasks/import', 'POST', { tasks: parsed });
            await loadTasksFromServer();
            updateStats();
            drawCalendarGrid();
            drawDotMatrix();
            renderTaskList();
        } catch (err) {
            alert('Ошибка импорта: ' + err.message);
        }
    };
    reader.readAsText(file);
    event.target.value = '';
});

initApp();