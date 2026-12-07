import { firebaseConfig, APP_NAME, SUPPORT_EMAIL } from './config.js';
import { setIdToken, api } from './core/api.js';

// Firebase compat (loaded via script tags in index.html)
const auth = firebase.auth();

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function toast(msg, type = '') {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.className = `toast show ${type}`;
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3500);
}

// ---------- Auth ----------
function showLogin() {
  $('#loginPage').hidden = false;
  $('#appShell').hidden = true;
}

function showApp() {
  $('#loginPage').hidden = true;
  $('#appShell').hidden = false;
}

async function onAuth(user) {
  if (!user) {
    setIdToken(null);
    showLogin();
    return;
  }

  try {
    const token = await user.getIdToken();
    setIdToken(token);
    const me = await api('/auth/me');
    $('#userName').textContent = me.displayName || me.email || 'User';
    $('#userAvatar').textContent = (me.displayName || me.email || 'U').charAt(0).toUpperCase();
    $('#userRole').textContent = me.mailRole || '';
    showApp();
    navigate('inbox');
  } catch (err) {
    console.error(err);
    toast(err.message || 'Failed to load profile', 'error');
    // Still show app shell so user can see setup state; token may be valid
    showApp();
  }
}

$('#loginForm')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('#loginEmail').value.trim();
  const password = $('#loginPassword').value;
  const errEl = $('#loginError');
  const btn = $('#loginBtn');
  errEl.textContent = '';
  btn.disabled = true;
  try {
    await auth.signInWithEmailAndPassword(email, password);
  } catch (err) {
    errEl.textContent = err.message || 'Sign-in failed';
  } finally {
    btn.disabled = false;
  }
});

$('#logoutBtn')?.addEventListener('click', () => auth.signOut());

auth.onAuthStateChanged(onAuth);

// ---------- Navigation ----------
const titles = {
  inbox: 'Inbox',
  starred: 'Starred',
  sent: 'Sent',
  drafts: 'Drafts',
  archive: 'Archive',
  spam: 'Spam',
  trash: 'Trash',
  contacts: 'Contacts',
  campaigns: 'Campaigns',
  templates: 'Templates',
  mailboxes: 'Mailboxes',
  analytics: 'Analytics',
  settings: 'Settings',
  admin: 'Administration',
};

function navigate(view) {
  $$('.nav-item').forEach((el) => el.classList.toggle('active', el.dataset.view === view));
  $('#viewTitle').textContent = titles[view] || view;
  renderView(view);
}

$$('.nav-item').forEach((el) => {
  el.addEventListener('click', () => navigate(el.dataset.view));
});

async function renderView(view) {
  const content = $('#content');
  content.innerHTML = '';

  if (view === 'inbox') {
    await renderInbox(content);
    return;
  }


  if (view === 'campaigns') {
    await renderCampaigns(content);
    return;
  }

  if (view === 'mailboxes') {
    await renderMailboxes(content);
    return;
  }

  if (view === 'contacts') {
    await renderContacts(content);
    return;
  }

  if (view === 'templates') {
    await renderTemplates(content);
    return;
  }

  if (view === 'drafts') {
    await renderDrafts(content);
    return;
  }

  if (view === 'sent') {
    await renderSent(content);
    return;
  }

  if (view === 'analytics') {
    await renderAnalytics(content);
    return;
  }

  if (view === 'admin') {
    await renderAdmin(content);
    return;
  }

  content.innerHTML = `
    <div class="empty-state">
      <h2>${titles[view] || view}</h2>
      <p>This section is scaffolded and will be fully wired in later phases.</p>
    </div>`;
}

