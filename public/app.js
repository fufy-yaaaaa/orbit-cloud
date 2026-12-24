'use strict';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const state = {
  authenticated: false,
  status: null,
  quickMessages: [],
  heavyMessages: [],
  files: [],
  nvidiaModels: [],
  selectedNvidiaModel: '',
  selectedHeavyModel: '',
  heavyModels: [],
  heavyModelsLoaded: false,
  toastTimer: null
};

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  const response = await fetch(path, { ...options, headers, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.message || data.error || `HTTP ${response.status}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return data;
}

function toast(message) {
  const node = $('#toast');
  node.textContent = message;
  node.classList.add('show');
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => node.classList.remove('show'), 4200);
}

function setServerStatus(status, detail = '') {
  const online = status?.backend === 'online';
  const heavyOnline = status?.heavyAi === 'online';
  const label = online ? (heavyOnline ? 'Kaggle verbunden' : 'Backend online') : 'Offline';
  ['#loginStatusDot', '#sidebarDot', '#topDot'].forEach((selector) => {
    const dot = $(selector);
    if (dot) dot.className = `status-dot ${online ? 'online' : 'offline'}`;
  });
  $('#loginStatusText').textContent = label;
  $('#loginStatusSub').textContent = detail || status?.heavyDetail || 'Netlify Backend wird geprüft.';
  $('#sidebarStatus').textContent = label;
  $('#topStatus').textContent = online ? 'Backend verbunden' : 'Backend offline';
  $('#metricServer').textContent = label;
  $('#quickModelStatus').textContent = status?.quickAi ? 'NVIDIA NIM konfiguriert' : 'NVIDIA API nicht konfiguriert';
  const heavyTitle = heavyOnline ? 'KaggleUI verbunden' : status?.heavyAi === 'unreachable' ? 'Kaggle nicht erreichbar' : 'Notebook nicht verbunden';
  $('#heavyStatusTitle').textContent = heavyTitle;
  $('#heavyStatusDescription').textContent = status?.heavyDetail || 'KaggleUI wurde noch nicht eingerichtet.';
  $('#heavyStatusLabel').textContent = heavyOnline ? 'ONLINE' : 'OFFLINE';
  $('#heavyStatusHint').textContent = heavyOnline ? 'API antwortet' : 'Notebook manuell starten';
  $('#heavyPrompt').disabled = !heavyOnline;
  $('#heavyChatForm button[type="submit"]').disabled = !heavyOnline;
  $('#heavyModelStatus').textContent = heavyOnline ? 'KaggleUI API verbunden' : 'Kaggle-Modell · warte auf Verbindung';
  if (!heavyOnline) {
    state.heavyModelsLoaded = false;
    $('#heavyModelSelect').disabled = true;
    $('#heavyModelSelect').replaceChildren(new Option('Kaggle nicht verbunden', ''));
  }
  $('#bootProgress').style.width = heavyOnline ? '100%' : '0%';
  const quickTag = $('#tab-quick .status-tag');
  if (quickTag) quickTag.textContent = status?.quickAi ? 'READY' : 'NOT CONFIGURED';
  const heavyTag = $('#tab-heavy .chat-header .status-tag');
  if (heavyTag) heavyTag.textContent = heavyOnline ? 'ONLINE' : 'OFFLINE';
}

async function refreshStatus() {
  try {
    const status = await api('/api/status');
    state.status = status;
    setServerStatus(status);
    if (status.heavyAi === 'online') loadHeavyModels();
    return status;
  } catch (error) {
    setServerStatus(null, 'Netlify Backend ist nicht erreichbar.');
    return null;
  }
}

async function loadNvidiaModels() {
  const select = $('#quickModelSelect');
  if (!select) return;
  select.disabled = true;
  select.replaceChildren(new Option('NVIDIA-Modelle werden geladen …', ''));
  try {
    const result = await api('/api/models');
    const models = Array.isArray(result.models) ? result.models : [];
    if (!models.length) {
      throw new Error(result.message || 'Noch keine NVIDIA-Modelle erfolgreich getestet. Die erste tägliche Prüfung muss einmal gestartet werden.');
    }

    state.nvidiaModels = models;
    const savedModel = localStorage.getItem('orbit_nvidia_model') || '';
    select.replaceChildren();
    for (const model of models) {
      const option = new Option(model.name || model.id, model.id);
      select.add(option);
    }
    const selected = models.find((model) => model.id === savedModel) || models[0];
    select.value = selected.id;
    state.selectedNvidiaModel = selected.id;
    select.disabled = false;
    const checkedLabel = result.checkedAt
      ? new Date(result.checkedAt).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' })
      : 'Prüfzeit unbekannt';
    $('#quickModelStatus').textContent = `${models.length} geprüfte Modelle · ${checkedLabel}${result.stale ? ' · Check überfällig' : ''}`;
  } catch (error) {
    select.replaceChildren(new Option('Modellliste nicht verfügbar', ''));
    select.disabled = true;
    $('#quickModelStatus').textContent = 'NVIDIA-Modellliste nicht verfügbar';
    toast(error.message || 'NVIDIA-Modellliste konnte nicht geladen werden.');
  }
}

async function loadHeavyModels() {
  const select = $('#heavyModelSelect');
  if (!select || !state.authenticated || state.heavyModelsLoaded) return;
  select.disabled = true;
  select.replaceChildren(new Option('Modelle werden geladen …', ''));
  try {
    const result = await api('/api/heavy-ai');
    const models = Array.isArray(result.models) ? result.models : [];
    state.heavyModels = models;
    select.replaceChildren();
    if (!models.length) {
      select.add(new Option('Standardmodell (qwen3:8b)', 'qwen3:8b'));
      state.selectedHeavyModel = 'qwen3:8b';
    } else {
      for (const model of models) select.add(new Option(model.name || model.id, model.id));
      const saved = localStorage.getItem('orbit_heavy_model') || '';
      const chosen = models.find((model) => model.id === saved) || models[0];
      select.value = chosen.id;
      state.selectedHeavyModel = chosen.id;
    }
    select.disabled = false;
    state.heavyModelsLoaded = true;
    $('#heavyModelStatus').textContent = `${models.length || 1} verfügbares Modell${models.length === 1 ? '' : 'e'} · KaggleUI`;
  } catch (error) {
    select.replaceChildren(new Option('Standardmodell (qwen3:8b)', 'qwen3:8b'));
    select.value = 'qwen3:8b';
    state.selectedHeavyModel = 'qwen3:8b';
    state.heavyModelsLoaded = true;
    select.disabled = false;
    $('#heavyModelStatus').textContent = 'Modellliste nicht abrufbar · Standardmodell';
  }
}

function showDashboard() {
  $('#loginView').classList.add('hidden');
  $('#appView').classList.remove('hidden');
  state.authenticated = true;
  openTab('overview');
  refreshStatus();
  loadNvidiaModels();
}

function showLogin() {
  state.authenticated = false;
  $('#appView').classList.add('hidden');
  $('#loginView').classList.remove('hidden');
  $('#adminPassword').value = '';
}

function openTab(tab) {
  const titles = { overview: 'Übersicht', quick: 'Quick AI', heavy: 'Heavy AI', drive: 'Cloud Drive' };
  $$('.tab-panel').forEach((panel) => panel.classList.add('hidden'));
  const selected = $(`#tab-${tab}`);
  if (selected) selected.classList.remove('hidden');
  $$('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.tab === tab));
  $('#pageTitle').textContent = titles[tab] || 'Workspace';
  $('#pageEyebrow').textContent = `WORKSPACE / ${tab.toUpperCase()}`;
}

function appendMessage(container, text, type) {
  const wrapper = document.createElement('div');
  wrapper.className = type === 'user' ? 'user-message' : 'assistant-message';
  if (type === 'user') {
    const bubble = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = 'Du';
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    bubble.append(label, paragraph);
    wrapper.append(bubble);
  } else {
    const avatar = document.createElement('span');
    avatar.className = 'message-avatar';
    avatar.textContent = '✦';
    const bubble = document.createElement('div');
    const label = document.createElement('strong');
    label.textContent = 'Orbit AI';
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    bubble.append(label, paragraph);
    wrapper.append(avatar, bubble);
  }
  container.append(wrapper);
  container.scrollTop = container.scrollHeight;
}

function extractAssistantText(data) {
  return data?.choices?.[0]?.message?.content || data?.choices?.[0]?.text || 'Das Modell hat eine leere Antwort zurückgegeben.';
}

async function sendChat(event, mode) {
  event.preventDefault();
  const isQuick = mode === 'quick';
  const input = $(isQuick ? '#quickPrompt' : '#heavyPrompt');
  const container = $(isQuick ? '#quickMessages' : '#heavyMessages');
  const history = isQuick ? state.quickMessages : state.heavyMessages;
  const prompt = input.value.trim();
  if (!prompt) return;
  input.value = '';
  history.push({ role: 'user', content: prompt });
  appendMessage(container, prompt, 'user');
  const submit = input.form.querySelector('button[type="submit"]');
  submit.disabled = true;
  try {
    const endpoint = isQuick ? '/api/quick-ai' : '/api/heavy-ai';
    const data = await api(endpoint, {
      method: 'POST',
      body: JSON.stringify({ messages: history, model: isQuick ? ($('#quickModelSelect')?.value || state.selectedNvidiaModel) : ($('#heavyModelSelect')?.value || state.selectedHeavyModel || 'qwen3:8b') })
    });
    const answer = extractAssistantText(data);
    history.push({ role: 'assistant', content: answer });
    appendMessage(container, answer, 'assistant');
  } catch (error) {
    const message = error.status === 401 ? 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.' : error.message;
    appendMessage(container, message, 'assistant');
    if (error.status === 401) showLogin();
    else toast(message);
  } finally {
    submit.disabled = false;
    input.focus();
  }
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function renderFiles() {
  const list = $('#fileList');
  $('#metricFiles').textContent = `${state.files.length} Dateien`;
  list.replaceChildren();
  if (!state.files.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-files';
    const icon = document.createElement('span'); icon.textContent = '▱';
    const title = document.createElement('strong'); title.textContent = 'Noch keine Cloud-Dateien';
    const description = document.createElement('p'); description.textContent = 'Der Telegram-Speicher wird in einem späteren Modul verbunden.';
    empty.append(icon, title, description); list.append(empty); return;
  }
  state.files.forEach((file, index) => {
    const row = document.createElement('div'); row.className = 'file-row';
    const name = document.createElement('span'); name.className = 'file-name'; name.textContent = `▤ ${file.name}`;
    const size = document.createElement('span'); size.textContent = formatBytes(file.size);
    const type = document.createElement('span'); type.textContent = file.type || 'Datei';
    const remove = document.createElement('button'); remove.className = 'file-remove'; remove.type = 'button'; remove.textContent = '✕';
    remove.addEventListener('click', () => { state.files.splice(index, 1); renderFiles(); });
    row.append(name, size, type, remove); list.append(row);
  });
}

$('#loginForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const password = $('#adminPassword').value;
  const submit = $('#loginForm button[type="submit"]');
  submit.disabled = true;
  try {
    await api('/api/auth', { method: 'POST', body: JSON.stringify({ password }) });
    $('#loginNotice').textContent = 'Erfolgreich angemeldet.';
    showDashboard();
    toast('Sicher angemeldet.');
  } catch (error) {
    $('#loginNotice').textContent = error.message;
    toast(error.message);
  } finally {
    $('#adminPassword').value = '';
    submit.disabled = false;
  }
});

$('#wakeLoginBtn').addEventListener('click', refreshStatus);
$('#wakeDashboardBtn').addEventListener('click', async () => {
  try {
    const result = await api('/api/wake', { method: 'POST', body: '{}' });
    toast(result.message);
    if (result.notebookUrl) window.open(result.notebookUrl, '_blank', 'noopener,noreferrer');
  } catch (error) { toast(error.message); }
});
$('#logoutBtn').addEventListener('click', async () => {
  try { await api('/api/auth', { method: 'DELETE' }); } catch { /* local logout still proceeds */ }
  state.quickMessages = []; state.heavyMessages = [];
  showLogin();
  toast('Abgemeldet.');
});

$$('.nav-item').forEach((button) => button.addEventListener('click', () => openTab(button.dataset.tab)));
$$('[data-go]').forEach((button) => button.addEventListener('click', () => openTab(button.dataset.go)));
$('#quickChatForm').addEventListener('submit', (event) => sendChat(event, 'quick'));
$('#heavyChatForm').addEventListener('submit', (event) => sendChat(event, 'heavy'));
$('#quickModelSelect').addEventListener('change', (event) => {
  state.selectedNvidiaModel = event.target.value;
  if (state.selectedNvidiaModel) localStorage.setItem('orbit_nvidia_model', state.selectedNvidiaModel);
});

$('#heavyModelSelect').addEventListener('change', (event) => {
  state.selectedHeavyModel = event.target.value;
  if (state.selectedHeavyModel) localStorage.setItem('orbit_heavy_model', state.selectedHeavyModel);
});

$('#startAiBtn').addEventListener('click', async () => {
  try {
    const result = await api('/api/wake', { method: 'POST', body: '{}' });
    toast(result.message);
    if (result.notebookUrl) window.open(result.notebookUrl, '_blank', 'noopener,noreferrer');
  } catch (error) { toast(error.message); }
});
$('#stopAiBtn').addEventListener('click', () => toast('Kaggle stellt keinen zuverlässigen öffentlichen Notebook-Shutdown-Endpunkt für diese Integration bereit. Beende die Session im Kaggle Notebook selbst.'));
$('#fallbackConnectBtn').addEventListener('click', () => {
  $('#fallbackKey').value = '';
  toast('BYO-Notebook-Verbindungen werden in einem späteren Modul sicher ergänzt. Bitte hier noch keinen API-Key eingeben.');
});

$('#fileInput').addEventListener('change', async (event) => {
  const selected = [...event.target.files];
  event.target.value = '';
  if (!selected.length) return;
  try {
    await api('/api/files', { method: 'POST', body: JSON.stringify({ action: 'upload', filenames: selected.map((file) => file.name) }) });
  } catch (error) {
    toast(error.message || 'Telegram-Dateispeicher ist noch nicht eingerichtet.');
  }
});

$('#quickPrompt').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('#quickChatForm').requestSubmit(); }
});
$('#heavyPrompt').addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); $('#heavyChatForm').requestSubmit(); }
});

async function initialise() {
  renderFiles();
  try {
    const session = await api('/api/auth');
    if (session.authenticated) showDashboard();
    else { await refreshStatus(); }
  } catch {
    setServerStatus(null, 'Backend nicht erreichbar. Prüfe dein Netlify-Deployment.');
  }
}

initialise();
setInterval(() => { if (state.authenticated) refreshStatus(); }, 30_000);
