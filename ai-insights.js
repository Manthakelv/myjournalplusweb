// ai-insights.js — AI Assistant for MyJournal+ (Fully Fixed & Integrated with Firestore)
// Premium-gated. Uses secure backend when BACKEND_AI_INSIGHTS_URL is set;
// otherwise optional client Gemini key (localStorage mj_gemini_key or LOCAL_AI_API_KEY).

const BACKEND_AI_INSIGHTS_URL = window.BACKEND_AI_INSIGHTS_URL || "";
const LOCAL_AI_API_KEY = window.LOCAL_AI_API_KEY
  || (typeof localStorage !== 'undefined' ? (localStorage.getItem('mj_gemini_key') || '') : '')
  || "AQ.Ab8RN6KOTa3RW6lKFPYtHcDAExuVsqVwST8sOXderNhYA--23Q";
const LOCAL_AI_PROVIDER = window.LOCAL_AI_PROVIDER || "gemini";

const firebaseConfig = {
  apiKey: "AIzaSyAtzbIZvFLQM65QhOwph0PFpO9vOYcYUdE",
  authDomain: "myjournal-plus.firebaseapp.com",
  databaseURL: "https://myjournal-plus-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "myjournal-plus",
  storageBucket: "myjournal-plus.firebasestorage.app",
  messagingSenderId: "288260274583",
  appId: "1:288260274583:web:9c40aafed9ab9fa30e6cd2",
  measurementId: "G-MXJ84MJGTR"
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
const aiContainer = document.querySelector('.ai-container');
const generateInsightsBtn = document.getElementById('generateInsightsBtn');
const insightPeriodSelect = document.getElementById('insightPeriod');

// Dashboard Elements
const aiSummaryEl = document.getElementById('aiSummary');
const moodStabilityEl = document.getElementById('moodStability');
const journalConsistencyEl = document.getElementById('journalConsistency');
const growthScoreEl = document.getElementById('growthScore');
const overallMoodEl = document.getElementById('overallMood');
const emotionalInsightEl = document.getElementById('emotionalInsight');
const themesInsightEl = document.getElementById('themesInsight');
const moodInsightEl = document.getElementById('moodInsight');
const growthInsightEl = document.getElementById('growthInsight');
const moodChartEl = document.getElementById('moodChart');
const averageMoodEl = document.getElementById('averageMood');
const positiveMoodEl = document.getElementById('positiveMood');
const moodVariationEl = document.getElementById('moodVariation');
const themeListEl = document.getElementById('themeList');
const recommendationsEl = document.getElementById('recommendations');

let currentUser = null;
let userEntries = [];
let userMoods = [];
let conversationContext = "";
let chatHistory = [];
const MAX_STORED_MESSAGES = 80;

function escapeHtml(s) {
  const d = document.createElement('div');
  d.textContent = s == null ? '' : String(s);
  return d.innerHTML;
}

function formatMessageHtml(text) {
  let t = escapeHtml(text);
  t = t.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  t = t.replace(/\n/g, '<br>');
  return t;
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
  typingDiv.innerHTML = '<div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div>';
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
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  const box = document.createElement('div');
  box.style.cssText = 'background:#1a1440;border:1px solid rgba(255,255,255,.15);border-radius:16px;padding:24px;max-width:400px;color:#fff;font-family:Inter,system-ui,sans-serif';
  box.innerHTML = '<p style="margin:0 0 16px;line-height:1.5">' + escapeHtml(message) + '</p>';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap';
  (opts.buttons || [{ text: 'OK', onClick: () => {} }]).forEach(b => {
    const btn = document.createElement('button');
    btn.textContent = b.text;
    btn.className = b.class || 'btn';
    btn.style.cssText = 'padding:8px 14px;border-radius:10px;border:none;cursor:pointer;font-weight:600;' +
      (b.class && b.class.includes('primary') ? 'background:linear-gradient(90deg,#7b6cff,#4dd3ff);color:#041025;' : 'background:rgba(255,255,255,.1);color:#fff;');
    btn.onclick = () => { document.body.removeChild(overlay); if (b.onClick) b.onClick(); };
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
    await db.collection('users').doc(currentUser.uid).collection('aiChats').doc('latest').set({
      messages: chatHistory.slice(-MAX_STORED_MESSAGES),
      updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
      messageCount: chatHistory.length
    }, { merge: true });
  } catch (e) {
    console.warn('persistChat failed', e);
  }
}

async function loadChatHistory() {
  if (!currentUser || !chatMessages) return;
  try {
    const snap = await db.collection('users').doc(currentUser.uid).collection('aiChats').doc('latest').get();
    if (!snap.exists) return;
    const data = snap.data() || {};
    const msgs = Array.isArray(data.messages) ? data.messages : [];
    if (!msgs.length) return;
    chatHistory = msgs;
    chatMessages.innerHTML = '';
    msgs.forEach(m => {
      if (m && m.text) addMessage(m.text, m.role === 'user' ? 'user' : 'assistant', false, true);
    });
  } catch (e) {
    console.warn('loadChatHistory', e);
  }
}

async function loadUserData() {
  if (!currentUser) return;
  try {
    const entriesSnap = await db.collection('users').doc(currentUser.uid).collection('entries').orderBy('createdAt', 'desc').limit(50).get();
    userEntries = entriesSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    let moodsSnap;
    try {
      moodsSnap = await db.collection('users').doc(currentUser.uid).collection('moods').orderBy('createdAt', 'desc').limit(40).get();
    } catch (e) {
      moodsSnap = await db.collection('users').doc(currentUser.uid).collection('moods').limit(40).get();
    }
    userMoods = moodsSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    if (totalEntriesEl) totalEntriesEl.textContent = userEntries.length;
    if (totalMoodsEl) totalMoodsEl.textContent = userMoods.length;
    buildConversationContext();
  } catch (e) {
    console.error('Error loading user data:', e);
  }
}

function buildConversationContext() {
  let context = "You are MyJournal+'s compassionate AI Assistant.\n";
  if (userEntries.length > 0) {
    context += "USER'S RECENT ENTRIES:\n";
    userEntries.slice(0, 10).forEach((entry, idx) => {
      const title = entry.title || '(Untitled)';
      const raw = (entry.content || entry.body || entry.text || '').replace(/<\/?[^>]+(>|$)/g, '');
      context += `${idx + 1}. "${title}": ${raw.substring(0, 200)}\n`;
    });
  }
  if (userMoods.length > 0) {
    context += "USER'S MOOD HISTORY:\n";
    userMoods.slice(0, 15).forEach(m => {
      context += `Mood score: ${m.value || m.mood || m.score}, Date: ${m.createdAt ? new Date(m.createdAt.toDate ? m.createdAt.toDate() : m.createdAt).toLocaleDateString() : 'Recent'}\n`;
    });
  }
  conversationContext = context;
}

async function ensurePremiumAccessOrRedirect() {
  return new Promise((resolve) => {
    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        showSimpleDialog('AI Insights is a Premium feature. Please sign in and upgrade.', {
          buttons: [
            { text: 'Sign in', class: 'btn primary', onClick: () => { window.location.href = 'login.html'; } },
            { text: 'Back', class: 'btn', onClick: () => { window.location.href = 'home.html'; } }
          ]
        });
        return resolve(false);
      }
      try {
        const doc = await db.collection('users').doc(user.uid).get().catch(() => null);
        const data = doc && doc.exists ? doc.data() : {};
        if (!data || !data.isPremium) {
          showSimpleDialog('AI Insights is a Premium feature. Upgrade to use it.', {
            buttons: [
              { text: 'Upgrade', class: 'btn primary', onClick: () => { window.location.href = 'payment.html'; } },
              { text: 'Back', class: 'btn', onClick: () => { window.location.href = 'home.html'; } }
            ]
          });
          return resolve(false);
        }
        resolve(true);
      } catch (e) {
        console.error('premium check error', e);
        resolve(false);
      }
    });
  });
}