async function renderInbox(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading inbox…</p></div>`;
  try {
    const data = await api('/messages?folder=inbox');
    if (data.setupRequired) {
      container.innerHTML = `
        <div class="setup-state">
          <span class="badge">Setup required</span>
          <h2>Inbound email is not configured</h2>
          <p>${escapeHtml(data.message || 'Configure MX records and enable FEATURE_INBOUND + RESEND_INBOUND_ENABLED.')}</p>
          <p style="margin-top:12px">You can still <strong>compose and send</strong> outbound mail once Resend is configured.</p>
          <p style="margin-top:8px;font-size:0.85rem">Webhook: <code>POST /api/v1/webhooks/email/inbound</code></p>
        </div>`;
      return;
    }
    const list = data.messages || [];
    if (!list.length) {
      container.innerHTML = `
        <div class="empty-state">
          <h2>Inbox is empty</h2>
          <p>When inbound routing is live, new mail will appear here.</p>
        </div>`;
      return;
    }
    container.innerHTML = `
      <div class="inbox-layout" style="display:grid;grid-template-columns:minmax(280px,1fr) 1.4fr;height:100%;min-height:420px">
        <ul class="message-list" id="inboxList" style="overflow:auto;border-right:1px solid var(--border-soft)"></ul>
        <div id="inboxReader" class="empty-state"><p>Select a message</p></div>
      </div>`;
    const ul = $('#inboxList', container);
    ul.innerHTML = list
      .map((m) => {
        const from = m.from?.name || m.from?.email || 'Unknown';
        const unread = m.isRead ? '' : 'font-weight:700';
        return `<li class="message-row" data-id="${m.id}" style="${unread}">
          <span>${m.isStarred ? '★' : ''}</span>
          <span class="from">${escapeHtml(from)}</span>
          <span class="subject">${escapeHtml(m.subject || '(no subject)')} — ${escapeHtml(m.preview || '')}</span>
          <span class="date"></span>
        </li>`;
      })
      .join('');

    ul.querySelectorAll('[data-id]').forEach((row) => {
      row.addEventListener('click', () => openMessageReader(row.dataset.id, $('#inboxReader', container), row));
    });
  } catch (err) {
    container.innerHTML = `
      <div class="setup-state">
        <span class="badge">API</span>
        <h2>Could not load messages</h2>
        <p>${escapeHtml(err.message)}</p>
      </div>`;
  }
}

async function openMessageReader(id, readerEl, rowEl) {
  readerEl.innerHTML = `<div class="empty-state"><p>Loading…</p></div>`;
  try {
    const { message: m } = await api(`/messages/${id}`);
    if (!m.isRead) {
      api(`/messages/${id}`, { method: 'PATCH', body: JSON.stringify({ isRead: true }) }).catch(() => {});
      if (rowEl) rowEl.style.fontWeight = '400';
    }
    const from = m.from?.name ? `${m.from.name} <${m.from.email}>` : m.from?.email || '';
    const to = (m.to || []).map((t) => t.email).join(', ');
    const body = m.bodyHtml
      ? `<div class="email-body" style="padding:16px;line-height:1.5;overflow:auto">${m.bodyHtml}</div>`
      : `<pre style="padding:16px;white-space:pre-wrap;font-family:inherit">${escapeHtml(m.bodyText || '')}</pre>`;

    readerEl.innerHTML = `
      <div style="display:flex;flex-direction:column;height:100%;min-height:0">
        <div style="padding:14px 16px;border-bottom:1px solid var(--border-soft)">
          <h2 style="margin:0 0 8px;font-size:1.1rem">${escapeHtml(m.subject || '(no subject)')}</h2>
          <div style="font-size:0.85rem;color:var(--text-muted)">
            <div><strong>From:</strong> ${escapeHtml(from)}</div>
            <div><strong>To:</strong> ${escapeHtml(to)}</div>
          </div>
          <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="btnReply" style="width:auto;padding:8px 14px">Reply</button>
            <button type="button" class="btn btn-ghost" id="btnReplyAll" style="padding:8px 14px">Reply all</button>
            <button type="button" class="btn btn-ghost" id="btnForward" style="padding:8px 14px">Forward</button>
            <button type="button" class="btn btn-ghost" id="btnStar" style="padding:8px 14px">${m.isStarred ? 'Unstar' : 'Star'}</button>
            <button type="button" class="btn btn-ghost" id="btnArchive" style="padding:8px 14px">Archive</button>
          </div>
        </div>
        ${body}
      </div>`;

    $('#btnReply', readerEl)?.addEventListener('click', () => openReplyModal(m, false));
    $('#btnReplyAll', readerEl)?.addEventListener('click', () => openReplyModal(m, true));
    $('#btnForward', readerEl)?.addEventListener('click', () => {
      const to = prompt('Forward to:');
      if (!to) return;
      api(`/messages/${m.id}/forward`, { method: 'POST', body: JSON.stringify({ to }) })
        .then((r) => toast(`Forwarded · ${r.providerMessageId || r.messageId}`, 'success'))
        .catch((e) => toast(e.data?.message || e.message, 'error'));
    });
    $('#btnStar', readerEl)?.addEventListener('click', async () => {
      await api(`/messages/${m.id}`, { method: 'PATCH', body: JSON.stringify({ isStarred: !m.isStarred }) });
      toast(m.isStarred ? 'Unstarred' : 'Starred', 'success');
      openMessageReader(id, readerEl, rowEl);
    });
    $('#btnArchive', readerEl)?.addEventListener('click', async () => {
      await api(`/messages/${m.id}`, { method: 'PATCH', body: JSON.stringify({ folder: 'archive' }) });
      toast('Archived', 'success');
      navigate('inbox');
    });
  } catch (err) {
    readerEl.innerHTML = `<div class="setup-state"><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function openReplyModal(original, replyAll) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" style="max-width:640px">
      <header>
        <h2>${replyAll ? 'Reply all' : 'Reply'}</h2>
        <button type="button" class="btn btn-ghost" data-close>✕</button>
      </header>
      <div class="body">
        <p style="font-size:0.85rem;color:var(--text-muted);margin-top:0">Re: ${escapeHtml(original.subject || '')}</p>
        <div class="field">
          <label>Message</label>
          <textarea id="replyBody" style="min-height:140px"></textarea>
        </div>
      </div>
      <footer>
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="replySend">Send</button>
      </footer>
    </div>`;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  $('#replySend', backdrop).addEventListener('click', async () => {
    const text = $('#replyBody', backdrop).value;
    if (!text) { toast('Message required', 'error'); return; }
    const btn = $('#replySend', backdrop);
    btn.disabled = true;
    try {
      const r = await api(`/messages/${original.id}/reply`, {
        method: 'POST',
        body: JSON.stringify({ text, replyAll }),
      });
      toast(`Reply sent · ${r.providerMessageId || r.messageId}`, 'success');
      close();
    } catch (err) {
      toast(err.data?.message || err.message, 'error');
      btn.disabled = false;
    }
  });
}


async function renderMailboxes(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading mailboxes…</p></div>`;
  try {
    const data = await api('/mailboxes');
    const rows = (data.mailboxes || [])
      .map(
        (m) => `
      <tr>
        <td><strong>${escapeHtml(m.displayName || m.address)}</strong><br><span style="color:var(--text-muted);font-size:0.8rem">${escapeHtml(m.address)}</span></td>
        <td>${escapeHtml(m.type || '—')}</td>
        <td>${m.status || '—'}</td>
        <td>${m.canSend ? 'Yes' : 'No'}</td>
        <td>${m.canReceive ? 'Yes' : '<span style="color:var(--warning)">No*</span>'}</td>
      </tr>`
      )
      .join('');

    container.innerHTML = `
      <div style="padding:20px">
        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:16px">
          <p style="margin:0;color:var(--text-muted);font-size:0.9rem">
            Application identities for MyJournal+. <strong>canReceive</strong> stays No until MX + inbound are configured.
          </p>
          <button type="button" class="btn btn-primary" id="seedMailboxesBtn" style="margin-left:auto">Seed defaults</button>
        </div>
        ${
          data.mailboxes?.length
            ? `<div style="overflow:auto;border:1px solid var(--border-soft);border-radius:12px">
          <table style="width:100%;border-collapse:collapse;font-size:0.9rem">
            <thead>
              <tr style="text-align:left;background:var(--bg-soft)">
                <th style="padding:10px 12px">Mailbox</th>
                <th style="padding:10px 12px">Type</th>
                <th style="padding:10px 12px">Status</th>
                <th style="padding:10px 12px">Send</th>
                <th style="padding:10px 12px">Receive</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>`
            : `<div class="setup-state"><span class="badge">Empty</span><h2>No mailboxes yet</h2><p>Click “Seed defaults” to create the standard MyJournal+ addresses.</p></div>`
        }
        <p style="color:var(--text-muted);font-size:0.8rem;margin-top:14px">* Receive requires provider inbound + DNS MX. See docs/DNS_CONFIGURATION.md</p>
      </div>`;

    $('#seedMailboxesBtn')?.addEventListener('click', async () => {
      const btn = $('#seedMailboxesBtn');
      btn.disabled = true;
      btn.textContent = 'Seeding…';
      try {
        const result = await api('/mailboxes/seed/defaults', { method: 'POST', body: '{}' });
        toast(`Created: ${(result.created || []).length} · Skipped: ${(result.skipped || []).length}`, 'success');
        await renderMailboxes(container);
      } catch (err) {
        toast(err.message || 'Seed failed', 'error');
        btn.disabled = false;
        btn.textContent = 'Seed defaults';
      }
    });
  } catch (err) {
    container.innerHTML = `
      <div class="setup-state">
        <span class="badge">Mailboxes</span>
        <h2>Could not load mailboxes</h2>
        <p>${escapeHtml(err.message)}</p>
        <p style="font-size:0.85rem">Ensure the API is running and Firebase Admin credentials are configured.</p>
      </div>`;
  }
}

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}


