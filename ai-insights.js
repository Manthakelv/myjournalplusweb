// MyJournal+ AI Insights frontend.
// Gemini API keys stay on the server only (Vercel Node.js backend).
//
// Signed-in users load the backend URL and free allowance from the management API.
// The constants below are fallbacks for management API outages and local development.

const DEFAULT_BACKEND_URL = 'https://myjournalpluswebai.vercel.app/api/ai-insights';
const DEFAULT_MANAGEMENT_API_URL = 'https://myjournalplus-management.vercel.app';

let BACKEND_AI_INSIGHTS_URL =
  (typeof window !== 'undefined' && window.BACKEND_AI_INSIGHTS_URL) ||
  DEFAULT_BACKEND_URL;
let AI_FREE_LIMIT = 3;

async function loadAdminAIConfig() {
  let managedUrlApplied = false;
  const managementApi =
    (typeof window !== 'undefined' && window.MJ_MANAGEMENT_API_BASE_URL) ||
    DEFAULT_MANAGEMENT_API_URL;
  const user = auth.currentUser;
  if (user) {
    try {
      const response = await fetch(managementApi.replace(/\/$/, '') + '/api/ai/config', {
        headers: { Authorization: 'Bearer ' + (await user.getIdToken()) },
      });
      if (response.ok) {
        const payload = await response.json();
        if (payload && payload.ok && payload.data) {
          const configuredUrl = String(payload.data.aiInsightsBaseUrl || '').trim();
          if (configuredUrl) {
            BACKEND_AI_INSIGHTS_URL = configuredUrl;
            managedUrlApplied = true;
          }
          const freeLimit = Number(payload.data.freeUserLimit);
          if (Number.isInteger(freeLimit) && freeLimit >= 0) AI_FREE_LIMIT = freeLimit;
          window.__mjAiConfig = payload.data;
        }
      } else {
        console.warn('[MyJournal+ AI] Management AI config unavailable:', response.status);
      }
    } catch (error) {
      console.warn('[MyJournal+ AI] Management AI config request failed:', error.message);
    }
  }
  if (!managedUrlApplied && typeof window !== 'undefined' && window.BACKEND_AI_INSIGHTS_URL) {
    BACKEND_AI_INSIGHTS_URL =
      String(window.BACKEND_AI_INSIGHTS_URL).trim() || DEFAULT_BACKEND_URL;
  }
  if (!BACKEND_AI_INSIGHTS_URL) BACKEND_AI_INSIGHTS_URL = DEFAULT_BACKEND_URL;
  console.info('[MyJournal+ AI] Backend endpoint:', BACKEND_AI_INSIGHTS_URL);
}

const firebaseConfig = {
  apiKey: 'AIzaSyAtzbIZvFLQM65QhOwph0PFpO9vOYcYUdE',
  authDomain: 'myjournal-plus.firebaseapp.com',
  databaseURL: 'https://myjournal-plus-default-rtdb.asia-southeast1.firebasedatabase.app',
  projectId: 'myjournal-plus',
  storageBucket: 'myjournal-plus.firebasestorage.app',
  messagingSenderId: '288260274583',
  appId: '1:288260274583:web:9c40aafed9ab9fa30e6cd2',
  measurementId: 'G-MXJ84MJGTR',
};

if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

const chatMessages = document.getElementById('chatMessages');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const clearChatBtn = document.getElementById('clearChatBtn');
const totalEntriesEl = document.getElementById('totalEntries');
const totalMoodsEl = document.getElementById('totalMoods');
const aiContainer = document.querySelector('.ai-container') || document.querySelector('.ai-page');

let currentUser = null;
let userEntries = [];
let userMoods = [];
let conversationContext = '';
let chatHistory = []; // { role: 'user'|'assistant', text, at }
const MAX_STORED_MESSAGES = 80;

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s == null ? '' : String(s);
  return d.innerHTML;
}

