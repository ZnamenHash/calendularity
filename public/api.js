const TOKEN_KEY = 'corp_cal_token';

function getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
}

function setToken(token) {
    if (token) {
        localStorage.setItem(TOKEN_KEY, token);
    } else {
        localStorage.removeItem(TOKEN_KEY);
    }
}

async function apiRequest(url, method, body) {
    const options = {
        method: method || 'GET',
        headers: {
            'Content-Type': 'application/json'
        }
    };

    const token = getToken();
    if (token) {
        options.headers['x-auth-token'] = token;
    }

    if (body) {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(url, options);
    const data = await response.json().catch(function () { return {}; });

    if (!response.ok) {
        throw new Error(data.error || 'Ошибка сервера (' + response.status + ')');
    }

    return data;
}

async function fetchProductionMonth(year, month, country) {
    const url = '/api/calendar/production?year=' + year + '&month=' + month + '&country=' + country;
    try {
        return await apiRequest(url, 'GET');
    } catch (err) {
        const daysCount = new Date(year, month + 1, 0).getDate();
        const fallback = [];
        for (let d = 1; d <= daysCount; d++) {
            const w = new Date(year, month, d).getDay();
            fallback.push(w === 0 || w === 6 ? '1' : '0');
        }
        return { data: fallback, fromApi: false };
    }
}

async function fetchPublicHolidays(year, country) {
    const url = '/api/calendar/holidays?year=' + year + '&country=' + country;
    try {
        return await apiRequest(url, 'GET');
    } catch (err) {
        return {};
    }
}