async function renderAnalytics(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading analytics…</p></div>`;
  try {
    const o = await api('/admin/analytics/overview');
    const e = o.emails || {};
    const c = o.campaigns || {};
    const ct = o.contacts || {};
    const s = o.support || {};
    container.innerHTML = `
      <div style="padding:24px">
        <h2 style="margin-top:0">Operations overview</h2>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px;margin-bottom:24px">
          ${[
            ['Sent', e.sent],
            ['Received', e.received],
            ['Unread', e.unread],
            ['Failed/Bounce', e.failed],
            ['Drafts', e.drafts],
            ['Active campaigns', c.active],
            ['Campaign sent', c.sent],
            ['Contacts', ct.total],
            ['Unsubscribed', ct.unsubscribed],
            ['Suppressed', ct.suppressed],
            ['Support open', s.openOrPending],
          ]
            .map(
              ([label, val]) => `
            <div style="background:var(--bg-panel);border:1px solid var(--border-soft);border-radius:12px;padding:14px">
              <div style="font-size:0.75rem;color:var(--text-muted)">${label}</div>
              <div style="font-size:1.4rem;font-weight:700;margin-top:4px">${val ?? 0}</div>
            </div>`
            )
            .join('')}
        </div>
        <p style="font-size:0.8rem;color:var(--text-muted)">${escapeHtml(e.sampleSizeNote || '')}</p>
        <p style="font-size:0.75rem;color:var(--text-muted)">Generated ${escapeHtml(o.generatedAt || '')}</p>
      </div>`;
  } catch (err) {
    container.innerHTML = `<div class="setup-state"><h2>Analytics unavailable</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

async function renderAdmin(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading administration…</p></div>`;
  try {
    const [status, logs, users] = await Promise.all([
      api('/admin/provider-status').catch(() => api('/provider/status')),
      api('/admin/audit-logs?limit=20').catch(() => ({ logs: [] })),
      api('/admin/users?limit=30').catch(() => ({ users: [] })),
    ]);
    const reasons = (status.reasons || []).map((r) => `<li>${escapeHtml(r)}</li>`).join('') || '<li>None</li>';
    const logRows = (logs.logs || [])
      .map(
        (l) => `
      <tr>
        <td style="padding:6px 8px;font-size:0.8rem">${escapeHtml(l.action || '')}</td>
        <td style="padding:6px 8px;font-size:0.8rem">${escapeHtml(l.resourceType || '')}</td>
        <td style="padding:6px 8px;font-size:0.8rem;color:var(--text-muted)">${escapeHtml(l.actorUid || '')}</td>
      </tr>`
      )
      .join('');
    const userRows = (users.users || [])
      .map(
        (u) => `
      <tr>
        <td style="padding:6px 8px;font-size:0.85rem">${escapeHtml(u.displayName || u.email || u.uid)}</td>
        <td style="padding:6px 8px;font-size:0.8rem">${escapeHtml(u.mailRole || u.role || '—')}</td>
        <td style="padding:6px 8px;font-size:0.8rem">${u.isAdmin ? 'admin' : ''}</td>
      </tr>`
      )
      .join('');

    container.innerHTML = `
      <div style="padding:24px;max-width:900px">
        <h2 style="margin-top:0">Administration</h2>
        <h3>Provider</h3>
        <p><strong>${escapeHtml(status.provider || '')}</strong> · Configured: ${status.configured ? 'Yes' : 'No'}</p>
        <p style="font-size:0.85rem">From: ${escapeHtml(status.defaultFrom || '—')} · Domain: ${escapeHtml(status.fromDomain || '—')} · Inbound: ${status.inboundEnabled ? 'Yes' : 'No'}</p>
        <ul style="font-size:0.85rem">${reasons}</ul>

        <h3 style="margin-top:28px">Support queue</h3>
        <p style="font-size:0.9rem;color:var(--text-muted)">Open the Support view via API <code>/support/queue</code> or assign from conversation detail. Saved replies: <code>/support/saved-replies</code>.</p>
        <button type="button" class="btn btn-ghost" id="loadSupportQueue" style="width:auto">Load support queue</button>
        <div id="supportQueueBox" style="margin-top:12px"></div>

        <h3 style="margin-top:28px">Users (mail roles)</h3>
        <div style="overflow:auto;border:1px solid var(--border-soft);border-radius:10px;margin-bottom:8px">
          <table style="width:100%;border-collapse:collapse">
            <thead><tr style="background:var(--bg-soft);text-align:left">
              <th style="padding:8px">User</th><th style="padding:8px">Mail role</th><th style="padding:8px">Flags</th>
            </tr></thead>
            <tbody>${userRows || '<tr><td colspan="3" style="padding:8px">No users loaded</td></tr>'}</tbody>
          </table>
        </div>
        <p style="font-size:0.8rem;color:var(--text-muted)">Set roles via <code>PATCH /admin/users/:uid/mail-role</code> (SUPER_ADMIN for elevating to SUPER_ADMIN).</p>

        <h3 style="margin-top:28px">Recent audit logs</h3>
        <div style="overflow:auto;border:1px solid var(--border-soft);border-radius:10px">
          <table style="width:100%;border-collapse:collapse">
            <thead><tr style="background:var(--bg-soft);text-align:left">
              <th style="padding:8px">Action</th><th style="padding:8px">Resource</th><th style="padding:8px">Actor</th>
            </tr></thead>
            <tbody>${logRows || '<tr><td colspan="3" style="padding:8px">No logs</td></tr>'}</tbody>
          </table>
        </div>
      </div>`;

    $('#loadSupportQueue')?.addEventListener('click', async () => {
      const box = $('#supportQueueBox');
      box.innerHTML = '<p style="color:var(--text-muted)">Loading…</p>';
      try {
        const q = await api('/support/queue');
        const items = q.conversations || [];
        if (!items.length) {
          box.innerHTML = '<p style="color:var(--text-muted)">No open support conversations. Inbound mail creates conversations with status open.</p>';
          return;
        }
        box.innerHTML = items
          .map(
            (c) => `
          <div style="border:1px solid var(--border-soft);border-radius:10px;padding:10px 12px;margin-bottom:8px">
            <strong>${escapeHtml(c.subject || '')}</strong>
            <span style="font-size:0.75rem;margin-left:8px">${escapeHtml(c.status || '')} · ${escapeHtml(c.priority || 'normal')}</span>
            <div style="font-size:0.8rem;color:var(--text-muted)">${escapeHtml(c.lastMessagePreview || '')}</div>
            <div style="margin-top:8px;display:flex;gap:6px">
              <button type="button" class="btn btn-ghost" data-assign="${c.id}" style="padding:4px 10px;font-size:0.75rem">Assign to me</button>
              <button type="button" class="btn btn-ghost" data-resolve="${c.id}" style="padding:4px 10px;font-size:0.75rem">Resolve</button>
            </div>
          </div>`
          )
          .join('');
        box.querySelectorAll('[data-assign]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await api('/support/conversations/' + btn.dataset.assign + '/assign', {
              method: 'POST',
              body: JSON.stringify({}),
            });
            toast('Assigned', 'success');
            $('#loadSupportQueue').click();
          });
        });
        box.querySelectorAll('[data-resolve]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            await api('/support/conversations/' + btn.dataset.resolve + '/resolve', {
              method: 'POST',
              body: '{}',
            });
            toast('Resolved', 'success');
            $('#loadSupportQueue').click();
          });
        });
      } catch (err) {
        box.innerHTML = `<p style="color:var(--danger)">${escapeHtml(err.message)}</p>`;
      }
    });
  } catch (err) {
    container.innerHTML = `
      <div class="setup-state">
        <span class="badge">Admin</span>
        <h2>Administration unavailable</h2>
        <p>${escapeHtml(err.message)}</p>
        <p>Admin role required (config/admins or mailRole).</p>
      </div>`;
  }
}


async function renderTemplates(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading templates…</p></div>`;
  try {
    const data = await api('/templates');
    const list = data.templates || [];
    container.innerHTML = `
      <div style="padding:20px">
        <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;align-items:center">
          <p style="margin:0;color:var(--text-muted);font-size:0.9rem">Branded transactional templates. Variables use {{name}} syntax.</p>
          <button type="button" class="btn btn-primary" id="seedTemplatesBtn" style="margin-left:auto">Seed system templates</button>
        </div>
        ${
          list.length
            ? `<div style="display:grid;gap:12px">
          ${list
            .map(
              (t) => `
            <div style="border:1px solid var(--border-soft);border-radius:12px;padding:14px 16px;background:var(--bg-panel)">
              <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
                <strong>${escapeHtml(t.name)}</strong>
                <span style="font-size:0.75rem;color:var(--text-muted)">${escapeHtml(t.category || '')}${t.isSystem ? ' · system' : ''}</span>
                <span style="margin-left:auto;font-size:0.8rem;color:var(--text-muted)">${escapeHtml(t.subject || '')}</span>
              </div>
              <div style="margin-top:10px;display:flex;gap:8px">
                <button type="button" class="btn btn-ghost" data-test-tpl="${t.id}" style="font-size:0.8rem;padding:6px 10px">Test send</button>
              </div>
            </div>`
            )
            .join('')}
        </div>`
            : `<div class="setup-state"><span class="badge">Empty</span><h2>No templates</h2><p>Seed system templates to get welcome, password reset, payment receipt, and security alert.</p></div>`
        }
      </div>`;

    $('#seedTemplatesBtn')?.addEventListener('click', async () => {
      const btn = $('#seedTemplatesBtn');
      btn.disabled = true;
      try {
        const r = await api('/templates/seed/system', { method: 'POST', body: '{}' });
        toast(`Created ${(r.created || []).length}, skipped ${(r.skipped || []).length}`, 'success');
        await renderTemplates(container);
      } catch (err) {
        toast(err.message, 'error');
        btn.disabled = false;
      }
    });

    container.querySelectorAll('[data-test-tpl]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const to = prompt('Send test to email:');
        if (!to) return;
        btn.disabled = true;
        try {
          const r = await api(`/templates/${btn.dataset.testTpl}/test-send`, {
            method: 'POST',
            body: JSON.stringify({ to }),
          });
          toast(`Test sent · ${r.providerMessageId || 'ok'}`, 'success');
        } catch (err) {
          toast(err.data?.message || err.message, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="setup-state"><span class="badge">Templates</span><h2>Could not load</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

async function renderDrafts(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading drafts…</p></div>`;
  try {
    const data = await api('/messages?folder=drafts');
    const list = data.messages || [];
    if (!list.length) {
      container.innerHTML = `<div class="empty-state"><h2>No drafts</h2><p>Save a draft from Compose.</p></div>`;
      return;
    }
    container.innerHTML = `
      <ul class="message-list">
        ${list
          .map(
            (m) => `
          <li class="message-row" data-draft="${m.id}" style="cursor:pointer">
            <span></span>
            <span class="from">${escapeHtml((m.to && m.to[0] && m.to[0].email) || 'No recipient')}</span>
            <span class="subject">${escapeHtml(m.subject || '(no subject)')} — ${escapeHtml(m.preview || '')}</span>
            <span class="date">${m.updatedAt ? new Date(m.updatedAt.seconds ? m.updatedAt.seconds * 1000 : m.updatedAt).toLocaleString() : ''}</span>
          </li>`
          )
          .join('')}
      </ul>`;
    container.querySelectorAll('[data-draft]').forEach((row) => {
      row.addEventListener('click', async () => {
        try {
          const { message } = await api(`/messages/${row.dataset.draft}`);
          openCompose({
            draftId: message.id,
            to: (message.to || []).map((t) => t.email).join(', '),
            cc: (message.cc || []).map((t) => t.email).join(', '),
            subject: message.subject || '',
            text: message.bodyText || '',
          });
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="setup-state"><h2>Drafts unavailable</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

async function renderSent(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading sent…</p></div>`;
  try {
    const data = await api('/messages?folder=sent');
    const list = data.messages || [];
    if (!list.length) {
      container.innerHTML = `<div class="empty-state"><h2>No sent messages yet</h2><p>Successful sends appear here with provider delivery id.</p></div>`;
      return;
    }
    container.innerHTML = `
      <ul class="message-list">
        ${list
          .map(
            (m) => `
          <li class="message-row">
            <span></span>
            <span class="from">${escapeHtml((m.to && m.to[0] && m.to[0].email) || '')}</span>
            <span class="subject">${escapeHtml(m.subject || '')} · <span style="color:var(--text-muted)">${escapeHtml(m.providerStatus || m.status || '')}</span></span>
            <span class="date">${m.sentAt ? new Date(m.sentAt.seconds ? m.sentAt.seconds * 1000 : m.sentAt).toLocaleString() : ''}</span>
          </li>`
          )
          .join('')}
      </ul>`;
  } catch (err) {
    container.innerHTML = `<div class="setup-state"><h2>Sent unavailable</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}



async function renderCampaigns(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading campaigns…</p></div>`;
  try {
    const data = await api('/campaigns');
    const list = data.campaigns || [];
    container.innerHTML = `
      <div style="padding:20px">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;align-items:center">
          <p style="margin:0;color:var(--text-muted);font-size:0.9rem;flex:1">
            Marketing campaigns only go to contacts with <strong>marketing consent</strong> and not on the suppression list.
            Sending is batched with rate limits — never one giant synchronous blast.
          </p>
          <button type="button" class="btn btn-primary" id="newCampaignBtn" style="width:auto">New campaign</button>
        </div>
        ${
          list.length
            ? `<div style="display:grid;gap:12px">
            ${list
              .map((c) => {
                const s = c.stats || {};
                return `
              <div style="border:1px solid var(--border-soft);border-radius:12px;padding:14px 16px;background:var(--bg-panel)">
                <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
                  <strong>${escapeHtml(c.name)}</strong>
                  <span style="font-size:0.75rem;padding:2px 8px;border-radius:999px;background:var(--bg-soft)">${escapeHtml(c.status)}</span>
                  <span style="color:var(--text-muted);font-size:0.85rem;margin-left:auto">${escapeHtml(c.subject || '')}</span>
                </div>
                <div style="font-size:0.8rem;color:var(--text-muted);margin-top:8px">
                  Total ${s.total || 0} · Sent ${s.sent || 0} · Failed ${s.failed || 0} · Suppressed ${s.suppressed || 0}
                </div>
                <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
                  ${c.status === 'draft' || c.status === 'scheduled' || c.status === 'paused' ? `<button type="button" class="btn btn-primary" data-send="${c.id}" style="width:auto;padding:6px 12px;font-size:0.8rem">Send now</button>` : ''}
                  ${c.status === 'sending' ? `<button type="button" class="btn btn-ghost" data-pause="${c.id}" style="padding:6px 12px;font-size:0.8rem">Pause</button>` : ''}
                  ${c.status !== 'cancelled' && c.status !== 'completed' ? `<button type="button" class="btn btn-ghost" data-cancel="${c.id}" style="padding:6px 12px;font-size:0.8rem">Cancel</button>` : ''}
                  <button type="button" class="btn btn-ghost" data-refresh="${c.id}" style="padding:6px 12px;font-size:0.8rem">Refresh</button>
                </div>
              </div>`;
              })
              .join('')}
          </div>`
            : `<div class="empty-state"><h2>No campaigns</h2><p>Create a campaign targeting consented contacts.</p></div>`
        }
      </div>`;

    $('#newCampaignBtn')?.addEventListener('click', () => openCampaignModal(container));

    container.querySelectorAll('[data-send]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Start sending this campaign to eligible consented contacts?')) return;
        btn.disabled = true;
        try {
          await api('/campaigns/' + btn.dataset.send + '/send', { method: 'POST', body: '{}' });
          toast('Campaign started — processing in background', 'success');
          setTimeout(() => renderCampaigns(container), 1500);
        } catch (err) {
          toast(err.data?.message || err.message, 'error');
          btn.disabled = false;
        }
      });
    });
    container.querySelectorAll('[data-pause]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api('/campaigns/' + btn.dataset.pause + '/pause', { method: 'POST', body: '{}' });
        toast('Paused', 'success');
        renderCampaigns(container);
      });
    });
    container.querySelectorAll('[data-cancel]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Cancel this campaign?')) return;
        await api('/campaigns/' + btn.dataset.cancel + '/cancel', { method: 'POST', body: '{}' });
        toast('Cancelled', 'success');
        renderCampaigns(container);
      });
    });
    container.querySelectorAll('[data-refresh]').forEach((btn) => {
      btn.addEventListener('click', () => renderCampaigns(container));
    });
  } catch (err) {
    container.innerHTML = `<div class="setup-state"><h2>Campaigns unavailable</h2><p>${escapeHtml(err.message)}</p>
      <p style="font-size:0.85rem">Requires MARKETING_MANAGER or ADMIN role.</p></div>`;
  }
}

