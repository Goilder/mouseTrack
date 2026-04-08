const MOCK_DATA = {
    timelineLabels: ['00:00', '04:00', '08:00', '12:00', '16:00', '20:00', '23:59'],
    groupActivity: [12, 8, 42, 33, 66, 91, 47],
    days: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт'],

    mice: [
        {
            id: 'M1', name: 'Мышь #1 (Альфа)',
            states: [28, 12, 95, 105],                 // Еда, Питье, Сон, Бег
            profile: [88, 82, 76, 55],                 // Сила, Скорость, Интеллект, Соц
            weights: [24.3, 24.5, 24.8, 25.0, 25.2],   // Вес 5д: набор
            activityTimeline: [6, 4, 20, 35, 62, 98, 55], // вечерний пик
            distance: 5.9,
            stress: 18
        },
        {
            id: 'M2', name: 'Мышь #2 (Бета)',
            states: [18, 9, 140, 42],                  
            profile: [62, 68, 84, 90],                
            weights: [26.1, 26.0, 26.1, 26.1, 26.0],  
            activityTimeline: [15, 30, 75, 28, 18, 10, 6], 
            distance: 2.2,
            stress: 12
        },
        {
            id: 'M3', name: 'Мышь #3 (Омега)',
            states: [22, 11, 70, 137],                
            profile: [74, 92, 66, 40],                
            weights: [23.8, 23.6, 23.4, 23.5, 23.3],  
            activityTimeline: [20, 12, 85, 40, 90, 45, 70], 
            distance: 7.3,
            stress: 38
        },
        {
            id: 'M4', name: 'Мышь #4 (Гамма)',
            states: [44, 18, 125, 25],                
            profile: [48, 50, 72, 78],                
            weights: [27.2, 27.4, 27.6, 27.9, 28.1],  
            activityTimeline: [12, 8, 10, 22, 35, 60, 30], 
            distance: 1.1,
            stress: 55
        }
    ]
};

class DashboardApp {
    constructor() {

        this.charts = {};
        this.selectedId = 'ALL';

        // Backend base:
        // localStorage.setItem('backend_base','http://localhost:8000')
        this.apiBase = localStorage.getItem('backend_base') || 'http://localhost:8000';

        // Stream endpoint (если появится на бэке):
        // localStorage.setItem('stream_endpoint','/api/v1/streams/analyze')
        this.streamEndpoint = localStorage.getItem('stream_endpoint') || '/api/v1/streams/analyze';

        this.userId = null;
        this.analysisData = null;
        this.selectedMethod = null; // 'file' | 'stream'

        this.init();
    }