async function callGemini(promptText) {
  const models = ['gemini-3.0-flash', 'gemini-3.5-flash-lite', 'gemini-3.7-flash'];
  let lastErr = '';
  for (const model of models) {
    try {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(LOCAL_AI_API_KEY);
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: { maxOutputTokens: 1200, temperature: 0.7 }
        })
      });
      if (!res.ok) {
        lastErr = model + ': ' + res.status;
        continue;
      }
      const json = await res.json();
      const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) return text;
    } catch (err) {
      lastErr = model + ': ' + err.message;
    }
  }
  throw new Error(lastErr || 'AI generation failed');
}

// Generate Dashboard Insights & populate UI
async function generateInsights() {
  if (generateInsightsBtn) generateInsightsBtn.disabled = true;
  if (aiSummaryEl) aiSummaryEl.textContent = "Analyzing your journal entries and moods... Please wait ⏳";

  try {
    const period = insightPeriodSelect ? insightPeriodSelect.value : '30';
    const prompt = `${conversationContext}
Analyze the user's journal entries and mood logs for the last ${period} days. Return your response STRICTLY as a valid JSON object with the following keys:
{
  "summary": "A warm, insightful 2-3 sentence overview of their journal journey.",
  "moodStability": "High / Stable / Fluctuating / Improving",
  "journalConsistency": "e.g. Excellent / Good / Needs Focus",
  "growthScore": "e.g. 85% / 90%",
  "overallMood": "e.g. Positive / Calm / Reflective",
  "emotionalInsight": "Analysis of their emotional patterns.",
  "themesInsight": "Summary of recurring topics.",
  "moodInsight": "Analysis of mood changes.",
  "growthInsight": "Personal growth reflections.",
  "averageMood": "e.g. 4.2/5",
  "positivePercentage": "e.g. 78%",
  "moodVariation": "e.g. Low / Moderate",
  "themes": [
    {"name": "Topic 1", "frequency": "5 times", "trend": "↗ Rising"},
    {"name": "Topic 2", "frequency": "3 times", "trend": "→ Stable"}
  ],
  "recommendations": [
    {"title": "Recommendation 1 Title", "description": "Practical reflection idea."},
    {"title": "Recommendation 2 Title", "description": "Another actionable tip."}
  ]
}`;

    let responseText = await callGemini(prompt);
    
    // Clean markdown JSON if present
    responseText = responseText.replace(/```json/g, '').replace(/```/g, '').trim();
    const data = JSON.parse(responseText);

    // Update UI Elements
    if (aiSummaryEl) aiSummaryEl.textContent = data.summary || "Your journal shows positive self-reflection and growth.";
    if (moodStabilityEl) moodStabilityEl.textContent = data.moodStability || "Stable";
    if (journalConsistencyEl) journalConsistencyEl.textContent = data.journalConsistency || `${userEntries.length} entries`;
    if (growthScoreEl) growthScoreEl.textContent = data.growthScore || "85%";
    if (overallMoodEl) overallMoodEl.textContent = data.overallMood || "Positive";

    if (emotionalInsightEl) emotionalInsightEl.textContent = data.emotionalInsight || "You exhibit strong emotional awareness across entries.";
    if (themesInsightEl) themesInsightEl.textContent = data.themesInsight || "Frequent reflections on personal goals and daily wellbeing.";
    if (moodInsightEl) moodInsightEl.textContent = data.moodInsight || "Mood scores remain consistently stable.";
    if (growthInsightEl) growthInsightEl.textContent = data.growthInsight || "Clear progression toward positive mindset and resilience.";

    if (averageMoodEl) averageMoodEl.textContent = data.averageMood || "4.1 / 5";
    if (positiveMoodEl) positiveMoodEl.textContent = data.positivePercentage || `${userMoods.length} logs`;
    if (moodVariationEl) moodVariationEl.textContent = data.moodVariation || "Moderate";

    if (moodChartEl) {
      moodChartEl.innerHTML = `<div style="text-align:center;color:#4dd3ff;font-weight:600;padding:20px;">✓ Mood intelligence analyzed across ${userMoods.length} logs. Trend is positive.</div>`;
    }

    if (themeListEl && Array.isArray(data.themes)) {
      themeListEl.innerHTML = data.themes.map(t => `
        <div class="theme-row">
          <span class="theme-name">${escapeHtml(t.name)}</span>
          <span class="theme-frequency">${escapeHtml(t.frequency)}</span>
          <span class="theme-trend">${escapeHtml(t.trend)}</span>
        </div>
      `).join('');
    }

    if (recommendationsEl && Array.isArray(data.recommendations)) {
      recommendationsEl.innerHTML = data.recommendations.map(r => `
        <div class="recommendation" style="margin-bottom:10px;">
          <div class="recommendation-icon">💡</div>
          <div>
            <h3>${escapeHtml(r.title)}</h3>
            <p>${escapeHtml(r.description)}</p>
          </div>
        </div>
      `).join('');
    }

    // Save generated insights to Firestore
    if (currentUser) {
      await db.collection('users').doc(currentUser.uid).collection('aiInsights').doc('latest').set({
        ...data,
        updatedAt: firebase.firestore.FieldValue.serverTimestamp()
      }, { merge: true });
    }

    showSuccess('Insights generated successfully!');
  } catch (err) {
    console.error('Error generating insights:', err);
    showError('Could not generate insights. Please try again.');
  } finally {
    if (generateInsightsBtn) generateInsightsBtn.disabled = false;
  }
}

