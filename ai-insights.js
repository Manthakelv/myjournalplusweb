// ai-insights.js — AI Assistant for MyJournal+ (UPDATED)
// Important: AI must be called from a secure backend. Do not place production API keys in the client.
// This script gates the page to premium users only and will call BACKEND_AI_INSIGHTS_URL (server)
// to generate AI responses. If BACKEND_AI_INSIGHTS_URL is not configured, it shows an admin-friendly message.

///////////////////////////////////////////////////////////////////////////////
// Configuration
///////////////////////////////////////////////////////////////////////////////

// Remove any direct public API key usage to avoid exposing secrets.
// The client will call BACKEND_AI_INSIGHTS_URL (should be implemented server-side).
// Example expected contract:
// POST BACKEND_AI_INSIGHTS_URL
// Headers: Authorization: Bearer <idToken> (Firebase ID token)
// Payload: { prompt: "...", context: "..." }
// Response: { text: "..." }

const BACKEND_AI_INSIGHTS_URL = window.BACKEND_AI_INSIGHTS_URL || ""; // set in main.js or inline via server templating

// OPTIONAL: For client-side testing only. Prefer a secure backend in production.
// Paste your Gemini / OpenAI API key here if you want local AI without a backend.
// Leave empty for production (uses BACKEND_AI_INSIGHTS_URL).
// Free Gemini: get a key at https://aistudio.google.com/apikey and paste below
// (or set window.LOCAL_AI_API_KEY before load / localStorage mj_gemini_key)
const LOCAL_AI_API_KEY = window.LOCAL_AI_API_KEY
  || (typeof localStorage !== 'undefined' ? (localStorage.getItem('mj_gemini_key') || '') : '')
  || "AQ.Ab8RN6KE9K_K0CVfP1dKGh2u0oUKGYqmCmtlHbFwNT0ZwnIQiA"; // PASTE_YOUR_GEMINI_API_KEY_HERE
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

///////////////////////////////////////////////////////////////////////////////
// Initialize Firebase (compat)
///////////////////////////////////////////////////////////////////////////////
if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();

///////////////////////////////////////////////////////////////////////////////
// DOM
///////////////////////////////////////////////////////////////////////////////
const chatMessages = document.getElementById('chatMessages');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const clearChatBtn = document.getElementById('clearChatBtn');
const totalEntriesEl = document.getElementById('totalEntries');
const totalMoodsEl = document.getElementById('totalMoods');
const aiContainer = document.querySelector('.ai-container');

///////////////////////////////////////////////////////////////////////////////
// State
///////////////////////////////////////////////////////////////////////////////
let currentUser = null;
let userEntries = [];
let userMoods = [];
let conversationContext = "";