    init() {
        document.getElementById('login-form').onsubmit = (e) => {
            e.preventDefault();
            this.hideError('login-error');

            try {
                this.ensureUserId();
                this.showScreen('screen-source');
            } catch (err) {
                this.showError('login-error', err.message || 'Ошибка');
            }
        };

        document.querySelectorAll('.source-card').forEach(card => {
            card.onclick = () => {
                this.hideError('source-error');

                document.querySelectorAll('.source-card').forEach(c => c.classList.remove('selected'));
                card.classList.add('selected');

                this.selectedMethod = card.dataset.method; // file|stream

                document.getElementById('dynamic-inputs').classList.remove('hidden');
                document.getElementById('btn-analyze').classList.remove('hidden');

                const isStream = this.selectedMethod === 'stream';
                document.getElementById('input-stream-container').classList.toggle('hidden', !isStream);
                document.getElementById('input-file-container').classList.toggle('hidden', isStream);

                this.validateAnalyzeReady();
            };
        });

        document.getElementById('video-file').addEventListener('change', () => this.validateAnalyzeReady());
        document.getElementById('stream-url').addEventListener('input', () => this.validateAnalyzeReady());

        document.getElementById('btn-analyze').onclick = async () => {
            this.hideError('source-error');
            if (!this.validateAnalyzeReady()) return;

            document.getElementById('btn-analyze').classList.add('hidden');
            document.getElementById('loader').classList.remove('hidden');

            try {
                let taskId = null;

                if (this.selectedMethod === 'file') {
                    const fileInput = document.getElementById('video-file');
                    const file = fileInput.files && fileInput.files[0];
                    if (!file) throw new Error('Выберите видео-файл');

                    const uploadRes = await this.uploadVideo(file);

                    if (uploadRes.is_duplicate && uploadRes.status === 'completed' && uploadRes.result) {
                        this.analysisData = this.adaptBackendResult(uploadRes.result);
                        this.showScreen('screen-dashboard');
                        this.updateSourceTypeLabel();
                        this.setDashboardStatus(false, '');
                        this.renderAllCharts();
                        this.updateStats();
                        return;
                    }

                    taskId = uploadRes.task_id;
                }

                if (this.selectedMethod === 'stream') {
                    const streamUrl = document.getElementById('stream-url').value.trim();
                    if (!streamUrl) throw new Error('Введите URL потока');

                    try {
                        const res = await this.startStreamAnalysis(streamUrl);
                        taskId = res.task_id || res.taskId || res.id;
                    } catch (err) {
                        const isNotFound =
                            (err && err.status === 404) ||
                            (err && typeof err.message === 'string' && err.message.includes('не найден'));

                        if (isNotFound) {
                            this.showScreen('screen-dashboard');
                            this.updateSourceTypeLabel();
                            this.setDashboardStatus(true, 'Поток выбран. Эндпоинт не настроен — показываем демо-данные.');

                            this.analysisData = MOCK_DATA;
                            this.renderAllCharts();
                            this.updateStats();

                            return;
                        }

                        throw err;
                    }
                }

                if (!taskId) throw new Error('Backend не вернул task_id');

                this.showScreen('screen-dashboard');
                this.updateSourceTypeLabel();
                this.setDashboardStatus(true, 'Источник принят. Ожидаем анализ…');

                const result = await this.waitForResult(taskId);
                this.analysisData = this.adaptBackendResult(result);

                this.setDashboardStatus(false, '');
                this.renderAllCharts();
                this.updateStats();
            } catch (err) {
                this.showScreen('screen-source');
                this.showError('source-error', err.message || 'Ошибка анализа');
            } finally {
                document.getElementById('loader').classList.add('hidden');
                document.getElementById('btn-analyze').classList.remove('hidden');
            }
        };

        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.onclick = () => {
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.selectedId = btn.dataset.id;
                this.updateStats();
                this.renderAllCharts();
            };
        });

        document.getElementById('btn-back').onclick = () => this.showScreen('screen-source');
    }

    showScreen(id) {
        document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
        document.getElementById(id).classList.add('active');
    }

    updateSourceTypeLabel() {
        const el = document.getElementById('source-type-label');
        if (!el) return;

        if (this.selectedMethod === 'stream') {
            el.textContent = 'Источник: Поток';
            return;
        }
        if (this.selectedMethod === 'file') {
            el.textContent = 'Источник: Видео';
            return;
        }
        el.textContent = 'Источник: —';
    }

    validateAnalyzeReady() {
        const btn = document.getElementById('btn-analyze');
        let isReady = false;

        if (this.selectedMethod === 'file') {
            const fileInput = document.getElementById('video-file');
            isReady = !!fileInput.files && fileInput.files.length > 0;
        }

        if (this.selectedMethod === 'stream') {
            const url = document.getElementById('stream-url').value.trim();
            if (url) {
                try {
                    new URL(url);
                    isReady = true;
                } catch {
                    isReady = false;
                }
            }
        }

        btn.disabled = !isReady;
        return isReady;
    }

    updateStats() {
        const data = this.analysisData || MOCK_DATA;

        const title1 = document.getElementById('stat-title-1');
        const title2 = document.getElementById('stat-title-2');
        const title3 = document.getElementById('stat-title-3');

        const nameEl = document.getElementById('subject-name');
        const actEl = document.getElementById('avg-activity');
        const distEl = document.getElementById('total-distance');

        const isStreamMode = this.selectedMethod === 'stream';

        if (isStreamMode) {
            title1.textContent = 'Источник';
            title2.textContent = 'FPS';
            title3.textContent = 'Задержка';

            nameEl.textContent = 'LIVE поток';
            actEl.textContent = '—';
            distEl.textContent = '—';
            return;
        }

        title1.textContent = 'Текущий объект';
        title2.textContent = 'Средняя активность';
        title3.textContent = 'Дистанция (общая)';

        if (this.selectedId === 'ALL') {
            nameEl.textContent = 'Группа А';
            actEl.textContent = '52%';
            distEl.textContent = '14.0 км';
        } else {
            const mouse = data.mice.find(m => m.id === this.selectedId);
            if (!mouse) return;
            nameEl.textContent = mouse.name;
            actEl.textContent = Math.round((mouse.states[3] / 240) * 100) + '%';
            distEl.textContent = mouse.distance + ' км';
        }
    }

    renderAllCharts() {
        const data = this.analysisData || MOCK_DATA;

        Object.values(this.charts).forEach(c => c.destroy());

        const isAll = this.selectedId === 'ALL';
        const mice = isAll ? data.mice : [data.mice.find(m => m.id === this.selectedId)].filter(Boolean);

        const timelineData = (this.selectedId === 'ALL')
            ? data.groupActivity
            : (mice[0] && mice[0].activityTimeline ? mice[0].activityTimeline : data.groupActivity);

        this.charts.timeline = new Chart(document.getElementById('timelineChart'), {
            type: 'line',
            data: {
                labels: data.timelineLabels,
                datasets: [{
                    label: 'Активность %',
                    data: timelineData,
                    borderColor: '#00f0ff',
                    backgroundColor: 'rgba(0, 240, 255, 0.1)',
                    fill: true,
                    tension: 0.4
                }]
            },
            options: this.getChartOptions()
        });

        this.charts.behavior = new Chart(document.getElementById('behaviorBarChart'), {
            type: 'bar',
            data: {
                labels: mice.map(m => m.id),
                datasets: [
                    { label: 'Еда', data: mice.map(m => m.states[0]), backgroundColor: '#ffaa00' },
                    { label: 'Сон', data: mice.map(m => m.states[2]), backgroundColor: '#2e3c54' },
                    { label: 'Бег', data: mice.map(m => m.states[3]), backgroundColor: '#00f0ff' }
                ]
            },
            options: this.getChartOptions(true)
        });

        this.charts.radar = new Chart(document.getElementById('profileRadarChart'), {
            type: 'radar',
            data: {
                labels: ['Сила', 'Скорость', 'Интеллект', 'Социальность'],
                datasets: mice.map(m => ({
                    label: m.id,
                    data: m.profile,
                    borderColor: m.id === 'M1' ? '#00f0ff' : '#ff0055',
                    backgroundColor: 'rgba(0,0,0,0)'
                }))
            },
            options: {
                ...this.getChartOptions(),
                scales: {
                    r: {
                        grid: { color: '#2e3c54' },
                        angleLines: { color: '#2e3c54' },
                        pointLabels: { color: '#94a3b8' },
                        ticks: { display: false }
                    }
                }
            }
        });

        this.charts.weight = new Chart(document.getElementById('weightLineChart'), {
            type: 'line',
            data: {
                labels: data.days,
                datasets: mice.map(m => ({
                    label: m.id,
                    data: m.weights,
                    borderColor: m.id === 'M1' ? '#00f0ff' : '#ff0055',
                    tension: 0.2
                }))
            },
            options: this.getChartOptions()
        });

        this.charts.dist = new Chart(document.getElementById('distanceBarChart'), {
            type: 'bar',
            data: {
                labels: mice.map(m => m.id),
                datasets: [{
                    label: 'км',
                    data: mice.map(m => m.distance),
                    backgroundColor: '#ff0055'
                }]
            },
            options: this.getChartOptions()
        });

        this.charts.stress = new Chart(document.getElementById('stressDoughnutChart'), {
            type: 'doughnut',
            data: {
                labels: mice.map(m => m.id),
                datasets: [{
                    data: mice.map(m => m.stress),
                    backgroundColor: ['#00f0ff', '#ff0055', '#ffaa00', '#2e3c54'],
                    borderWidth: 0
                }]
            },
            options: { ...this.getChartOptions(), cutout: '70%' }
        });
    }

    getChartOptions(stacked = false) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: stacked ? {
                x: { stacked: true, grid: { display: false }, ticks: { color: '#94a3b8' } },
                y: { stacked: true, grid: { color: '#2e3c54' }, ticks: { color: '#94a3b8' } }
            } : {
                x: { grid: { display: false }, ticks: { color: '#94a3b8' } },
                y: { grid: { color: '#2e3c54' }, ticks: { color: '#94a3b8' } }
            }
        };
    }

    ensureUserId() {
        let userId = localStorage.getItem('user_id');
        if (!userId) {
            userId = crypto.randomUUID();
            localStorage.setItem('user_id', userId);
        }
        this.userId = userId;
    }

    async apiFetch(path, options = {}) {
        const res = await fetch(`${this.apiBase}${path}`, options);

        const contentType = res.headers.get('content-type') || '';
        const payload = contentType.includes('application/json')
            ? await res.json().catch(() => null)
            : await res.text().catch(() => null);

        if (!res.ok) {
            const msg =
                payload && payload.error ? payload.error :
                    payload && payload.detail ? JSON.stringify(payload.detail) :
                        `HTTP ${res.status}`;

            const err = new Error(msg);
            err.status = res.status;
            err.payload = payload;
            throw err;
        }

        return payload;
    }

    async uploadVideo(file) {
        if (!this.userId) this.ensureUserId();

        const formData = new FormData();
        formData.append('video', file);
        formData.append('user_id', this.userId);

        return this.apiFetch('/api/v1/videos/upload', {
            method: 'POST',
            body: formData
        });
    }

    async startStreamAnalysis(streamUrl) {

        if (!this.userId) this.ensureUserId();

        const ping = await fetch(`${this.apiBase}${this.streamEndpoint}`, { method: 'OPTIONS' }).catch(() => null);
        if (ping && ping.status === 404) {
            throw new Error(`Эндпоинт потока не найден: ${this.streamEndpoint}. Укажи правильный путь в localStorage (stream_endpoint).`);
        }

        const payloadVariants = [
            { streamUrl, user_id: this.userId },
            { stream_url: streamUrl, user_id: this.userId },
            { url: streamUrl, user_id: this.userId },
            { streamUrl },
            { stream_url: streamUrl },
            { url: streamUrl }
        ];

        let last422 = null;

        for (const body of payloadVariants) {
            try {
                return await this.apiFetch(this.streamEndpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(body)
                });
            } catch (err) {
                if (err && err.status === 422) {
                    last422 = err;
                    continue;
                }
                throw err;
            }
        }

        const detail = last422 && last422.payload && last422.payload.detail
            ? JSON.stringify(last422.payload.detail)
            : 'Проверь ожидаемые поля на бэке';

        throw new Error(`Поток отклонён бэком (422). detail: ${detail}`);
    }

    async waitForResult(taskId) {
        const maxAttempts = 180;
        for (let i = 0; i < maxAttempts; i++) {
            // прогресс
            const status = await this.apiFetch(`/api/v1/tasks/${encodeURIComponent(taskId)}`);
            const progressText = status && status.progress != null
                ? `Прогресс: ${status.progress}%`
                : 'Обработка…';
            this.setDashboardStatus(true, progressText);

            // результат
            const result = await this.apiFetch(`/api/v1/tasks/${encodeURIComponent(taskId)}/result`);
            if (result.status === 'completed' && result.result) return result.result;
            if (result.status === 'failed') throw new Error(result.error_message || 'Ошибка обработки');

            await new Promise(r => setTimeout(r, 1000));
        }

        throw new Error('Время ожидания результата истекло');
    }

    adaptBackendResult(result) {
        const looksLikeDashboard =
            result &&
            Array.isArray(result.timelineLabels) &&
            Array.isArray(result.groupActivity) &&
            Array.isArray(result.days) &&
            Array.isArray(result.mice);

        return looksLikeDashboard ? result : MOCK_DATA;
    }

    showError(id, message) {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = message;
        el.classList.remove('hidden');
    }

    hideError(id) {
        const el = document.getElementById(id);
        if (!el) return;
        el.textContent = '';
        el.classList.add('hidden');
    }

    setDashboardStatus(isVisible, text) {
        const wrap = document.getElementById('dashboard-status');
        const label = document.getElementById('dashboard-status-text');
        if (!wrap || !label) return;

        if (isVisible) {
            label.textContent = text || '...';
            wrap.classList.remove('hidden');
        } else {
            wrap.classList.add('hidden');
        }
    }
}

document.addEventListener('DOMContentLoaded', () => new DashboardApp());