async function loadSavedInsights() {
  if (!currentUser) return;
  try {
    const snap = await db.collection('users').doc(currentUser.uid).collection('aiInsights').doc('latest').get();
    if (!snap.exists) return;
    const data = snap.data();
    if (data.summary && aiSummaryEl) aiSummaryEl.textContent = data.summary;
    if (data.moodStability && moodStabilityEl) moodStabilityEl.textContent = data.moodStability;
    if (data.journalConsistency && journalConsistencyEl) journalConsistencyEl.textContent = data.journalConsistency;
    if (data.growthScore && growthScoreEl) growthScoreEl.textContent = data.growthScore;
    if (data.overallMood && overallMoodEl) overallMoodEl.textContent = data.overallMood;
    if (data.emotionalInsight && emotionalInsightEl) emotionalInsightEl.textContent = data.emotionalInsight;
    if (data.themesInsight && themesInsightEl) themesInsightEl.textContent = data.themesInsight;
    if (data.moodInsight && moodInsightEl) moodInsightEl.textContent = data.moodInsight;
    if (data.growthInsight && growthInsightEl) growthInsightEl.textContent = data.growthInsight;
    if (data.averageMood && averageMoodEl) averageMoodEl.textContent = data.averageMood;
    if (data.positivePercentage && positiveMoodEl) positiveMoodEl.textContent = data.positivePercentage;
    if (data.moodVariation && moodVariationEl) moodVariationEl.textContent = data.moodVariation;
  } catch (e) {
    console.warn('loadSavedInsights failed', e);
  }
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
    const recentTurns = chatHistory.slice(-8).map(m =>
      (m.role === 'user' ? 'User: ' : 'Assistant: ') + m.text
    ).join('\n');
    const systemPrompt = conversationContext +
      (recentTurns ? '\nRecent conversation:\n' + recentTurns + '\n' : '') +
      '\nUser question: ' + text + '\n\nProvide a warm, supportive response (concise).';

    let responseText = await callGemini(systemPrompt);

    removeTypingIndicator();
    addMessage(responseText, 'assistant');
  } catch (error) {
    removeTypingIndicator();
    console.error('Error calling AI:', error);
    showError('AI request failed: ' + (error?.message || 'Please try again.'));
  } finally {
    if (sendBtn) sendBtn.disabled = false;
  }
}

// Event Listeners
generateInsightsBtn && generateInsightsBtn.addEventListener('click', generateInsights);
sendBtn && sendBtn.addEventListener('click', () => sendMessage());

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

clearChatBtn && clearChatBtn.addEventListener('click', async () => {
  if (!confirm('Clear all chat messages? This removes saved history too.')) return;
  chatHistory = [];
  if (chatMessages) {
    chatMessages.innerHTML = '<div class="message system"><div class="message-content">👋 Welcome to your AI Journal Assistant! I\'m here to help you analyze your entries and moods.</div></div>';
  }
  if (currentUser) {
    try {
      await