///////////////////////////////////////////////////////////////////////////////
// Utility
///////////////////////////////////////////////////////////////////////////////
function addMessage(text, sender = 'assistant', isHtml = false) {
  const messageDiv = document.createElement('div');
  messageDiv.className = `message ${sender}`;
  
  const contentDiv = document.createElement('div');
  contentDiv.className = 'message-content';
  
  if (isHtml) {
    contentDiv.innerHTML = text;
  } else {
    contentDiv.textContent = text;
  }
  
  messageDiv.appendChild(contentDiv);
  chatMessages.appendChild(messageDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function addTypingIndicator() {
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
  const errorDiv = document.createElement('div');
  errorDiv.className = 'error-message';
  errorDiv.textContent = '⚠️ ' + message;
  chatMessages.appendChild(errorDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showSuccess(message) {
  const successDiv = document.createElement('div');
  successDiv.className = 'success-message';
  successDiv.textContent = '✓ ' + message;
  chatMessages.appendChild(successDiv);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

///////////////////////////////////////////////////////////////////////////////
// Load user data
///////////////////////////////////////////////////////////////////////////////
async function loadUserData() {
  if (!currentUser) return;
  
  try {
    // Load entries
    const entriesSnap = await db.collection('users').doc(currentUser.uid).collection('entries').orderBy('createdAt', 'desc').get();
    userEntries = entriesSnap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // Load moods
    const moodsSnap = await db.collection('users').doc(currentUser.uid).collection('moods').orderBy('createdAt', 'desc').get();
    userMoods = moodsSnap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));
    
    // Update UI
    if (totalEntriesEl) totalEntriesEl.textContent = userEntries.length;
    if (totalMoodsEl) totalMoodsEl.textContent = userMoods.length;
    
    // Build context for AI
    buildConversationContext();
    
  } catch (e) {
    console.error('Error loading user data:', e);
    showError('Failed to load your entries. Please refresh.');
  }
}

function buildConversationContext() {
  let context = "You are MyJournal+'s compassionate AI Assistant. Your role is to:\n";
  context += "1. Analyze journal entries to identify patterns, themes, and emotional trends\n";
  context += "2. Track mood data and provide insights about emotional well-being\n";
  context += "3. Offer supportive, non-judgmental guidance based on the user's personal journal\n";
  context += "4. Suggest actionable steps for mental health improvement\n";
  context += "5. Celebrate progress and provide encouragement\n";
  context += "6. Always prioritize mental health and suggest professional help if needed\n\n";
  
  context += "IMPORTANT GUIDELINES:\n";
  context += "- Be warm, empathetic, and genuinely supportive\n";
  context += "- Never provide medical advice; suggest professional help when appropriate\n";
  context += "- Use specific examples from their journal when relevant\n";
  context += "- Acknowledge their feelings and validate their experiences\n";
  context += "- Focus on growth, resilience, and positive coping strategies\n";
  context += "- Keep responses concise but meaningful\n\n";
  
  if (userEntries.length > 0) {
    context += "USER'S RECENT ENTRIES SUMMARY:\n";
    const recentEntries = userEntries.slice(0, 5);
    recentEntries.forEach((entry, idx) => {
      const title = entry.title || '(Untitled)';
      const snippet = (entry.content || '').replace(/<\/?[^>]+(>|$)/g, '').substring(0, 140) + '...';
      context += `${idx + 1}. "${title}": ${snippet}\n`;
    });
    context += "\n";
  }
  
  if (userMoods.length > 0) {
    context += "USER'S MOOD HISTORY (Last 10):\n";
    const recentMoods = userMoods.slice(0, 10);
    const moodCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    recentMoods.forEach(mood => {
      moodCounts[mood.value]++;
    });
    const moodLabels = { 1: 'Terrible', 2: 'Bad', 3: 'Okay', 4: 'Good', 5: 'Excellent' };
    Object.keys(moodCounts).forEach(value => {
      if (moodCounts[value] > 0) {
        context += `${moodLabels[value]} (${value}): ${moodCounts[value]} times\n`;
      }
    });
    context += "\n";
  }
  
  conversationContext = context;
}

///////////////////////////////////////////////////////////////////////////////
// Premium gating: prevent non-premium users from accessing page
///////////////////////////////////////////////////////////////////////////////
async function ensurePremiumAccessOrRedirect() {
  // If the page is public and user not premium, redirect to home and open premium modal
  return new Promise((resolve) => {
    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        showDialog('AI Insights is a Premium feature. Please sign in and upgrade to access it.', {
          buttons: [
            { text: 'Sign in', class: 'btn primary', onClick: () => window.location.href = 'login' },
            { text: 'Back', class: 'btn', onClick: () => window.location.href = 'index' }
          ]
        });
        return resolve(false);
      }
      try {
        const doc = await db.collection('users').doc(user.uid).get().catch(()=>null);
        const data = doc && doc.exists ? doc.data() : {};
        if (!data || !data.isPremium) {
          showDialog('AI Insights is a Premium feature. Upgrade to use it.', {
            buttons: [
              { text: 'Upgrade', class: 'btn primary', onClick: () => window.mj && window.mj.openPremiumModal ? window.mj.openPremiumModal() : openPremiumModal() },
              { text: 'Back', class: 'btn', onClick: () => window.location.href = 'home' }
            ]
          });
          return resolve(false);
        }
        // allowed
        resolve(true);
      } catch (e) {
        console.error('premium check error', e);
        resolve(false);
      }
    });
  });
}