function openCampaignModal(container) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal" style="max-width:640px">
      <header><h2>New campaign</h2><button type="button" class="btn btn-ghost" data-close>✕</button></header>
      <div class="body">
        <div class="field"><label>Name</label><input id="cpName" type="text" required /></div>
        <div class="field"><label>Subject</label><input id="cpSubject" type="text" required placeholder="Hi {{firstName}}" /></div>
        <div class="field"><label>Body (text — supports {{firstName}} {{email}} {{company}})</label>
          <textarea id="cpBody" style="min-height:120px"></textarea></div>
        <p style="font-size:0.8rem;color:var(--text-muted);margin:0">Audience: all contacts with marketing consent (not suppressed).</p>
      </div>
      <footer>
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="cpSave">Create draft</button>
      </footer>
    </div>`;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  $('#cpSave', backdrop).addEventListener('click', async () => {
    const name = $('#cpName', backdrop).value.trim();
    const subject = $('#cpSubject', backdrop).value.trim();
    const textBody = $('#cpBody', backdrop).value;
    if (!name || !subject) { toast('Name and subject required', 'error'); return; }
    try {
      await api('/campaigns', {
        method: 'POST',
        body: JSON.stringify({
          name,
          subject,
          textBody,
          htmlBody: `<div style="font-family:Inter,sans-serif">${textBody.replace(/\n/g, '<br/>')}</div>`,
          audience: { type: 'all' },
        }),
      });
      toast('Campaign draft created', 'success');
      close();
      renderCampaigns(container);
    } catch (err) {
      toast(err.data?.message || err.message, 'error');
    }
  });
}


async function renderContacts(container) {
  container.innerHTML = `<div class="empty-state"><p>Loading contacts…</p></div>`;
  try {
    const [cData, gData] = await Promise.all([
      api('/contacts'),
      api('/contacts/groups').catch(() => ({ groups: [] })),
    ]);
    const list = cData.contacts || [];
    const groups = gData.groups || [];

    container.innerHTML = `
      <div style="padding:20px">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;align-items:center">
          <input id="contactSearch" type="search" placeholder="Search contacts…" style="flex:1;min-width:160px;padding:8px 12px;background:var(--bg-soft);border:1px solid var(--border-soft);border-radius:8px;outline:none" />
          <button type="button" class="btn btn-primary" id="addContactBtn" style="width:auto">Add contact</button>
          <button type="button" class="btn btn-ghost" id="importContactsBtn">Import CSV</button>
          <button type="button" class="btn btn-ghost" id="exportContactsBtn">Export CSV</button>
        </div>
        <div id="contactsTable">
          ${
            list.length
              ? `<div style="overflow:auto;border:1px solid var(--border-soft);border-radius:12px">
            <table style="width:100%;border-collapse:collapse;font-size:0.9rem">
              <thead>
                <tr style="text-align:left;background:var(--bg-soft)">
                  <th style="padding:10px 12px">Name</th>
                  <th style="padding:10px 12px">Email</th>
                  <th style="padding:10px 12px">Company</th>
                  <th style="padding:10px 12px">Marketing</th>
                  <th style="padding:10px 12px"></th>
                </tr>
              </thead>
              <tbody>
                ${list
                  .map(
                    (c) => `
                  <tr data-email="${escapeHtml(c.email)}">
                    <td style="padding:10px 12px">${escapeHtml(((c.firstName || '') + ' ' + (c.lastName || '')).trim() || '—')}</td>
                    <td style="padding:10px 12px">${escapeHtml(c.email)}</td>
                    <td style="padding:10px 12px">${escapeHtml(c.company || '—')}</td>
                    <td style="padding:10px 12px">${c.consentMarketing && c.subscribed !== false ? 'Yes' : 'No'}</td>
                    <td style="padding:10px 12px">
                      <button type="button" class="btn btn-ghost" data-del="${c.id}" style="padding:4px 8px;font-size:0.75rem">Delete</button>
                    </td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
              : `<div class="empty-state"><h2>No contacts</h2><p>Add contacts or import a CSV with an <code>email</code> column.</p></div>`
          }
        </div>
        <p style="color:var(--text-muted);font-size:0.8rem;margin-top:12px">
          Marketing sends must respect consent and suppression. Incoming senders are never auto-added to marketing lists.
        </p>
      </div>`;

    $('#contactSearch')?.addEventListener('input', async (e) => {
      const q = e.target.value.trim();
      const data = await api('/contacts?q=' + encodeURIComponent(q));
      // simple re-render of table body only would be nicer; full refresh for brevity
      const rows = (data.contacts || [])
        .map(
          (c) => `
        <tr>
          <td style="padding:10px 12px">${escapeHtml(((c.firstName || '') + ' ' + (c.lastName || '')).trim() || '—')}</td>
          <td style="padding:10px 12px">${escapeHtml(c.email)}</td>
          <td style="padding:10px 12px">${escapeHtml(c.company || '—')}</td>
          <td style="padding:10px 12px">${c.consentMarketing && c.subscribed !== false ? 'Yes' : 'No'}</td>
          <td style="padding:10px 12px"><button type="button" class="btn btn-ghost" data-del="${c.id}" style="padding:4px 8px;font-size:0.75rem">Delete</button></td>
        </tr>`
        )
        .join('');
      const tb = container.querySelector('tbody');
      if (tb) {
        tb.innerHTML = rows;
        bindDelete();
      }
    });

    function bindDelete() {
      container.querySelectorAll('[data-del]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!confirm('Delete this contact?')) return;
          try {
            await api('/contacts/' + btn.dataset.del, { method: 'DELETE' });
            toast('Deleted', 'success');
            renderContacts(container);
          } catch (err) {
            toast(err.message, 'error');
          }
        });
      });
    }
    bindDelete();

    $('#addContactBtn')?.addEventListener('click', () => openContactModal(container));
    $('#exportContactsBtn')?.addEventListener('click', async () => {
      try {
        const token = firebase.auth().currentUser && (await firebase.auth().currentUser.getIdToken());
        const base = (await import('./config.js')).API_BASE;
        const res = await fetch(base + '/contacts/export', {
          headers: { Authorization: 'Bearer ' + token },
        });
        const blob = await res.blob();
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'contacts.csv';
        a.click();
        URL.revokeObjectURL(url);
      } catch (err) {
        toast(err.message, 'error');
      }
    });
    $('#importContactsBtn')?.addEventListener('click', () => {
      const backdrop = document.createElement('div');
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal">
          <header><h2>Import CSV</h2><button type="button" class="btn btn-ghost" data-close>✕</button></header>
          <div class="body">
            <p style="font-size:0.85rem;color:var(--text-muted)">Header must include <code>email</code>. Optional: firstName, lastName, company, phone.</p>
            <div class="field"><label>CSV text</label><textarea id="csvText" style="min-height:160px;font-family:monospace;font-size:12px"></textarea></div>
          </div>
          <footer>
            <button type="button" class="btn btn-ghost" data-close>Cancel</button>
            <button type="button" class="btn btn-primary" id="csvImport">Import</button>
          </footer>
        </div>`;
      document.body.appendChild(backdrop);
      const close = () => backdrop.remove();
      backdrop.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
      $('#csvImport', backdrop).addEventListener('click', async () => {
        try {
          const r = await api('/contacts/import', {
            method: 'POST',
            body: JSON.stringify({ csv: $('#csvText', backdrop).value }),
          });
          toast(`Created ${r.created.length}, skipped ${r.skipped.length}`, 'success');
          close();
          renderContacts(container);
        } catch (err) {
          toast(err.data?.message || err.message, 'error');
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="setup-state"><h2>Contacts unavailable</h2><p>${escapeHtml(err.message)}</p></div>`;
  }
}

function openContactModal(container) {
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `
    <div class="modal">
      <header><h2>Add contact</h2><button type="button" class="btn btn-ghost" data-close>✕</button></header>
      <div class="body">
        <div class="field"><label>Email</label><input id="ncEmail" type="email" required /></div>
        <div class="field"><label>First name</label><input id="ncFirst" type="text" /></div>
        <div class="field"><label>Last name</label><input id="ncLast" type="text" /></div>
        <div class="field"><label>Company</label><input id="ncCompany" type="text" /></div>
        <label style="display:flex;gap:8px;align-items:center;font-size:0.85rem">
          <input type="checkbox" id="ncConsent" /> Consent to marketing
        </label>
      </div>
      <footer>
        <button type="button" class="btn btn-ghost" data-close>Cancel</button>
        <button type="button" class="btn btn-primary" id="ncSave">Save</button>
      </footer>
    </div>`;
  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', close));
  $('#ncSave', backdrop).addEventListener('click', async () => {
    const email = $('#ncEmail', backdrop).value.trim();
    if (!email) { toast('Email required', 'error'); return; }
    try {
      await api('/contacts', {
        method: 'POST',
        body: JSON.stringify({
          email,
          firstName: $('#ncFirst', backdrop).value.trim(),
          lastName: $('#ncLast', backdrop).value.trim(),
          company: $('#ncCompany', backdrop).value.trim(),
          consentMarketing: $('#ncConsent', backdrop).checked,
          subscribed: true,
        }),
      });
      toast('Contact created', 'success');
      close();
      renderContacts(container);
    } catch (err) {
      toast(err.data?.message || err.message, 'error');
    }
  });
}


// Mobile menu toggle
$('#menuBtn')?.addEventListener('click', () => {
  $('.sidebar')?.classList.toggle('open');
});

console.log(`${APP_NAME} client ready · support ${SUPPORT_EMAIL}`);
