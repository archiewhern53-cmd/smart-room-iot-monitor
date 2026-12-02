const temperatureEl = document.getElementById('temperature');
const humidityEl = document.getElementById('humidity');
const statusEl = document.getElementById('room-status');
const lastUpdateEl = document.getElementById('last-update');
const connectionEl = document.getElementById('connection');
const statusCard = document.getElementById('status-card');
const readingsBody = document.getElementById('readings-body');
const refreshButton = document.getElementById('refresh-now');
const exportButton = document.getElementById('export-csv');
const autoRefreshButton = document.getElementById('auto-refresh');
const errorMessage = document.getElementById('dashboard-error');
const state = {
  history: [],
  selectedHours: 24,
  autoRefresh: true,
  loading: false,
  reloadPending: false
};

function setOnline(online) {
  connectionEl.textContent = online ? 'Live connection' : 'Server offline';
  connectionEl.className = `connection ${online ? 'online' : 'offline'}`;
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(1) : '--';
}

function updateSummary(points) {
  const temperatures = points.map((point) => Number(point.temperature_c)).filter(Number.isFinite);
  const humidities = points.map((point) => Number(point.humidity_percent)).filter(Number.isFinite);
  const average = (values) => values.length
    ? (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1)
    : '--';

  document.getElementById('average-temperature').textContent =
    temperatures.length ? `${average(temperatures)} °C` : '--';
  document.getElementById('peak-temperature').textContent =
    temperatures.length ? `${Math.max(...temperatures).toFixed(1)} °C` : '--';
  document.getElementById('average-humidity').textContent =
    humidities.length ? `${average(humidities)}%` : '--';
  document.getElementById('reading-total').textContent = String(points.length);
}

function renderTable(readings) {
  readingsBody.replaceChildren();
  document.getElementById('table-count').textContent = `Latest ${readings.length}`;

  if (!readings.length) {
    const row = readingsBody.insertRow();
    const cell = row.insertCell();
    cell.colSpan = 4;
    cell.textContent = 'No readings yet';
    return;
  }

  readings.slice().reverse().forEach((reading) => {
    const row = readingsBody.insertRow();
    const timeCell = row.insertCell();
    timeCell.textContent = new Date(reading.recorded_at).toLocaleString();
    row.insertCell().textContent = `${formatNumber(reading.temperature_c)} °C`;
    row.insertCell().textContent = `${formatNumber(reading.humidity_percent)}%`;

    const statusCell = row.insertCell();
    const badge = document.createElement('span');
    badge.className = `badge ${String(reading.status).toLowerCase()}`;
    badge.textContent = reading.status;
    statusCell.appendChild(badge);
  });
}

function setRange(hours) {
  state.selectedHours = hours;
  document.querySelectorAll('.range-button').forEach((button) => {
    const active = Number(button.dataset.hours) === hours;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });

  const label = hours === 168 ? '7 days' : `${hours} hours`;
  document.getElementById('chart-title').textContent = `Last ${label}`;
  loadDashboard();
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const lightMode = theme === 'light';
  const button = document.getElementById('theme-toggle');
  button.textContent = lightMode ? 'Dark theme' : 'Light theme';
  button.setAttribute('aria-label', `Switch to ${lightMode ? 'dark' : 'light'} theme`);
  localStorage.setItem('room-monitor-theme', theme);
  drawChart(state.history);
}

async function loadDashboard() {
  if (state.loading) {
    state.reloadPending = true;
    return;
  }
  state.loading = true;
  refreshButton.disabled = true;
  errorMessage.hidden = true;

  try {
    const healthResponse = await fetch('/api/health');
    if (!healthResponse.ok) throw new Error('Monitor service is unavailable');
    const health = await healthResponse.json();
    document.getElementById('temp-limit').textContent = `Limit: ${health.maxTemperatureC} °C`;
    document.getElementById('humidity-limit').textContent = `Limit: ${health.maxHumidityPercent}%`;

    const [latestResponse, historyResponse, readingsResponse] = await Promise.all([
      fetch('/api/readings/latest'),
      fetch(`/api/readings/history?hours=${state.selectedHours}`),
      fetch('/api/readings?limit=12')
    ]);
    if (!historyResponse.ok) throw new Error('Could not load sensor history');
    if (!readingsResponse.ok) throw new Error('Could not load recent readings');
    if (!latestResponse.ok && latestResponse.status !== 404) {
      throw new Error('Could not load the latest reading');
    }

    const [history, readings] = await Promise.all([
      historyResponse.json(),
      readingsResponse.json()
    ]);
    state.history = history;
    exportButton.disabled = history.length === 0;
    setOnline(true);

    if (latestResponse.status === 404) {
      temperatureEl.textContent = '--';
      humidityEl.textContent = '--';
      statusEl.textContent = 'WAITING';
      statusCard.className = 'card status';
      lastUpdateEl.textContent = 'Waiting for first sensor reading';
    } else {
      const latest = await latestResponse.json();
      temperatureEl.textContent = formatNumber(latest.temperature_c);
      humidityEl.textContent = formatNumber(latest.humidity_percent);
      statusEl.textContent = latest.status;
      statusCard.className = `card status status-${String(latest.status).toLowerCase()}`;
      lastUpdateEl.textContent = `Updated ${new Date(latest.recorded_at).toLocaleString()}`;
    }

    updateSummary(history);
    drawChart(history);
    renderTable(readings);
  } catch (error) {
    setOnline(false);
    errorMessage.textContent = `Dashboard refresh failed: ${error.message}`;
    errorMessage.hidden = false;
  } finally {
    state.loading = false;
    refreshButton.disabled = false;
    if (state.reloadPending) {
      state.reloadPending = false;
      loadDashboard();
    }
  }
}