///////////////////////////////////////////////////////////////////////////////
// Sending message -> backend-first AI call
///////////////////////////////////////////////////////////////////////////////
async function sendMessage() {
  const text = userInput.value.trim();
  if (!text) return;
  addMessage(text, 'user');
  userInput.value = '';
  userInput.style.height = 'auto';
  addTypingIndicator();

  try {
    // Build prompt with conversationContext
    const systemPrompt = conversationContext + "\nUser question: " + text + "\n\nProvide a warm, supportive response (concise).";

    // Obtain Firebase ID token to authorize backend call
    const idToken = await auth.currentUser.getIdToken();

    let responseText = '';

    // Prefer secure backend; fall back to LOCAL_AI_API_KEY (dev / optional)
    if (BACKEND_AI_INSIGHTS_URL) {
      const res = await fetch(BACKEND_AI_INSIGHTS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + idToken
        },
        body: JSON.stringify({ prompt: systemPrompt, maxTokens: 600 })
      });
      if (!res.ok) {
        const textResp = await res.text();
        removeTypingIndicator();
        showError('AI backend error: ' + res.status + ' ' + textResp);
        return;
      }
      const json = await res.json();
      responseText = json.text || json.response || 'Sorry, I could not generate a response.';
    } else if (LOCAL_AI_API_KEY) {
      // Client-side Gemini (placeholder — replace with your preferred model)
      if (LOCAL_AI_PROVIDER === 'gemini') {
        // Prefer latest free-tier capable Flash model, then fall back
        const models = ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-3.5-flash', 'gemini-3.6-flash'];
        let lastErr = '';
        responseText = '';
        for (const model of models) {
          try {
            const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent?key=' + encodeURIComponent(LOCAL_AI_API_KEY);
            const res = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [{ parts: [{ text: systemPrompt }] }],
                generationConfig: { maxOutputTokens: 1024, temperature: 0.7, topP: 0.95 }
              })
            });
            if (!res.ok) {
              lastErr = model + ': ' + res.status + ' ' + (await res.text()).slice(0, 180);
              continue;
            }
            const json = await res.json();
            responseText = (json.candidates && json.candidates[0] && json.candidates[0].content && json.candidates[0].content.parts[0].text) || '';
            if (responseText) {
              console.log('AI model used:', model);
              break;
            }
            lastErr = model + ': empty response';
          } catch (err) {
            lastErr = model + ': ' + (err && err.message ? err.message : String(err));
          }
        }
        if (!responseText) {
          removeTypingIndicator();
          showError('Gemini API error. Tried current models (2.5 / 3.5 Flash). Check your API key is enabled for the Gemini API. ' + lastErr);
          return;
        }
      } else {
        // OpenAI-compatible
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + LOCAL_AI_API_KEY
          },
          body: JSON.stringify({
            model: 'gpt-4o-mini',
            messages: [{ role: 'user', content: systemPrompt }],
            max_tokens: 600
          })
        });
        if (!res.ok) {
          const t = await res.text();
          removeTypingIndicator();
          showError('OpenAI API error: ' + res.status);
          return;
        }
        const json = await res.json();
        responseText = (json.choices && json.choices[0] && json.choices[0].message.content) || 'No response';
      }
    } else {
      removeTypingIndicator();
      showError('AI not configured. Paste a free Gemini API key: localStorage.setItem("mj_gemini_key","YOUR_KEY") then reload. Get a key at https://aistudio.google.com/apikey');
      return;
    }

    removeTypingIndicator();
    addMessage(responseText, 'assistant');
  } catch (error) {
    removeTypingIndicator();
    console.error('Error calling AI backend:', error);
    showError('AI request failed. Please try again later.');
  }
}

///////////////////////////////////////////////////////////////////////////////
// Event listeners & init
///////////////////////////////////////////////////////////////////////////////
sendBtn && sendBtn.addEventListener('click', sendMessage);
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
clearChatBtn && clearChatBtn.addEventListener('click', () => {
  if (confirm('Clear all chat messages?')) {
    chatMessages.innerHTML = '<div class="message system"><div class="message-content">👋 Welcome to your AI Journal Assistant! I\'m here to help you analyze your entries, understand your moods, and provide personalized insights for your mental wellbeing.</div></div>';
    showSuccess('Chat cleared');
  }
});

// Prevent non-premium users from seeing the AI UI
(async function initPage() {
  const allowed = await ensurePremiumAccessOrRedirect();
  if (!allowed) {
    // Hide main AI UI and show courteous message
    if (aiContainer) {
      aiContainer.innerHTML = `<div style="padding:24px"><h3>AI Insights — Premium</h3><p style="color:var(--muted)">AI Insights are a premium feature. Upgrade to access journaling analysis, mood summaries, and personalized prompts. Use the "Upgrade" button to proceed.</p><p style="margin-top:12px"><a href="confirm" class="btn primary" id="ai-upgrade-btn">Upgrade</a> <a href="home" class="btn">Back</a></p></div>`;
      const btn = document.getElementById('ai-upgrade-btn');
      if (btn) bindOnce(btn, 'click', () => { if (window.mj && window.mj.openPremiumModal) window.mj.openPremiumModal(); else openPremiumModal(); });
    }
    return;
  }

  // If allowed -> load user data and show welcome
  auth.onAuthStateChanged(async (user) => {
    if (!user) return;
    currentUser = user;
    await loadUserData();
    if (userEntries.length === 0 && userMoods.length === 0) {
      addMessage("Welcome! I notice you don't have any entries yet. Start journaling, and I'll help you gain insights about your thoughts, feelings, and growth. 📝", 'assistant');
    } else {
      addMessage(`Great to see you again! I've reviewed your ${userEntries.length} entries and ${userMoods.length} mood logs. Ask me anything about your journal journey, and I'll provide personalized insights. 🌟`, 'assistant');
    }
  });

})();