function stripMarkdownClient(text) {
  let t = String(text == null ? '' : text);
  t = t.replace(/```[\s\S]*?```/g, function (block) {
    return block.replace(/```\w*\n?/g, '').replace(/```/g, '');
  });
  t = t.replace(/`([^`]+)`/g, '$1');
  t = t.replace(/^#{1,6}\s+/gm, '');
  t = t.replace(/\*\*\*(.+?)\*\*\*/g, '$1');
  t = t.replace(/\*\*(.+?)\*\*/g, '$1');
  t = t.replace(/\*(.+?)\*/g, '$1');
  t = t.replace(/__(.+?)__/g, '$1');
  t = t.replace(/_(.+?)_/g, '$1');
  t = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  t = t.replace(/^[-*_]{3,}\s*$/gm, '');
  return t.trim();
}

/** Safe plain-text renderer: no Markdown, no untrusted HTML */
function formatMessageHtml(text) {
  const plain = stripMarkdownClient(text);
  return escapeHtml(plain).replace(/\n/g, '<br>');
}

function mapAiErrorMessage(code, serverMessage) {
  const c = String(code || '');
  const fallbacks = {
    authentication_required: 'Your session needs refreshing. Please sign in again.',
    invalid_session: 'Your session needs refreshing. Please sign in again.',
    premium_required: serverMessage || 'AI Insights requires an active Premium subscription.',
    free_allowance_exhausted: serverMessage || 'You have used all 3 free AI insights. Upgrade to Premium for expanded daily access.',
    free_limit_reached: serverMessage || 'You have used all free AI insights. Upgrade to Premium to continue.',
    rate_limit_exceeded: 'MyJournal+ AI is experiencing unusually high demand. Please try again in about a minute.',
    provider_busy: 'MyJournal+ AI is experiencing unusually high demand. Please try again later.',
    network_error: 'MyJournal+ AI is temporarily unavailable. Please try again shortly.',
    server_not_configured: 'MyJournal+ AI is temporarily unavailable. Please try again shortly.',
    provider_error: 'We could not complete your insights right now. Your journal entries remain safe.',
    empty_model_response: 'We could not complete your insights right now. Please try a shorter question.',
    origin_not_allowed: 'This website is not authorized to use MyJournal+ AI.',
    prompt_too_long: 'Your request is too long. Shorten the journal text and try again.',
    prompt_required: 'No question was provided.',
  };
  if (fallbacks[c]) return fallbacks[c];
  // Never surface provider names to users
  let m = String(serverMessage || 'Your request could not be completed. Please try again.');
  m = m.replace(/Gemini|Google AI Studio|generativelanguage/gi, 'MyJournal+ AI');
  return m;
}

function addMessage(text, sender = 'assistant', isHtml = false, skipSave = false) {
  if (!chatMessages) return;
  const messageDiv = document.createElement('div');
  messageDiv.className = 'message ' + sender;

  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';
  if (isHtml) contentDiv.innerHTML = text;
  else contentDiv.innerHTML = formatMessageHtml(text);

  messageDiv.appendChild(contentDiv);
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;

  if (!skipSave && (sender === 'user' || sender === 'assistant')) {
    chatHistory.push({ role: sender, text: String(text), at: Date.now() });
    if (chatHistory.length > MAX_STORED_MESSAGES) {
      chatHistory = chatHistory.slice(-MAX_STORED_MESSAGES);
    }
    persistChatDebounced();
  }
}

function addTypingIndicator() {
  if (!chatMessages) return;
  const messageDiv = document.createElement('div');
  messageDiv.className = 'message assistant';
  messageDiv.id = 'typingIndicator';
  const typingDiv = document.createElement('div');
  typingDiv.className = 'typing-indicator';
  typingDiv.setAttribute('role', 'status');
  typingDiv.setAttribute('aria-label', 'AI is thinking');
  typingDiv.innerHTML =
    '<span class="typing-label">AI is thinking</span><span class="typing-dots"><span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span></span>';
  messageDiv.appendChild(typingDiv);
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function removeTypingIndicator() {
  const typing = document.getElementById('typingIndicator');
  if (typing) typing.remove();
}

function showError(message) {
  if (!chatMessages) return;
  const errorDiv = document.createElement('div');
  errorDiv.className = 'error-message';
  errorDiv.textContent = '⚠️ ' + message;
  chatMessages.appendChild(errorDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showSuccess(message) {
  if (!chatMessages) return;
  const successDiv = document.createElement('div');
  successDiv.className = 'success-message';
  successDiv.textContent = '✓ ' + message;
  chatMessages.appendChild(successDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showSimpleDialog(message, opts) {
  opts = opts || {};
  if (typeof showDialog === 'function') {
    showDialog(message, opts);
    return;
  }
  const overlay = document.createElement('div');
  overlay.style.cssText =
    'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  const box = document.createElement('div');
  box.style.cssText =
    'background:#1a1440;border:1px solid rgba(255,255,255,.15);border-radius:16px;padding:24px;max-width:400px;color:#fff;font-family:Inter,system-ui,sans-serif';
  box.innerHTML = '<p style="margin:0 0 16px;line-height:1.5">' + escapeHtml(message) + '</p>';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap';
  (opts.buttons || [{ text: 'OK', onClick: () => {} }]).forEach((b) => {
    const btn = document.createElement('button');
    btn.textContent = b.text;
    btn.className = b.class || 'btn';
    btn.style.cssText =
      'padding:8px 14px;border-radius:10px;border:none;cursor:pointer;font-weight:600;' +
      (b.class && b.class.includes('primary')
        ? 'background:linear-gradient(90deg,#7b6cff,#4dd3ff);color:#041025;'
        : 'background:rgba(255,255,255,.1);color:#fff;');
    btn.onclick = () => {
      document.body.removeChild(overlay);
      if (b.onClick) b.onClick();
    };
    row.appendChild(btn);
  });
  box.appendChild(row);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
}

let persistTimer = null;
function persistChatDebounced() {
  clearTimeout(persistTimer);
  persistTimer = setTimeout(persistChat, 600);
}

async function persistChat() {
  if (!currentUser || !chatHistory.length) return;
  try {
    await db
      .collection('users')
      .doc(currentUser.uid)
      .collection('aiChats')
      .doc('latest')
      .set(
        {
          messages: chatHistory.slice(-MAX_STORED_MESSAGES),
          updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
          messageCount: chatHistory.length,
        },
        { merge: true }
      );
  } catch (e) {
    console.warn('persistChat failed', e);
  }
}

async function loadChatHistory() {
  if (!currentUser || !chatMessages) return;
  try {
    const snap = await db
      .collection('users')
      .doc(currentUser.uid)
      .collection('aiChats')
      .doc('latest')
      .get();
    if (!snap.exists) return;
    const data = snap.data() || {};
    const msgs = Array.isArray(data.messages) ? data.messages : [];
    if (!msgs.length) return;
    chatHistory = msgs;
    chatMessages.innerHTML = '';
    msgs.forEach((m) => {
      if (m && m.text) addMessage(m.text, m.role === 'user' ? 'user' : 'assistant', false, true);
    });
  } catch (e) {
    console.warn('loadChatHistory', e);
  }
}

async function loadUserData() {
  if (!currentUser) return;
  try {
    const entriesSnap = await db
      .collection('users')
      .doc(currentUser.uid)
      .collection('entries')
      .orderBy('createdAt', 'desc')
      .limit(40)
      .get();
    userEntries = entriesSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    let moodsSnap;
    try {
      moodsSnap = await db
        .collection('users')
        .doc(currentUser.uid)
        .collection('moods')
        .orderBy('createdAt', 'desc')
        .limit(30)
        .get();
    } catch (e) {
      moodsSnap = await db.collection('users').doc(currentUser.uid).collection('moods').limit(30).get();
    }
    userMoods = moodsSnap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));

    if (totalEntriesEl) totalEntriesEl.textContent = userEntries.length;
    if (totalMoodsEl) totalMoodsEl.textContent = userMoods.length;
    buildConversationContext();
  } catch (e) {
    console.error('Error loading user data:', e);
    showError('Failed to load your entries. Please refresh.');
  }
}

function buildConversationContext() {
  let context = "You are MyJournal+'s compassionate AI Assistant. Your role is to:\n";
  context += '1. Analyze journal entries to identify patterns, themes, and emotional trends\n';
  context += '2. Track mood data and provide insights about emotional well-being\n';
  context += "3. Offer supportive, non-judgmental guidance based on the user's personal journal\n";
  context += '4. Suggest actionable steps for mental health improvement\n';
  context += '5. Celebrate progress and provide encouragement\n';
  context += '6. Always prioritize mental health and suggest professional help if needed\n\n';
  context += 'IMPORTANT GUIDELINES:\n';
  context += '- Be warm, empathetic, and genuinely supportive\n';
  context += '- Never provide medical advice; suggest professional help when appropriate\n';
  context += '- Use specific examples from their journal when relevant\n';
  context += '- Acknowledge their feelings and validate their experiences\n';
  context += '- Focus on growth, resilience, and positive coping strategies\n';
  context += '- Keep responses concise but meaningful (2-4 short paragraphs max)\n';
  context += '- Respond in plain text only: no Markdown, no asterisks for bold, no hash headings, no backticks\n';
  context += '- You are MyJournal+ AI; never mention other AI providers\n\n';

  if (userEntries.length > 0) {
    context += "USER'S RECENT ENTRIES SUMMARY:\n";
    userEntries.slice(0, 6).forEach((entry, idx) => {
      const title = entry.title || '(Untitled)';
      const raw = (entry.content || entry.body || entry.text || '').replace(/<\/?[^>]+(>|$)/g, '');
      const snippet = raw.substring(0, 160) + (raw.length > 160 ? '...' : '');
      context += `${idx + 1}. "${title}": ${snippet}\n`;
    });
    context += '\n';
  }
  if (userMoods.length > 0) {
    context += "USER'S MOOD HISTORY (Last 10):\n";
    const recentMoods = userMoods.slice(0, 10);
    const moodCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    recentMoods.forEach((mood) => {
      const v = Number(mood.value || mood.mood || mood.score);
      if (moodCounts[v] !== undefined) moodCounts[v]++;
    });
    const moodLabels = { 1: 'Terrible', 2: 'Bad', 3: 'Okay', 4: 'Good', 5: 'Excellent' };
    Object.keys(moodCounts).forEach((value) => {
      if (moodCounts[value] > 0) context += `${moodLabels[value]} (${value}): ${moodCounts[value]} times\n`;
    });
    context += '\n';
  }
  conversationContext = context;
}

async function ensurePremiumAccessOrRedirect() /* free users always reach the API; server enforces 3 */ {
  return new Promise((resolve) => {
    if (!auth) {
      console.warn('Auth not initialized for premium check');
      resolve(true); // still allow — server will auth
      return;
    }
    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        showSimpleDialog('Please sign in to use AI Insights.', {
          buttons: [
            { text: 'Sign in', class: 'btn primary', onClick: () => { window.location.href = 'login.html'; } },
            { text: 'Home', class: 'btn', onClick: () => { window.location.href = 'home.html'; } },
          ],
        });
        return resolve(false);
      }
      try {
        const doc = await db.collection('users').doc(user.uid).get().catch(() => null);
        const data = doc && doc.exists ? doc.data() : {};
        const isPremium = !!(data && (data.isPremium || data.premium));
        let premiumActive = isPremium;
        if (typeof window.MJEntitlement === 'object' && window.MJEntitlement.evaluateEntitlement) {
          const ev = window.MJEntitlement.evaluateEntitlement(data || {});
          premiumActive = !!ev.entitled;
        }
        const freeUsed = Number(data.aiFreeUsed || data.aiFreeUsedCount || data.aiFreeUsageCount || 0) || 0;
        const freeLimit = AI_FREE_LIMIT;
        window.__mjAiAccess = {
          premium: premiumActive,
          freeUsed: freeUsed,
          freeLimit: freeLimit,
          freeRemaining: premiumActive ? null : Math.max(0, freeLimit - freeUsed),
        };
        // CRITICAL: Do NOT block free users here.
        // The AI backend is the only authority for free_allowance_exhausted.
        // Local counters can be stale or include non-AI activity.
        if (!premiumActive && freeUsed > 0) {
          console.info('[MyJournal+ AI] Free tier — used ~' + freeUsed + '/' + freeLimit + ' (server will enforce)');
        }
        resolve(true);
      } catch (e) {
        console.error('access check error', e);
        resolve(true); // fail open to server
      }
    });
  });
}


function showUpgradeOnFreeExhausted(msg) {
  showSimpleDialog(msg || 'You have used all 3 free AI insights. Upgrade to Premium for expanded daily access.', {
    buttons: [
      { text: 'Upgrade', class: 'btn primary', onClick: () => { window.location.href = 'payment.html'; } },
      { text: 'OK', class: 'btn', onClick: () => {} },
    ],
  });
}

async function requestAI(prompt, maxTokens = 800) {
  if (!auth.currentUser) {
    throw new Error('Your session has expired. Sign in again and retry.');
  }

  if (!BACKEND_AI_INSIGHTS_URL || BACKEND_AI_INSIGHTS_URL.includes('YOUR-VERCEL-PROJECT')) {
    throw new Error(
      'AI backend URL is not configured. Open ai-insights.js and set DEFAULT_BACKEND_URL to your Vercel endpoint (e.g. https://xxx.vercel.app/api/ai-insights), or set window.BACKEND_AI_INSIGHTS_URL before the script loads.'
    );
  }

  let response;
  const pageOrigin = window.location.origin;
  const startedAt = Date.now();

  try {
    const idToken = await auth.currentUser.getIdToken();
    response = await fetch(BACKEND_AI_INSIGHTS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + idToken,
      },
      body: JSON.stringify({
        prompt: String(prompt).slice(0, 24000),
        maxTokens: Math.min(6000, Math.max(128, Number(maxTokens) || 800)),
      }),
    });
  } catch (error) {
    // Browsers hide detailed CORS/network failures from JavaScript.
    console.error('[MyJournal+ AI] Network/CORS request failed', {
      endpoint: BACKEND_AI_INSIGHTS_URL,
      pageOrigin,
      errorName: error && error.name ? error.name : 'UnknownError',
      errorMessage: error && error.message ? error.message : String(error),
      elapsedMs: Date.now() - startedAt,
    });

    throw new Error(
      mapAiErrorMessage('network_error', 'MyJournal+ AI is temporarily unavailable. Please try again shortly.')
    );
  }

  let payload = {};
  const rawText = await response.text().catch(() => '');
  try {
    payload = rawText ? JSON.parse(rawText) : {};
  } catch (_) {
    // Non-JSON response (HTML error page, etc.)
    console.error('[MyJournal+ AI] Non-JSON response', {
      status: response.status,
      statusText: response.statusText,
      bodyPreview: rawText.slice(0, 400),
      endpoint: BACKEND_AI_INSIGHTS_URL,
      pageOrigin,
    });
    throw new Error(mapAiErrorMessage('provider_error', 'MyJournal+ AI is temporarily unavailable. Please try again shortly.'));
  }

  if (!response.ok) {
    const code = payload && payload.error ? payload.error : 'http_error';
    const message =
      payload && payload.message ? payload.message : 'The AI service could not complete the request.';
    const requestId = payload && payload.requestId ? payload.requestId : null;

    console.error('[MyJournal+ AI] Backend error response', {
      status: response.status,
      code,
      message,
      requestId,
      endpoint: BACKEND_AI_INSIGHTS_URL,
      pageOrigin,
      elapsedMs: Date.now() - startedAt,
    });

    if (code === 'free_allowance_exhausted' || code === 'free_limit_reached') {
      const m = mapAiErrorMessage(code, message);
      showUpgradeOnFreeExhausted(m);
      throw new Error(m);
    }
    throw new Error(mapAiErrorMessage(code, message));
  }

  const result = payload.text || payload.response || payload.output || '';
  if (!result) {
    throw new Error(mapAiErrorMessage('empty_model_response', 'We could not complete your insights right now. Please try again.'));
  }

  console.info('[MyJournal+ AI] Success', {
    model: payload.model,
    requestId: payload.requestId,
    chars: result.length,
    elapsedMs: Date.now() - startedAt,
  });

  return result;
}

function selectedPeriodData() {
  const periodEl = document.getElementById('insightPeriod');
  const selected = periodEl ? periodEl.value : '30';
  if (selected === 'all') return { entries: userEntries, moods: userMoods, label: 'all available history' };
  const days = Math.max(1, Number(selected) || 30);
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const getTime = (item) => {
    const raw = item.createdAt || item.date || item.timestamp || item.updatedAt;
    if (raw && typeof raw.toDate === 'function') return raw.toDate().getTime();
    if (raw && typeof raw.seconds === 'number') return raw.seconds * 1000;
    if (typeof raw === 'number') return raw < 1e12 ? raw * 1000 : raw;
    const parsed = raw ? Date.parse(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : NaN;
  };
  const within = (item) => {
    const t = getTime(item);
    return !Number.isFinite(t) || t >= cutoff;
  };
  return {
    entries: userEntries.filter(within),
    moods: userMoods.filter(within),
    label: 'the last ' + days + ' days',
  };
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value == null || value === '' ? 'Not enough data yet.' : String(value);
}

function safeJsonFromAI(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const first = cleaned.indexOf('{');
    const last = cleaned.lastIndexOf('}');
    if (first >= 0 && last > first) {
      try {
        return JSON.parse(cleaned.slice(first, last + 1));
      } catch (_) {}
    }
  }
  return null;
}

function renderRecommendations(items) {
  const root = document.getElementById('recommendations');
  if (!root) return;
  const recommendations = Array.isArray(items) ? items.slice(0, 5) : [];
  if (!recommendations.length) {
    root.innerHTML =
      '<div class="recommendation"><div class="recommendation-icon">💡</div><div><h3>Keep reflecting</h3><p>Write one honest sentence about what mattered most today.</p><div class="recommendation-actions"><button type="button" data-action="reflection">Write reflection</button><button type="button" data-action="reminder">Plan a reminder</button></div></div></div>';
    return;
  }
  root.innerHTML = recommendations
    .map((item, index) => {
      const title = escapeHtml(typeof item === 'string' ? item : item.title || 'Reflection idea');
      const description = escapeHtml(
        typeof item === 'string' ? '' : item.description || item.action || 'Try this at your own pace.'
      );
      return (
        '<div class="recommendation"><div class="recommendation-icon">' +
        (index === 0 ? '💡' : '🌱') +
        '</div><div><h3>' +
        title +
        '</h3><p>' +
        description +
        '</p><div class="recommendation-actions"><button type="button" data-action="reflection" data-recommendation="' +
        title +
        '">Write reflection</button><button type="button" data-action="reminder" data-recommendation="' +
        title +
        '">Plan a reminder</button></div></div></div>'
      );
    })
    .join('');
}

async function generateInsights() {
  const button = document.getElementById('generateInsightsBtn');
  if (!button || button.disabled) return;
  const original = button.innerHTML;
  const { entries, moods, label } = selectedPeriodData();
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.innerHTML = '<span class="button-spinner" aria-hidden="true"></span> Analyzing…';
  setText('aiSummary', 'AI is reviewing your journal and mood data…');
  setText('emotionalInsight', 'Analyzing emotional patterns…');
  setText('themesInsight', 'Finding recurring themes…');
  setText('moodInsight', 'Reviewing mood trends…');
  setText('growthInsight', 'Looking for signs of progress…');
  const chart = document.getElementById('moodChart');
  if (chart) chart.textContent = 'Preparing your mood visualization…';

  addTypingIndicator();
  try {
    const entryData = entries.slice(0, 35).map((e) => ({
      title: String(e.title || 'Untitled').slice(0, 100),
      content: String(e.content || e.body || e.text || '')
        .replace(/<\/?[^>]+(>|$)/g, '')
        .slice(0, 900),
      date: String(
        e.createdAt && e.createdAt.toDate ? e.createdAt.toDate().toISOString() : e.date || ''
      ).slice(0, 40),
    }));
    const moodData = moods.slice(0, 60).map((m) => ({
      value: Number(m.value || m.mood || m.score),
      date: String(
        m.createdAt && m.createdAt.toDate ? m.createdAt.toDate().toISOString() : m.date || ''
      ).slice(0, 40),
      note: String(m.note || m.notes || '').slice(0, 200),
    }));
    const prompt =
      conversationContext +
      '\nAnalyze only the user data supplied below for ' +
      label +
      '. Return ONLY valid JSON with keys summary, emotionalInsight, themesInsight, moodInsight, growthInsight, moodTrendLabel, recommendations (array of objects with title and description), themes (array of strings), and practicalNextStep. Be compassionate and avoid diagnosing or claiming certainty. If data is limited, state that clearly. Do not invent patterns unsupported by data.\nUSER DATA:\n' +
      JSON.stringify({ entries: entryData, moods: moodData });
    const raw = await requestAI(prompt, 4000);
    const data = safeJsonFromAI(raw);
    if (!data) {
      setText('aiSummary', raw);
      setText('emotionalInsight', 'See the summary above for the generated analysis.');
      setText('themesInsight', 'Ask the assistant to list recurring themes for a more focused breakdown.');
      setText(
        'moodInsight',
        moods.length ? 'Your available mood logs were included in the analysis.' : 'No mood logs were found in this period.'
      );
      setText('growthInsight', 'Use the summary above as a starting point for reflection.');
      renderRecommendations([
        {
          title: 'Reflect on the analysis',
          description: 'Write down one observation that feels accurate and one question you want to explore.',
        },
      ]);
      addMessage(
        'Your journal analysis is ready. I could not format every section automatically, so the main summary is shown in the overview.',
        'assistant'
      );
    } else {
      setText('aiSummary', data.summary || 'The AI did not provide a summary.');
      setText('emotionalInsight', data.emotionalInsight || 'Not enough data to identify an emotional pattern.');
      setText('themesInsight', data.themesInsight || 'Not enough data to identify recurring themes.');
      setText('moodInsight', data.moodInsight || 'Not enough mood data to identify a trend.');
      setText('growthInsight', data.growthInsight || 'More reflections over time may help reveal growth patterns.');
      setText('moodTrendLabel', data.moodTrendLabel || 'Based on available data');
      const themesEl = document.getElementById('themeList');
      if (themesEl) {
        const themes = Array.isArray(data.themes) ? data.themes.slice(0, 8) : [];
        themesEl.innerHTML = themes.length
          ? themes
              .map(
                (theme, i) =>
                  '<div class="theme-row"><span class="theme-name">' +
                  escapeHtml(theme) +
                  '</span><span class="theme-frequency">' +
                  (i + 1) +
                  '</span><span class="theme-trend">Observed</span></div>'
              )
              .join('')
          : '<div class="theme-row"><span class="theme-name">No clear themes yet</span><span class="theme-frequency">—</span><span class="theme-trend">Keep journaling</span></div>';
      }
      renderRecommendations(data.recommendations);
      addMessage(
        'Your journal insights are ready. I have updated the overview, key insights, themes, and recommendations using the available data.',
        'assistant'
      );
    }
    renderMoodSummary(moods);
  } catch (error) {
    console.error('Generate insights failed:', error);
    showError(error.message || 'Unable to generate insights. Please try again.');
    setText('aiSummary', 'We could not generate insights. Check your AI connection and try again.');
  } finally {
    removeTypingIndicator();
    button.disabled = false;
    button.removeAttribute('aria-busy');
    button.innerHTML = original;
  }
}

function renderMoodSummary(moods) {
  const valid = moods
    .map((m) => Number(m.value || m.mood || m.score))
    .filter((v) => Number.isFinite(v) && v >= 1 && v <= 5);
  const avg = valid.length ? valid.reduce((a, b) => a + b, 0) / valid.length : null;
  setText('averageMood', avg == null ? '—' : avg.toFixed(1) + ' / 5');
  setText('positiveMood', valid.length ? Math.round((valid.filter((v) => v >= 4).length / valid.length) * 100) + '%' : '—');
  const variance =
    valid.length && avg != null ? valid.reduce((sum, v) => sum + Math.pow(v - avg, 2), 0) / valid.length : null;
  setText('moodVariation', variance == null ? '—' : Math.sqrt(variance).toFixed(2));
  setText('overallMood', avg == null ? '—' : avg >= 4 ? 'Positive' : avg >= 3 ? 'Mixed' : 'Low');
  setText('moodStability', valid.length < 2 ? 'More data needed' : Math.sqrt(variance) < 0.8 ? 'Fairly steady' : 'Variable');
  setText('journalConsistency', userEntries.length ? userEntries.length + ' entries' : 'Start journaling');
  setText('growthScore', userEntries.length >= 10 ? 'Building' : userEntries.length >= 3 ? 'Emerging' : 'Early stage');
  const chart = document.getElementById('moodChart');
  if (!chart) return;
  if (!valid.length) {
    chart.textContent = 'Add mood logs to see a mood visualization.';
    return;
  }
  const counts = [1, 2, 3, 4, 5].map((n) => valid.filter((v) => v === n).length);
  chart.innerHTML =
    '<div class="mood-bars" role="img" aria-label="Mood log counts from 1 to 5">' +
    counts
      .map(
        (count, i) =>
          '<div class="mood-bar-column"><div class="mood-bar-count">' +
          count +
          '</div><div class="mood-bar" style="height:' +
          Math.max(6, (count / Math.max(...counts)) * 100) +
          '%"></div><span>' +
          (i + 1) +
          '/5</span></div>'
      )
      .join('') +
    '</div>';
}

async function sendMessage(presetText) {
  const text = (presetText != null ? String(presetText) : (userInput && userInput.value) || '').trim();
  if (!text) return;
  if (userInput) {
    userInput.value = '';
    userInput.style.height = 'auto';
  }
  addMessage(text, 'user');
  addTypingIndicator();
  if (sendBtn) sendBtn.disabled = true;

  try {
    const recentTurns = chatHistory
      .slice(-8)
      .map((m) => (m.role === 'user' ? 'User: ' : 'Assistant: ') + m.text)
      .join('\n');
    const systemPrompt =
      conversationContext +
      (recentTurns ? '\nRecent conversation:\n' + recentTurns + '\n' : '') +
      '\nUser question: ' +
      text +
      '\n\nProvide a warm, supportive response (concise).';

    const responseText = await requestAI(systemPrompt, 3000);

    removeTypingIndicator();
    addMessage(responseText, 'assistant');
  } catch (error) {
    removeTypingIndicator();
    console.error('Error calling AI:', error);
    showError(
      'AI request failed: ' + (error && error.message ? error.message.slice(0, 280) : 'Please try again later.')
    );
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

sendBtn && sendBtn.addEventListener('click', () => sendMessage());
const generateInsightsBtn = document.getElementById('generateInsightsBtn');
generateInsightsBtn && generateInsightsBtn.addEventListener('click', generateInsights);
document.querySelectorAll('.quick-btn').forEach((button) => {
  button.type = 'button';
  button.addEventListener('click', () => {
    const prompt = button.getAttribute('data-prompt') || button.textContent.trim();
    if (prompt) {
      sendMessage(prompt);
      if (chatMessages) chatMessages.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });
});
const recommendationsRoot = document.getElementById('recommendations');
recommendationsRoot &&
  recommendationsRoot.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-action]');
    if (!button) return;
    const idea = button.getAttribute('data-recommendation') || 'my personal wellbeing';
    if (button.dataset.action === 'reflection') {
      sendMessage(
        'Help me write a thoughtful journal reflection about this recommendation: ' +
          idea +
          '. Give me a few prompts and a short fill-in template.'
      );
    } else if (button.dataset.action === 'reminder') {
      sendMessage(
        'Help me turn this recommendation into a realistic reminder: ' +
          idea +
          '. Suggest a reminder title, a suitable time, and a small action. Be clear that you are helping me plan it, not setting a device reminder.'
      );
    }
    if (chatMessages) chatMessages.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
if (userInput) {
  userInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
  userInput.addEventListener('input', () => {
    userInput.style.height = 'auto';
    userInput.style.height = Math.min(userInput.scrollHeight, 120) + 'px';
  });
}

clearChatBtn &&
  clearChatBtn.addEventListener('click', async () => {
    if (!confirm('Clear all chat messages? This removes saved history too.')) return;
    chatHistory = [];
    if (chatMessages) {
      chatMessages.innerHTML =
        '<div class="message system"><div class="message-content">👋 Welcome to your AI Journal Assistant! I\'m here to help you analyze your entries, understand your moods, and provide personalized insights for your mental wellbeing.</div></div>';
    }
    if (currentUser) {
      try {
        await db.collection('users').doc(currentUser.uid).collection('aiChats').doc('latest').delete();
      } catch (e) {
        /* ok */
      }
    }
    showSuccess('Chat cleared');
  });

// FAQ / quick prompts
document.querySelectorAll('.faq-item').forEach((item) => {
  item.addEventListener('click', (event) => {
    if (event.target.closest('a,button')) return;
    const q = item.getAttribute('data-faq') || item.textContent;
    if (q) sendMessage(q);
  });
});

(async function initPage() {
  const allowed = await ensurePremiumAccessOrRedirect();
  if (!allowed) {
    // Only blocked when not signed in — free users always load the page and hit the API.
    if (aiContainer) {
      aiContainer.innerHTML = `<div class="ai-premium-gate" style="padding:28px;max-width:520px;margin:40px auto;text-align:center">
        <div style="font-size:2.5rem;margin-bottom:12px">🔐</div>
        <h2 style="margin:0 0 8px">Sign in required</h2>
        <p style="color:var(--muted,rgba(255,255,255,.6));line-height:1.6">Sign in to use AI Insights. Free accounts include ${AI_FREE_LIMIT} requests; Premium has a daily request allowance.</p>
        <p style="margin-top:18px;display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <a href="login.html" class="btn primary" style="text-decoration:none;padding:10px 18px;border-radius:12px;background:linear-gradient(90deg,#7b6cff,#4dd3ff);color:#041025;font-weight:700">Sign in</a>
          <a href="home.html" class="btn" style="text-decoration:none;padding:10px 18px;border-radius:12px;background:rgba(255,255,255,.08);color:#fff">Back</a>
        </p>
      </div>`;
    }
    return;
  }

  auth.onAuthStateChanged(async (user) => {
    if (!user) return;
    currentUser = user;
    await loadAdminAIConfig();
    await loadUserData();
    renderMoodSummary(userMoods);
    await loadChatHistory();
    if (!chatHistory.length) {
      if (userEntries.length === 0 && userMoods.length === 0) {
        addMessage(
          "Welcome! I notice you don't have any entries yet. Start journaling, and I'll help you gain insights about your thoughts, feelings, and growth. 📝",
          'assistant'
        );
      } else {
        addMessage(
          `Great to see you again! I've reviewed your ${userEntries.length} entries and ${userMoods.length} mood logs. Ask me anything about your journal journey, and I'll provide personalized insights. 🌟`,
          'assistant'
        );
      }
    }
  });
})();