function exportCsv() {
  if (!state.history.length) return;
  const columns = ['recorded_at', 'temperature_c', 'humidity_percent', 'status'];
  const csvCell = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`;
  const rows = [
    columns.join(','),
    ...state.history.map((reading) => columns.map((column) => csvCell(reading[column])).join(','))
  ];
  const file = new Blob([rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `smart-room-readings-${state.selectedHours}h.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function drawChart(points) {
  const canvas = document.getElementById('history-chart');
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(rect.width * ratio);
  canvas.height = Math.round(rect.height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.scale(ratio, ratio);

  const width = rect.width;
  const height = rect.height;
  const styles = getComputedStyle(document.documentElement);
  const gridColor = styles.getPropertyValue('--chart-grid').trim();
  const textColor = styles.getPropertyValue('--muted').trim();
  const temperatureColor = styles.getPropertyValue('--temperature').trim();
  const humidityColor = styles.getPropertyValue('--humidity').trim();
  const pad = { left: 42, right: 48, top: 14, bottom: 34 };
  const chartWidth = width - pad.left - pad.right;
  const chartHeight = height - pad.top - pad.bottom;

  ctx.clearRect(0, 0, width, height);
  ctx.font = '10px Segoe UI, sans-serif';
  ctx.strokeStyle = gridColor;
  ctx.fillStyle = textColor;

  for (let index = 0; index <= 4; index++) {
    const y = pad.top + chartHeight * index / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.textAlign = 'right';
    ctx.fillText(String(100 - index * 25), pad.left - 8, y + 3);
    ctx.textAlign = 'left';
    ctx.fillText(`${50 - index * 12.5}°`, width - pad.right + 8, y + 3);
  }

  if (!points.length) {
    ctx.fillStyle = textColor;
    ctx.textAlign = 'center';
    ctx.fillText('Waiting for sensor readings', width / 2, height / 2);
    return;
  }

  function plot(key, color, maximum) {
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach((point, index) => {
      const x = pad.left + (points.length === 1 ? chartWidth / 2 : chartWidth * index / (points.length - 1));
      const value = Math.max(0, Math.min(maximum, Number(point[key])));
      const y = pad.top + chartHeight * (1 - value / maximum);
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    points.forEach((point, index) => {
      const x = pad.left + (points.length === 1 ? chartWidth / 2 : chartWidth * index / (points.length - 1));
      const value = Math.max(0, Math.min(maximum, Number(point[key])));
      const y = pad.top + chartHeight * (1 - value / maximum);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  plot('temperature_c', temperatureColor, 50);
  plot('humidity_percent', humidityColor, 100);

  const firstTime = new Date(points[0].recorded_at);
  const lastTime = new Date(points[points.length - 1].recorded_at);
  const timeOptions = state.selectedHours > 24
    ? { month: 'short', day: 'numeric' }
    : { hour: '2-digit', minute: '2-digit' };
  ctx.fillStyle = textColor;
  ctx.textAlign = 'left';
  ctx.fillText(firstTime.toLocaleString([], timeOptions), pad.left, height - 8);
  ctx.textAlign = 'right';
  ctx.fillText(lastTime.toLocaleString([], timeOptions), width - pad.right, height - 8);
}

document.querySelectorAll('.range-button').forEach((button) => {
  button.addEventListener('click', () => setRange(Number(button.dataset.hours)));
});

document.getElementById('theme-toggle').addEventListener('click', () => {
  const theme = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(theme);
});
refreshButton.addEventListener('click', loadDashboard);
exportButton.addEventListener('click', exportCsv);
autoRefreshButton.addEventListener('click', () => {
  state.autoRefresh = !state.autoRefresh;
  autoRefreshButton.textContent = `Auto-refresh: ${state.autoRefresh ? 'On' : 'Off'}`;
  autoRefreshButton.setAttribute('aria-pressed', String(state.autoRefresh));
  if (state.autoRefresh) loadDashboard();
});
window.addEventListener('resize', () => drawChart(state.history));

applyTheme(localStorage.getItem('room-monitor-theme') || 'dark');
loadDashboard();
setInterval(() => {
  if (state.autoRefresh) loadDashboard();
}, 15000);
