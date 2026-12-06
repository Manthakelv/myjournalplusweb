/**
 * MyJournal+ Advanced Admin — Phase 2
 * User management, profiles, heatmaps, engagement, account actions.
 */
(function () {
  "use strict";

  const cfg = window.MJ_ADMIN_CONFIG || {};
  const API = (cfg.managementApiBase || "http://localhost:4050").replace(/\/$/, "");

  if (!firebase.apps.length) {
    firebase.initializeApp(cfg.firebase || {});
  }
  const auth = firebase.auth();

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  const titles = {
    overview: "Executive Overview",
    users: "User Management",
    performance: "User Performance",
    retention: "Retention & Cohorts",
    ai: "AI Insights Analytics",
    features: "Feature Analytics",
    acquisition: "Acquisition & Referrals",
    subscriptions: "Subscriptions",
    payments: "Payments & Finance",
    fcm: "FCM Notifications",
    email: "Email Centre",
    messages: "In-App Messages",
    health: "System Health",
    settings: "Settings & Audit",
  };

  let usersCursor = null;
  let usersCursorStack = [];
  let selectedUid = null;
  let selectedDetail = null;
  let modalTab = "overview";

  function toast(msg) {
    const el = $("#toast");
    if (!el) return;
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove("show"), 3000);
  }

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function fmtDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString();
    } catch (_) {
      return "—";
    }
  }

  async function getIdToken() {
    const user = auth.currentUser;
    if (!user) throw new Error("Not signed in");
    return user.getIdToken();
  }

  async function api(path, options = {}) {
    const token = await getIdToken();
    const res = await fetch(API + path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
        ...(options.headers || {}),
      },
    });
    let body = null;
    try {
      body = await res.json();
    } catch (_) {
      body = null;
    }
    if (!res.ok) {
      const msg =
        (body && body.error && body.error.message) ||
        res.statusText ||
        "Request failed";
      const err = new Error(msg);
      err.status = res.status;
      err.body = body;
      throw err;
    }
    return body;
  }

  function showPanel(id) {
    $$(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.panel === id));
    $$(".panel").forEach((p) => p.classList.toggle("active", p.id === "panel-" + id));
    $("#pageTitle").textContent = titles[id] || id;
    closeMobileNav();
    if (id === "users") loadUsers({ reset: true });
    if (id === "overview") loadOverviewAnalytics();
    if (id === "ai") loadAiOverview();
    if (id === "subscriptions") loadSubscriptions();
    if (id === "payments") loadFinance();
    if (id === "fcm") fcmHistory();
    if (id === "health") loadSystemHealth();
    if (id === "settings") { refreshMe(); loadAudit(); }
    if (id === "retention") { /* wait for button */ }
    if (id === "features") { /* wait for button */ }
    if (id === "acquisition") { /* wait for button */ }
    if (id === "health") loadSystemHealth();
    if (id === "settings") refreshMe();
    if (id === "overview") refreshOverview();
  }

  $$(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => showPanel(btn.dataset.panel));
  });

  $("#menuToggle").addEventListener("click", () => {
    $("#sidebar").classList.toggle("open");
    $("#sidebarBackdrop").classList.toggle("show");
  });
  $("#sidebarBackdrop").addEventListener("click", closeMobileNav);
  function closeMobileNav() {
    $("#sidebar").classList.remove("open");
    $("#sidebarBackdrop").classList.remove("show");
  }

  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("#loginEmail").value.trim();
    const password = $("#loginPassword").value;
    const errEl = $("#loginError");
    const btn = $("#loginBtn");
    errEl.textContent = "";
    btn.disabled = true;
    try {
      await auth.signInWithEmailAndPassword(email, password);
    } catch (err) {
      errEl.textContent = err.message || "Sign-in failed";
      btn.disabled = false;
    }
  });

  $("#logoutBtn").addEventListener("click", () => auth.signOut());

  auth.onAuthStateChanged(async (user) => {
    if (!user) {
      $("#loginScreen").classList.remove("hidden");
      $("#appShell").classList.remove("ready");
      $("#loginBtn").disabled = false;
      return;
    }
    try {
      const verify = await api("/api/admin/auth/verify", { method: "POST" });
      if (!verify.ok || !verify.data || !verify.data.isAdmin) {
        await auth.signOut();
        $("#loginError").textContent = "This account is not an authorized administrator.";
        return;
      }
      enterApp(user);
    } catch (err) {
      console.warn("Admin verify failed", err);
      if (err.status === 403) {
        await auth.signOut();
        $("#loginError").textContent = "This account is not an authorized administrator.";
        return;
      }
      enterApp(user);
      toast("Management server unreachable — limited mode");
    }
  });

  function enterApp(user) {
    $("#loginScreen").classList.add("hidden");
    $("#appShell").classList.add("ready");
    $("#adminEmail").textContent = user.email || user.uid;
    $("#kpiAdmin").textContent = "Yes";
    refreshServerStatus();
    refreshOverview();
    loadEmailTemplates();
    loadEmailHistory();
  }

  async function refreshServerStatus() {
    const el = $("#serverStatus");
    const text = $("#serverStatusText");
    try {
      const res = await fetch(API + "/api/health");
      const body = await res.json();
      if (res.ok && body.ok) {
        el.classList.add("ok");
        el.classList.remove("err");
        text.textContent = "Server OK";
        $("#kpiServer").textContent = "Online";
        return body;
      }
      throw new Error("unhealthy");
    } catch (err) {
      el.classList.remove("ok");
      el.classList.add("err");
      text.textContent = "Server offline";
      $("#kpiServer").textContent = "Offline";
      return null;
    }
  }

  async function refreshHealth() {
    const detail = $("#healthDetail");
    detail.textContent = "Checking…";
    try {
      const res = await fetch(API + "/api/health/ready");
      const body = await res.json();
      detail.innerHTML =
        "<pre style=\"margin:0;white-space:pre-wrap;font-size:12px;color:inherit\">" +
        JSON.stringify(body, null, 2) +
        "</pre>";
    } catch (err) {
      detail.textContent = "Could not reach management server: " + (err.message || err);
    }
  }

  async function refreshMe() {
    const el = $("#settingsMe");
    el.textContent = "Loading…";
    try {
      const body = await api("/api/admin/auth/me");
      el.innerHTML =
        "<pre style=\"margin:0;white-space:pre-wrap;font-size:12px;color:inherit\">" +
        JSON.stringify(body.data, null, 2) +
        "</pre>";
    } catch (err) {
      el.textContent = err.message || "Failed to load profile";
    }
  }

  async function refreshOverview() {
    const live = $("#overviewLive");
    try {
      await refreshServerStatus();
      let me = null;
      try {
        const body = await api("/api/admin/auth/me");
        me = body.data;
      } catch (_) {}
      const lines = ["Production admin platform active"];
      if (me) lines.push("Admin: " + (me.email || me.uid));
      live.textContent = lines.join(" · ");
    } catch (_) {
      live.textContent = "Unable to refresh overview";
    }
  }

  async function loadUsers({ reset = false, direction = "next" } = {}) {
    const tbody = $("#usersTableBody");
    if (!tbody) return;
    tbody.innerHTML = "<tr><td colspan=\"5\" class=\"loading\">Loading…</td></tr>";
    const search = ($("#userSearch") && $("#userSearch").value.trim()) || "";
    const filter = ($("#userFilter") && $("#userFilter").value) || "all";
    const params = new URLSearchParams();
    params.set("limit", "40");
    if (search) params.set("search", search);
    if (filter && filter !== "all") params.set("filter", filter);

    if (reset) {
      usersCursor = null;
      usersCursorStack = [];
    } else if (direction === "next" && usersCursor) {
      params.set("startAfter", usersCursor);
    }

    try {
      const body = await api("/api/admin/users?" + params.toString());
      const users = body.data || [];
      const meta = body.meta || {};

      if (direction === "next" && usersCursor && !reset) {
        usersCursorStack.push(usersCursor);
      }
      usersCursor = meta.lastId || null;

      const nextBtn = $("#usersNextBtn");
      const prevBtn = $("#usersPrevBtn");
      if (nextBtn) nextBtn.disabled = !meta.hasMore;
      if (prevBtn) prevBtn.disabled = usersCursorStack.length === 0;
      const um = $("#usersMeta");
      if (um) um.textContent = users.length + " shown" + (meta.hasMore ? " · more available" : "");

      if (!users.length) {
        tbody.innerHTML = "<tr><td colspan=\"5\" class=\"empty-state\">No users match this filter.</td></tr>";
        return;
      }

      tbody.innerHTML = users
        .map((u) => {
          const name = esc(u.displayName || u.username || u.email || u.uid);
          const email = esc(u.email || u.uid);
          let statusPill = "<span class=\"pill pill-ok\">Active</span>";
          if (u.softDeleted) statusPill = "<span class=\"pill pill-del\">Deleted</span>";
          else if (u.suspended) statusPill = "<span class=\"pill pill-susp\">Suspended</span>";
          const plan = u.isPremium
            ? "<span class=\"pill pill-prem\">" + esc(u.subscriptionPlan || "premium") + "</span>"
            : "<span class=\"pill pill-free\">Free</span>";
          return (
            "<tr data-uid=\"" +
            esc(u.uid) +
            "\"><td><div style=\"font-weight:600\">" +
            name +
            "</div><div class=\"muted\" style=\"font-size:11px\">" +
            email +
            "</div></td><td>" +
            statusPill +
            "</td><td>" +
            plan +
            "</td><td class=\"muted\">" +
            esc(fmtDate(u.createdAt)) +
            "</td><td class=\"muted\">" +
            esc(fmtDate(u.lastActiveAt || u.lastLoginAt)) +
            "</td></tr>"
          );
        })
        .join("");

      $$("#usersTableBody tr[data-uid]").forEach((tr) => {
        tr.addEventListener("click", () => openUser(tr.getAttribute("data-uid")));
      });
    } catch (err) {
      tbody.innerHTML =
        "<tr><td colspan=\"5\" class=\"empty-state\">Failed to load users: " +
        esc(err.message) +
        "</td></tr>";
    }
  }

  const searchBtn = $("#userSearchBtn");
  if (searchBtn) searchBtn.addEventListener("click", () => loadUsers({ reset: true }));
  const refreshBtn = $("#userRefreshBtn");
  if (refreshBtn) refreshBtn.addEventListener("click", () => loadUsers({ reset: true }));
  const filterEl = $("#userFilter");
  if (filterEl) filterEl.addEventListener("change", () => loadUsers({ reset: true }));
  const searchEl = $("#userSearch");
  if (searchEl)
    searchEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter") loadUsers({ reset: true });
    });
  const nextBtn = $("#usersNextBtn");
  if (nextBtn) nextBtn.addEventListener("click", () => loadUsers({ direction: "next" }));
  const prevBtn = $("#usersPrevBtn");
  if (prevBtn) prevBtn.addEventListener("click", () => loadUsers({ reset: true }));

  const createBtn = $("#userCreateBtn");
  if (createBtn)
    createBtn.addEventListener("click", async () => {
      const email = prompt("Email for new user:");
      if (!email) return;
      const displayName = prompt("Display name (optional):") || undefined;
      const password =
        prompt("Temporary password (min 8 chars, or leave blank for reset link):") || undefined;
      try {
        const body = await api("/api/admin/users", {
          method: "POST",
          body: JSON.stringify({ email, displayName, password: password || undefined }),
        });
        toast("User created: " + (body.data && body.data.uid ? body.data.uid : ""));
        if (body.data && body.data.passwordResetLink) {
          console.info("Password reset link:", body.data.passwordResetLink);
          toast("Reset link issued — see browser console");
        }
        loadUsers({ reset: true });
      } catch (err) {
        toast(err.message || "Create failed");
      }
    });

  async function openUser(uid) {
    selectedUid = uid;
    selectedDetail = null;
    modalTab = "overview";
    $("#userModal").classList.remove("hidden");
    $("#modalTitle").textContent = "Loading…";
    $("#modalContent").innerHTML = "<div class=\"loading\">Loading profile…</div>";
    $("#modalActions").innerHTML = "";
    try {
      const body = await api("/api/admin/users/" + encodeURIComponent(uid));
      selectedDetail = body.data;
      renderModal();
    } catch (err) {
      $("#modalContent").innerHTML = "<div class=\"empty-state\">" + esc(err.message) + "</div>";
    }
  }

  function field(label, val) {
    return (
      "<div class=\"field\"><label>" +
      esc(label) +
      "</label><div class=\"val\">" +
      esc(val != null && val !== "" ? val : "—") +
      "</div></div>"
    );
  }
  function kpi(label, val) {
    return (
      "<div class=\"kpi\"><div class=\"label\">" +
      esc(label) +
      "</div><div class=\"value\" style=\"font-size:1.3rem\">" +
      esc(val != null ? val : "—") +
      "</div></div>"
    );
  }

  function renderHeatmap(hm) {
    const byDate = Object.create(null);
    (hm.days || []).forEach((d) => {
      byDate[d.date] = d;
    });
    const year = hm.year || new Date().getFullYear();
    const start = new Date(Date.UTC(year, 0, 1));
    const pad = start.getUTCDay();
    const cells = [];
    for (let i = 0; i < pad; i++) cells.push("<div class=\"hm-cell\" title=\"\"></div>");
    const end = new Date(Date.UTC(year + 1, 0, 1));
    for (let d = new Date(start); d < end; d.setUTCDate(d.getUTCDate() + 1)) {
      const key = d.toISOString().slice(0, 10);
      const rec = byDate[key];
      const intensity = rec ? rec.intensity || 0 : 0;
      const title = rec
        ? key + ": " + rec.journals + " journals, " + rec.moods + " moods"
        : key + ": no activity";
      cells.push(
        "<div class=\"hm-cell" +
          (intensity ? " i" + intensity : "") +
          "\" title=\"" +
          esc(title) +
          "\"></div>"
      );
    }
    return "<div class=\"heatmap\">" + cells.join("") + "</div>";
  }

  function renderModal() {
    const d = selectedDetail;
    if (!d) return;
    const p = d.profile || {};
    $("#modalTitle").textContent = p.displayName || p.username || p.email || p.uid || selectedUid;

    $$("#modalTabs .modal-tab").forEach((t) =>
      t.classList.toggle("active", t.dataset.tab === modalTab)
    );

    let html = "";
    if (modalTab === "overview") {
      html =
        "<div class=\"grid-2\">" +
        field("UID", p.uid) +
        field("Email", p.email) +
        field("Display name", p.displayName) +
        field("Username", p.username) +
        field("Account status", p.accountStatus) +
        field("Premium", p.isPremium ? "Yes" : "No") +
        field("Plan", p.subscriptionPlan) +
        field("Subscription status", p.subscriptionStatus) +
        field("Expiry", fmtDate(p.premiumExpiryDate)) +
        field("Created", fmtDate(p.createdAt)) +
        field("Last login", fmtDate(p.lastLoginAt)) +
        field("Last active", fmtDate(p.lastActiveAt)) +
        field("Auth disabled", d.auth && d.auth.disabled ? "Yes" : "No") +
        field("Email verified", d.auth && d.auth.emailVerified ? "Yes" : "No") +
        "</div>";
      if (p.suspensionReason) {
        html +=
          "<div class=\"card\" style=\"margin-top:12px\"><h3>Suspension reason</h3><p class=\"muted\">" +
          esc(p.suspensionReason) +
          "</p></div>";
      }
    } else if (modalTab === "activity") {
      const a = d.activity || {};
      html =
        "<div class=\"kpi-grid\">" +
        kpi("Journal entries", a.journalEntries) +
        kpi("Mood logs", a.moodLogs) +
        kpi("Goals created", a.goalsCreated) +
        kpi("Goals completed", a.goalsCompleted) +
        kpi("AI requests", a.aiRequests) +
        kpi("Active days (year)", a.activeDays) +
        kpi("Longest streak", a.streakDays) +
        "</div><p class=\"muted\" style=\"font-size:12px\">Counts are privacy-preserving. Journal text is never loaded.</p>";
    } else if (modalTab === "heatmap") {
      const hm = d.heatmap || { days: [], year: new Date().getFullYear() };
      html =
        "<p class=\"muted\" style=\"font-size:12px;margin-bottom:8px\">Activity heatmap for " +
        esc(hm.year) +
        " · " +
        (hm.activeDays || 0) +
        " active days · longest streak " +
        (hm.longestStreak || 0) +
        "</p>";
      html += renderHeatmap(hm);
      html +=
        "<div class=\"hm-legend\"><span>Less</span>" +
        [0, 1, 2, 3, 4]
          .map(function (i) {
            return "<span class=\"hm-cell" + (i ? " i" + i : "") + "\"></span>";
          })
          .join("") +
        "<span>More</span></div>";
    } else if (modalTab === "engagement") {
      const e = d.engagement || {};
      html =
        "<div class=\"card\"><div class=\"label muted\">Engagement score</div>" +
        "<div style=\"font-size:28px;font-weight:700\">" +
        (e.score != null ? e.score : "—") +
        "</div><div class=\"score-bar\"><span style=\"width:" +
        (e.score || 0) +
        "%\"></span></div>" +
        "<div style=\"margin-top:10px\"><span class=\"pill pill-eng-" +
        esc(e.classification || "dormant") +
        "\">" +
        esc(e.classificationLabel || e.classification || "—") +
        "</span></div><ul class=\"muted\" style=\"margin:12px 0 0;padding-left:18px;font-size:13px\">" +
        (e.reasons || [])
          .map(function (r) {
            return "<li>" + esc(r) + "</li>";
          })
          .join("") +
        "</ul><p class=\"muted\" style=\"font-size:11px;margin-top:12px\">This score measures product usage intensity. It is not a measure of mental health or wellbeing.</p></div>";
    } else if (modalTab === "history") {
      const logs = d.adminHistory || [];
      if (!logs.length) {
        html = "<div class=\"empty-state\">No admin actions recorded for this user.</div>";
      } else {
        html =
          "<div class=\"table-wrap\"><table class=\"users\"><thead><tr><th>When</th><th>Action</th><th>Admin</th><th>Reason</th></tr></thead><tbody>" +
          logs
            .map(function (l) {
              return (
                "<tr><td class=\"muted\">" +
                esc(fmtDate(l.createdAt)) +
                "</td><td>" +
                esc(l.action) +
                "</td><td class=\"muted\">" +
                esc(l.adminEmail || l.adminUid) +
                "</td><td class=\"muted\">" +
                esc(l.reason || "—") +
                "</td></tr>"
              );
            })
            .join("") +
          "</tbody></table></div>";
      }
    }

    $("#modalContent").innerHTML = html;
    renderModalActions(p);
  }

  function renderModalActions(p) {
    const actions = $("#modalActions");
    if (!p || !actions) {
      if (actions) actions.innerHTML = "";
      return;
    }
    const buttons = [];
    buttons.push(
      "<button class=\"btn btn-ghost\" data-act=\"revoke\" style=\"width:auto\">Revoke sessions</button>"
    );
    if (p.suspended && !p.softDeleted) {
      buttons.push(
        "<button class=\"btn btn-primary\" data-act=\"unsuspend\" style=\"width:auto\">Unsuspend</button>"
      );
    } else if (!p.softDeleted) {
      buttons.push(
        "<button class=\"btn btn-warn\" data-act=\"suspend\" style=\"width:auto\">Suspend</button>"
      );
    }
    if (p.softDeleted) {
      buttons.push(
        "<button class=\"btn btn-primary\" data-act=\"restore\" style=\"width:auto\">Restore</button>"
      );
    } else {
      buttons.push(
        "<button class=\"btn btn-warn\" data-act=\"soft-delete\" style=\"width:auto\">Soft delete</button>"
      );
    }
    buttons.push(
      "<button class=\"btn btn-danger\" data-act=\"hard-delete\" style=\"width:auto\">Hard delete…</button>"
    );
    actions.innerHTML = buttons.join("");
    actions.querySelectorAll("[data-act]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        runUserAction(btn.getAttribute("data-act"));
      });
    });
  }

  async function runUserAction(act) {
    const uid = selectedUid;
    if (!uid) return;
    try {
      if (act === "suspend") {
        const reason = prompt("Reason for suspension (required):");
        if (!reason) return;
        await api("/api/admin/users/" + encodeURIComponent(uid) + "/suspend", {
          method: "POST",
          body: JSON.stringify({ reason: reason }),
        });
        toast("User suspended");
      } else if (act === "unsuspend") {
        await api("/api/admin/users/" + encodeURIComponent(uid) + "/unsuspend", {
          method: "POST",
          body: JSON.stringify({ reason: "admin_unsuspend" }),
        });
        toast("User unsuspended");
      } else if (act === "soft-delete") {
        const reason = prompt("Reason for soft delete (required):");
        if (!reason) return;
        if (!confirm("Soft-delete this account? It can be restored later.")) return;
        await api("/api/admin/users/" + encodeURIComponent(uid) + "/soft-delete", {
          method: "POST",
          body: JSON.stringify({ reason: reason }),
        });
        toast("User soft-deleted");
      } else if (act === "restore") {
        await api("/api/admin/users/" + encodeURIComponent(uid) + "/restore", {
          method: "POST",
          body: JSON.stringify({ reason: "admin_restore" }),
        });
        toast("User restored");
      } else if (act === "revoke") {
        await api("/api/admin/users/" + encodeURIComponent(uid) + "/revoke-sessions", {
          method: "POST",
          body: JSON.stringify({ reason: "admin_revoke" }),
        });
        toast("Sessions revoked");
      } else if (act === "hard-delete") {
        const reason = prompt("Reason for PERMANENT deletion (required):");
        if (!reason) return;
        const conf = prompt("Type the user UID to confirm irreversible deletion:\n" + uid);
        if (conf !== uid) {
          toast("Confirmation mismatch — cancelled");
          return;
        }
        if (
          !confirm(
            "This permanently deletes Auth + profile data. Payments are retained. Continue?"
          )
        )
          return;
        const body = await api("/api/admin/users/" + encodeURIComponent(uid), {
          method: "DELETE",
          body: JSON.stringify({ reason: reason, confirmation: uid }),
        });
        toast("Hard delete completed");
        console.info("Hard delete report", body.data);
        $("#userModal").classList.add("hidden");
        loadUsers({ reset: true });
        return;
      }
      await openUser(uid);
      loadUsers({ reset: true });
    } catch (err) {
      toast(err.message || "Action failed");
    }
  }

  const closeBtn = $("#modalCloseBtn");
  if (closeBtn)
    closeBtn.addEventListener("click", function () {
      $("#userModal").classList.add("hidden");
    });
  const modal = $("#userModal");
  if (modal)
    modal.addEventListener("click", function (e) {
      if (e.target.id === "userModal") $("#userModal").classList.add("hidden");
    });
  $$("#modalTabs .modal-tab").forEach(function (t) {
    t.addEventListener("click", function () {
      modalTab = t.dataset.tab;
      renderModal();
    });
  });

  const lbBtn = $("#loadLeaderboardBtn");
  if (lbBtn)
    lbBtn.addEventListener("click", async function () {
      const tbody = $("#leaderboardBody");
      tbody.innerHTML = "<tr><td colspan=\"8\" class=\"loading\">Computing engagement…</td></tr>";
      const meta = $("#leaderboardMeta");
      if (meta) meta.textContent = "";
      try {
        const body = await api("/api/admin/users/leaderboard?limit=80");
        const rows = body.data || [];
        if (meta)
          meta.textContent =
            (body.meta && body.meta.note) || rows.length + " users scored";
        if (!rows.length) {
          tbody.innerHTML =
            "<tr><td colspan=\"8\" class=\"empty-state\">No users scored.</td></tr>";
          return;
        }
        tbody.innerHTML = rows
          .map(function (r, i) {
            const name = esc(r.displayName || r.email || r.uid);
            return (
              "<tr data-uid=\"" +
              esc(r.uid) +
              "\"><td>" +
              (i + 1) +
              "</td><td>" +
              name +
              (r.isPremium ? " <span class=\"pill pill-prem\">P</span>" : "") +
              "</td><td><b>" +
              (r.engagement && r.engagement.score != null ? r.engagement.score : "—") +
              "</b></td><td><span class=\"pill pill-eng-" +
              esc((r.engagement && r.engagement.classification) || "dormant") +
              "\">" +
              esc(
                (r.engagement && r.engagement.classificationLabel) ||
                  (r.engagement && r.engagement.classification) ||
                  "—"
              ) +
              "</span></td><td>" +
              (r.activity && r.activity.journalEntries != null
                ? r.activity.journalEntries
                : "—") +
              "</td><td>" +
              (r.activity && r.activity.moodLogs != null ? r.activity.moodLogs : "—") +
              "</td><td>" +
              (r.activity && r.activity.activeDays != null ? r.activity.activeDays : "—") +
              "</td><td>" +
              (r.activity && r.activity.streakDays != null ? r.activity.streakDays : "—") +
              "</td></tr>"
            );
          })
          .join("");
        $$("#leaderboardBody tr[data-uid]").forEach(function (tr) {
          tr.addEventListener("click", function () {
            openUser(tr.getAttribute("data-uid"));
          });
        });
      } catch (err) {
        tbody.innerHTML =
          "<tr><td colspan=\"8\" class=\"empty-state\">" + esc(err.message) + "</td></tr>";
      }
    });



  // ---------- Phase 3 Analytics ----------
  function renderSparkline(series) {
    if (!series || !series.length) return "<span class=\"muted\">No data</span>";
    const max = Math.max(1, ...series.map((d) => d.registrations));
    const bars = series
      .map((d) => {
        const h = Math.max(2, Math.round((d.registrations / max) * 64));
        return (
          "<div title=\"" +
          esc(d.date) +
          ": " +
          d.registrations +
          " regs\" style=\"display:inline-block;width:8px;margin-right:2px;height:" +
          h +
          "px;background:var(--accent);border-radius:2px 2px 0 0;vertical-align:bottom\"></div>"
        );
      })
      .join("");
    return (
      "<div style=\"display:flex;align-items:flex-end;height:72px\">" +
      bars +
      "</div>"
    );
  }

  async function loadOverviewAnalytics() {
    const live = $("#overviewLive");
    if (live) live.textContent = "Loading analytics sample…";
    try {
      const body = await api("/api/admin/analytics/overview");
      const d = body.data || {};
      const ov = d.overview || {};
      const tot = ov.totals || {};
      const act = ov.active || {};
      const set = (id, v) => {
        const el = $(id);
        if (el) el.textContent = v != null ? v : "—";
      };
      set("#kpiUsers", tot.usersInSample);
      set("#kpiDau", act.dau);
      set("#kpiWau", act.wau);
      set("#kpiMau", act.mau);
      set("#kpiPrem", tot.premium);
      set("#kpiNew7", tot.registeredThisWeek);
      const chart = $("#regTrendChart");
      if (chart) chart.innerHTML = renderSparkline((d.registrationTrend && d.registrationTrend.series) || []);
      const sig = $("#signalsList");
      if (sig) {
        const list = d.signals || [];
        sig.innerHTML = list
          .map(function (s) {
            return (
              "<div style=\"margin-bottom:8px\"><span class=\"pill " +
              (s.severity === "warning" ? "pill-susp" : "pill-ok") +
              "\">" +
              esc(s.type) +
              "</span> " +
              esc(s.message) +
              "</div>"
            );
          })
          .join("");
      }
      if (live) {
        const limits = (d.limitations || []).map(function (x) {
          return "• " + x;
        });
        live.innerHTML =
          esc(ov.methodology || "") +
          "<br><br>" +
          limits.map(esc).join("<br>");
      }
    } catch (err) {
      if (live) live.textContent = err.message || "Analytics failed";
    }
  }

  const refreshAnalyticsBtn = $("#refreshAnalyticsBtn");
  if (refreshAnalyticsBtn)
    refreshAnalyticsBtn.addEventListener("click", function () {
      loadOverviewAnalytics();
    });

  async function loadRetention() {
    const tbody = $("#cohortBody");
    if (!tbody) return;
    tbody.innerHTML = "<tr><td colspan=\"8\" class=\"loading\">Loading…</td></tr>";
    try {
      const body = await api("/api/admin/analytics/overview");
      const cohorts = (body.data && body.data.cohorts) || {};
      const rows = cohorts.cohorts || [];
      const def = $("#cohortDef");
      if (def) def.textContent = cohorts.definition || "";
      if (!rows.length) {
        tbody.innerHTML = "<tr><td colspan=\"8\" class=\"empty-state\">No cohort data</td></tr>";
      } else {
        tbody.innerHTML = rows
          .map(function (r) {
            function cell(h) {
              const v = r.rates && r.rates["day" + h];
              return v == null ? "—" : v + "%";
            }
            return (
              "<tr><td>" +
              esc(r.cohort) +
              "</td><td>" +
              r.size +
              "</td><td>" +
              cell(1) +
              "</td><td>" +
              cell(7) +
              "</td><td>" +
              cell(14) +
              "</td><td>" +
              cell(30) +
              "</td><td>" +
              cell(60) +
              "</td><td>" +
              cell(90) +
              "</td></tr>"
            );
          })
          .join("");
      }
      const churn = (body.data && body.data.churn) || {};
      const ck = $("#churnKpis");
      if (ck) {
        ck.innerHTML =
          kpiHtml("Active 30d", churn.activeLast30d) +
          kpiHtml("Churned ≈30d", churn.churnedApprox30d) +
          kpiHtml("Dormant 90d", churn.dormant90d) +
          kpiHtml("Reactivated", churn.reactivatedRecent);
      }
    } catch (err) {
      tbody.innerHTML =
        "<tr><td colspan=\"8\" class=\"empty-state\">" + esc(err.message) + "</td></tr>";
    }
  }

  function kpiHtml(label, val) {
    return (
      "<div class=\"kpi\"><div class=\"label\">" +
      esc(label) +
      "</div><div class=\"value\" style=\"font-size:1.2rem\">" +
      esc(val != null ? val : "—") +
      "</div></div>"
    );
  }

  const loadRetentionBtn = $("#loadRetentionBtn");
  if (loadRetentionBtn) loadRetentionBtn.addEventListener("click", loadRetention);

  async function loadFeatures() {
    const tbody = $("#featuresBody");
    if (!tbody) return;
    tbody.innerHTML = "<tr><td colspan=\"3\" class=\"loading\">Loading…</td></tr>";
    try {
      const body = await api("/api/admin/analytics/features");
      const data = body.data || {};
      const list = data.features || [];
      tbody.innerHTML = list
        .map(function (f) {
          return (
            "<tr><td>" +
            esc(f.label) +
            "</td><td>" +
            f.users +
            "</td><td>" +
            ((f.adoptionRate || 0) * 100).toFixed(1) +
            "%</td></tr>"
          );
        })
        .join("");
      const meta = $("#featuresMeta");
      if (meta)
        meta.textContent =
          "Sample " +
          (data.sampleUsers || 0) +
          " users · deep-sampled " +
          (data.deepSampled || 0) +
          ". " +
          (data.methodology || "");
    } catch (err) {
      tbody.innerHTML =
        "<tr><td colspan=\"3\" class=\"empty-state\">" + esc(err.message) + "</td></tr>";
    }
  }
  const loadFeaturesBtn = $("#loadFeaturesBtn");
  if (loadFeaturesBtn) loadFeaturesBtn.addEventListener("click", loadFeatures);

  async function loadAcquisition() {
    try {
      const body = await api("/api/admin/analytics/acquisition");
      const d = body.data || {};
      const a = d.acquisition || {};
      const act = d.activation || {};
      const ck = $("#acqKpis");
      if (ck) {
        ck.innerHTML =
          kpiHtml("Referred", a.referred) +
          kpiHtml("No referral attr.", a.noReferralAttribution) +
          kpiHtml("Referred → Premium", a.referredPremium) +
          kpiHtml("Activation rate", act.activationRate != null ? (act.activationRate * 100).toFixed(1) + "%" : "—") +
          kpiHtml("Premium conv.", act.premiumConversionRate != null ? (act.premiumConversionRate * 100).toFixed(1) + "%" : "—") +
          kpiHtml("Avg days to active", act.avgDaysToFirstActive);
      }
      const tb = $("#referrersBody");
      const refs = a.topReferrers || [];
      if (tb) {
        tb.innerHTML = refs.length
          ? refs
              .map(function (r) {
                return (
                  "<tr><td>" +
                  esc(r.uid) +
                  "</td><td>" +
                  r.referrals +
                  "</td></tr>"
                );
              })
              .join("")
          : "<tr><td colspan=\"2\" class=\"empty-state\">No referrers in sample</td></tr>";
      }
      const note = $("#acqNote");
      if (note) note.textContent = a.note || "";
    } catch (err) {
      toast(err.message || "Acquisition load failed");
    }
  }
  const loadAcquisitionBtn = $("#loadAcquisitionBtn");
  if (loadAcquisitionBtn) loadAcquisitionBtn.addEventListener("click", loadAcquisition);



  // ---------- Phase 4 AI ----------
  async function loadAiOverview() {
    try {
      const body = await api("/api/admin/ai/overview");
      const d = body.data || {};
      const usage = d.usage || {};
      const budget = d.budget || {};
      const cost = d.cost || {};
      const cfg = d.config || {};
      const set = function (id, v) {
        const el = $(id);
        if (el) el.textContent = v != null ? v : "—";
      };
      set("#aiTotalReq", (usage.logStats && usage.logStats.total) || usage.totalRequestsFromUserCounters);
      set("#aiUsers", usage.usersWithAiUsage);
      set("#aiSpend", budget.estimatedSpendUsd != null ? "$" + budget.estimatedSpendUsd : "—");
      set("#aiBudgetPct", budget.utilizationPct != null ? budget.utilizationPct + "%" : "—");
      set("#aiFreeLimit", cfg.freeUserLimit);
      set("#aiSuccess30d", usage.logStats?.successful ?? "—");
      set("#aiFailed30d", usage.logStats?.failed ?? "—");
      set("#aiFree30d", usage.logStats?.freeRequests ?? "—");
      set("#aiPremium30d", usage.logStats?.premiumRequests ?? "—");

      const alerts = d.alerts || [];
      const al = $("#aiAlerts");
      if (al) {
        al.innerHTML = alerts.length
          ? alerts
              .map(function (a) {
                return (
                  "<div style=\"margin-bottom:6px\"><span class=\"pill " +
                  (a.level === "critical" || a.level === "high" ? "pill-susp" : "pill-eng-regular") +
                  "\">" +
                  esc(a.level) +
                  "</span> " +
                  esc(a.message) +
                  "</div>"
                );
              })
              .join("")
          : "<span class=\"muted\">No budget threshold alerts</span>";
      }

      const b = await api("/api/admin/ai/budget");
      const settings = b.data || {};
      if ($("#aiBudgetMonthly")) $("#aiBudgetMonthly").value = settings.monthlyBudgetUsd ?? "";
      if ($("#aiBudgetDaily")) $("#aiBudgetDaily").value = settings.dailySpendThresholdUsd ?? "";
      if ($("#aiFreeLimitInput")) $("#aiFreeLimitInput").value = settings.freeUserLimit ?? "";
      if ($("#aiPremDaily")) $("#aiPremDaily").value = settings.premiumUserDailyLimit ?? "";
      if ($("#aiRatePerMinute")) $("#aiRatePerMinute").value = settings.rateLimitPerMinute ?? 8;
      if ($("#aiInputPrice")) $("#aiInputPrice").value = settings.tokenPricing?.inputPer1k ?? "";
      if ($("#aiOutputPrice")) $("#aiOutputPrice").value = settings.tokenPricing?.outputPer1k ?? "";
      if ($("#aiAvgTokens")) $("#aiAvgTokens").value = settings.tokenPricing?.avgTokensPerRequest ?? "";
      if ($("#aiWarningThresholds"))
        $("#aiWarningThresholds").value = (settings.warningThresholds || []).join(", ");
      if ($("#aiFeatureEnabled")) $("#aiFeatureEnabled").value = settings.featureEnabled === false ? "false" : "true";
      if ($("#aiEmergency")) $("#aiEmergency").value = settings.emergencyRestrict ? "true" : "false";
      if ($("#aiBaseUrl")) $("#aiBaseUrl").value = settings.aiInsightsBaseUrl || "";
      if ($("#aiConfigMeta"))
        $("#aiConfigMeta").textContent =
          "Updated " +
          (settings.updatedAt || "—") +
          " · free allowance: " +
          (d.freeAllowanceNote || "") +
          " Zero budget values disable their spend cap.";

      const top = usage.topUsers || [];
      const tb = $("#aiTopUsers");
      if (tb) {
        tb.innerHTML = top.length
          ? top
              .map(function (u) {
                return (
                  "<tr data-uid=\"" +
                  esc(u.uid) +
                  "\"><td>" +
                  esc(u.displayName || u.email || u.uid) +
                  "</td><td>" +
                  (u.isPremium ? "Yes" : "No") +
                  "</td><td>" +
                  u.aiRequests +
                  "</td></tr>"
                );
              })
              .join("")
          : "<tr><td colspan=\"3\" class=\"empty-state\">No AI usage counters on user docs</td></tr>";
        $$("#aiTopUsers tr[data-uid]").forEach(function (tr) {
          tr.addEventListener("click", function () {
            openUser(tr.getAttribute("data-uid"));
          });
        });
      }

      const note = $("#aiCostNote");
      if (note)
        note.textContent =
          (cost.disclaimer || "") +
          " Basis: " +
          (cost.basis || "—") +
          ". Pricing: in $" +
          (cost.pricingUsed && cost.pricingUsed.inputPer1k) +
          "/1k, out $" +
          (cost.pricingUsed && cost.pricingUsed.outputPer1k) +
          "/1k.";

      // Health
      try {
        const h = await api("/api/admin/ai/health");
        const hd = h.data || {};
        set(
          "#aiHealth",
          hd.reachable ? "OK " + (hd.responseTimeMs || "") + "ms" : hd.message || "Down"
        );
      } catch (e) {
        set("#aiHealth", "Error");
      }
    } catch (err) {
      toast(err.message || "AI overview failed");
    }
  }

  const loadAiBtn = $("#loadAiBtn");
  if (loadAiBtn) loadAiBtn.addEventListener("click", loadAiOverview);

  const saveAiBudgetBtn = $("#saveAiBudgetBtn");
  if (saveAiBudgetBtn)
    saveAiBudgetBtn.addEventListener("click", async function () {
      const thresholds = ($("#aiWarningThresholds").value || "")
        .split(",")
        .map(function (value) { return Number(value.trim()); })
        .filter(Number.isFinite);
      if (thresholds.length !== ($("#aiWarningThresholds").value || "").split(",").filter(function (value) { return value.trim(); }).length) {
        toast("Enter comma-separated numeric warning thresholds.");
        return;
      }
      const payload = {
        monthlyBudgetUsd: Number($("#aiBudgetMonthly").value),
        dailySpendThresholdUsd: Number($("#aiBudgetDaily").value),
        freeUserLimit: parseInt($("#aiFreeLimitInput").value, 10),
        premiumUserDailyLimit: parseInt($("#aiPremDaily").value, 10),
        rateLimitPerMinute: parseInt($("#aiRatePerMinute").value, 10),
        tokenPricing: {
          inputPer1k: Number($("#aiInputPrice").value),
          outputPer1k: Number($("#aiOutputPrice").value),
          avgTokensPerRequest: Number($("#aiAvgTokens").value),
        },
        warningThresholds: thresholds,
        emergencyRestrict: $("#aiEmergency").value === "true",
        featureEnabled: $("#aiFeatureEnabled").value === "true",
        aiInsightsBaseUrl: ($("#aiBaseUrl").value || "").trim(),
        reason: "admin_dashboard",
      };
      const numericValues = [
        payload.monthlyBudgetUsd,
        payload.dailySpendThresholdUsd,
        payload.freeUserLimit,
        payload.premiumUserDailyLimit,
        payload.rateLimitPerMinute,
        payload.tokenPricing.inputPer1k,
        payload.tokenPricing.outputPer1k,
        payload.tokenPricing.avgTokensPerRequest,
      ];
      if (!numericValues.every(Number.isFinite) || !thresholds.length) {
        toast("Complete all AI limits, pricing, and warning threshold fields with valid numbers.");
        return;
      }
      try {
        await api("/api/admin/ai/budget", {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        toast("AI budget config saved");
        loadAiOverview();
      } catch (err) {
        toast(err.message || "Save failed");
      }
    });

  const testAiHealthBtn = $("#testAiHealthBtn");
  if (testAiHealthBtn)
    testAiHealthBtn.addEventListener("click", async function () {
      try {
        const h = await api("/api/admin/ai/health");
        const hd = h.data || {};
        toast(
          hd.reachable
            ? "Reachable · " + (hd.responseTimeMs || "?") + "ms · " + (hd.urlHost || "")
            : "Unreachable: " + (hd.message || "")
        );
        if ($("#aiHealth"))
          $("#aiHealth").textContent = hd.reachable
            ? "OK " + (hd.responseTimeMs || "") + "ms"
            : hd.message || "Down";
      } catch (err) {
        toast(err.message || "Health check failed");
      }
    });

  // auto-load when opening AI panel



  // ---------- Phase 5 Finance & Subscriptions ----------
  async function loadSubscriptions() {
    const filter = ($("#subsFilter") && $("#subsFilter").value) || "premium";
    try {
      const body = await api("/api/admin/subscriptions?filter=" + encodeURIComponent(filter) + "&limit=100");
      const data = body.data || {};
      const summary = data.summary || {};
      const k = $("#subsKpis");
      if (k) {
        k.innerHTML =
          kpiHtml("Premium (page)", summary.premium) +
          kpiHtml("Monthly", summary.monthly) +
          kpiHtml("Yearly", summary.yearly) +
          kpiHtml("Lifetime", summary.lifetime) +
          kpiHtml("Manual", summary.manual);
      }
      const users = data.users || [];
      const tb = $("#subsBody");
      if (tb) {
        tb.innerHTML = users.length
          ? users
              .map(function (u) {
                return (
                  "<tr data-uid=\"" +
                  esc(u.uid) +
                  "\"><td>" +
                  esc(u.displayName || u.email || u.uid) +
                  "</td><td>" +
                  esc(u.subscriptionPlan || "—") +
                  "</td><td>" +
                  esc(u.subscriptionStatus || (u.isPremium ? "active" : "none")) +
                  "</td><td class=\"muted\">" +
                  esc(fmtDate(u.premiumExpiryDate)) +
                  "</td><td class=\"muted\">" +
                  esc(u.paymentProvider || "—") +
                  "</td></tr>"
                );
              })
              .join("")
          : "<tr><td colspan=\"5\" class=\"empty-state\">No matching subscriptions</td></tr>";
        $$("#subsBody tr[data-uid]").forEach(function (tr) {
          tr.addEventListener("click", function () {
            openUser(tr.getAttribute("data-uid"));
          });
        });
      }
    } catch (err) {
      toast(err.message || "Subscriptions load failed");
    }
  }

  const loadSubsBtn = $("#loadSubsBtn");
  if (loadSubsBtn) loadSubsBtn.addEventListener("click", loadSubscriptions);
  const subsFilter = $("#subsFilter");
  if (subsFilter) subsFilter.addEventListener("change", loadSubscriptions);

  const subActionBtn = $("#subActionBtn");
  if (subActionBtn)
    subActionBtn.addEventListener("click", async function () {
      const uid = ($("#subActionUid").value || "").trim();
      const planId = $("#subActionPlan").value;
      const action = $("#subActionType").value;
      const reason = ($("#subActionReason").value || "").trim();
      if (!uid || !reason) {
        toast("UID and reason required");
        return;
      }
      if (!confirm(action.toUpperCase() + " plan for " + uid + "?")) return;
      try {
        const path =
          action === "grant"
            ? "/api/admin/subscriptions/" + encodeURIComponent(uid) + "/grant"
            : action === "extend"
              ? "/api/admin/subscriptions/" + encodeURIComponent(uid) + "/extend"
              : "/api/admin/subscriptions/" + encodeURIComponent(uid) + "/revoke";
        const body =
          action === "revoke"
            ? { reason: reason }
            : action === "extend"
              ? { days: 30, reason: reason }
              : { planId: planId, reason: reason };
        await api(path, { method: "POST", body: JSON.stringify(body) });
        toast("Subscription updated");
        loadSubscriptions();
      } catch (err) {
        toast(err.message || "Action failed");
      }
    });

  async function loadFinance() {
    try {
      const body = await api("/api/admin/finance/overview");
      const d = body.data || {};
      const rev = d.revenue || {};
      const counts = rev.counts || {};
      const byCur = rev.byCurrency || {};
      const usd = byCur.USD ? byCur.USD.gross : null;
      const mwk = byCur.MWK ? byCur.MWK.gross : null;
      const k = $("#financeKpis");
      if (k) {
        k.innerHTML =
          kpiHtml("Completed pays", counts.completed) +
          kpiHtml("Paying users", counts.payingUsers) +
          kpiHtml("Pending", counts.pending) +
          kpiHtml("Refunded", counts.refunded) +
          kpiHtml("Gross USD", usd != null ? "$" + usd : "—") +
          kpiHtml("Gross MWK", mwk != null ? mwk : "—");
      }
      const note = $("#financeNote");
      if (note) note.textContent = (rev.note || "") + " " + (rev.methodology || "");

      const pays = await api("/api/admin/finance/payments?limit=50");
      const list = pays.data || [];
      const tb = $("#paymentsBody");
      if (tb) {
        tb.innerHTML = list.length
          ? list
              .map(function (p) {
                return (
                  "<tr><td class=\"muted\">" +
                  esc(fmtDate(p.createdAt)) +
                  "</td><td>" +
                  esc(p.uid) +
                  "</td><td>" +
                  esc(p.provider) +
                  "</td><td>" +
                  esc(p.plan) +
                  "</td><td>" +
                  esc(p.amount != null ? p.amount + " " + (p.currency || "") : "—") +
                  "</td><td>" +
                  esc(p.status) +
                  "</td></tr>"
                );
              })
              .join("")
          : "<tr><td colspan=\"6\" class=\"empty-state\">No payment records in sample</td></tr>";
      }

      const ex = (d.expenses && d.expenses.items) || [];
      const eb = $("#expensesBody");
      if (eb) {
        eb.innerHTML = ex.length
          ? ex
              .map(function (e) {
                return (
                  "<tr><td class=\"muted\">" +
                  esc(fmtDate(e.date || e.createdAt)) +
                  "</td><td>" +
                  esc(e.category) +
                  "</td><td>" +
                  esc(e.amount + " " + e.currency) +
                  "</td><td>" +
                  esc(e.description) +
                  "</td></tr>"
                );
              })
              .join("")
          : "<tr><td colspan=\"4\" class=\"empty-state\">No expenses recorded</td></tr>";
      }
    } catch (err) {
      toast(err.message || "Finance load failed");
    }
  }

  const loadFinanceBtn = $("#loadFinanceBtn");
  if (loadFinanceBtn) loadFinanceBtn.addEventListener("click", loadFinance);

  const expAddBtn = $("#expAddBtn");
  if (expAddBtn)
    expAddBtn.addEventListener("click", async function () {
      try {
        await api("/api/admin/finance/expenses", {
          method: "POST",
          body: JSON.stringify({
            category: $("#expCategory").value,
            amount: Number($("#expAmount").value),
            currency: $("#expCurrency").value,
            description: $("#expDesc").value,
          }),
        });
        toast("Expense recorded");
        loadFinance();
      } catch (err) {
        toast(err.message || "Failed");
      }
    });



  // ---------- Phase 6 Communications ----------
  function parseUids(str) {
    return String(str || "")
      .split(/[,\s]+/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  async function fcmEstimate() {
    const audience = $("#fcmAudience").value;
    const uids = parseUids($("#fcmUids").value);
    try {
      const body = await api("/api/admin/notifications/estimate", {
        method: "POST",
        body: JSON.stringify({ audience: audience, uids: uids }),
      });
      const d = body.data || {};
      $("#fcmStatus").textContent =
        "Estimate: " + d.userCount + " users · " + d.tokenCount + " tokens" + (d.estimateOnly ? " (sampled)" : "");
    } catch (err) {
      toast(err.message);
    }
  }

  async function fcmSend(dryRun) {
    const title = ($("#fcmTitle").value || "").trim();
    const bodyText = ($("#fcmBody").value || "").trim();
    if (!title || !bodyText) {
      toast("Title and body required");
      return;
    }
    if (!dryRun && !confirm("Send FCM to the selected audience?")) return;
    try {
      const body = await api("/api/admin/notifications/send", {
        method: "POST",
        body: JSON.stringify({
          title: title,
          body: bodyText,
          audience: $("#fcmAudience").value,
          uids: parseUids($("#fcmUids").value),
          clickUrl: ($("#fcmClick").value || "").trim() || null,
          dryRun: !!dryRun,
        }),
      });
      const d = body.data || {};
      $("#fcmStatus").textContent =
        (dryRun ? "Dry run · " : "Sent · ") +
        "success " +
        (d.successCount || 0) +
        " · fail " +
        (d.failureCount || 0) +
        " · invalid " +
        (d.invalidTokens || 0) +
        " · campaign " +
        (d.campaignId || "");
      toast(dryRun ? "Dry run complete" : "FCM campaign finished");
    } catch (err) {
      toast(err.message || "FCM failed");
    }
  }

  async function fcmHistory() {
    try {
      const body = await api("/api/admin/notifications?limit=30");
      const rows = body.data || [];
      const tb = $("#fcmHistoryBody");
      if (!tb) return;
      tb.innerHTML = rows.length
        ? rows
            .map(function (c) {
              return (
                "<tr><td class=\"muted\">" +
                esc(fmtDate(c.createdAt)) +
                "</td><td>" +
                esc(c.title) +
                "</td><td>" +
                esc(c.status) +
                "</td><td>" +
                (c.successCount != null ? c.successCount : "—") +
                "</td><td>" +
                (c.failureCount != null ? c.failureCount : "—") +
                "</td><td>" +
                (c.invalidTokens != null ? c.invalidTokens : "—") +
                "</td></tr>"
              );
            })
            .join("")
        : "<tr><td colspan=\"6\" class=\"empty-state\">No campaigns yet</td></tr>";
    } catch (err) {
      toast(err.message);
    }
  }

  if ($("#fcmEstimateBtn")) $("#fcmEstimateBtn").addEventListener("click", fcmEstimate);
  if ($("#fcmDryBtn"))
    $("#fcmDryBtn").addEventListener("click", function () {
      fcmSend(true);
    });
  if ($("#fcmSendBtn"))
    $("#fcmSendBtn").addEventListener("click", function () {
      fcmSend(false);
    });
  if ($("#fcmHistoryBtn")) $("#fcmHistoryBtn").addEventListener("click", fcmHistory);

  let emailTemplateDefinitions = {};
  let emailPreviewSequence = 0;
  let emailPreviewTimer = null;

  function emailValues() {
    return {
      userName: ($("#emailUserName").value || "").trim(),
      email: ($("#emailAddress").value || "").trim(),
      title: ($("#emailTitle").value || "").trim(),
      message: ($("#emailMessage").value || "").trim(),
      actionText: ($("#emailActionText").value || "").trim(),
      actionUrl: ($("#emailActionUrl").value || "").trim(),
      expiryDate: ($("#emailExpiryDate").value || "").trim(),
      daysRemaining: ($("#emailDaysRemaining").value || "").trim(),
      planName: ($("#emailPlanName").value || "").trim(),
      supportEmail: ($("#emailSupportEmail").value || "").trim(),
      currentYear: String(new Date().getFullYear()),
    };
  }

  function emailPayload() {
    return {
      template: $("#emailTemplate").value || "custom",
      subject: ($("#emailSubject").value || "").trim(),
      values: emailValues(),
    };
  }

  function setEmailTemplateDefaults(name) {
    const template = emailTemplateDefinitions[name];
    if (!template) return;
    $("#emailSubject").value = template.subject || "";
    $("#emailTitle").value = template.title || "";
    $("#emailMessage").value = template.message || "";
    $("#emailActionText").value = template.actionText || "";
    $("#emailActionUrl").value = template.actionUrl || "";
    $("#emailPreviewStatus").textContent = "The footer is automatically applied to every delivery.";
    scheduleEmailPreview();
  }

  async function loadEmailTemplates() {
    try {
      const body = await api("/api/admin/emails/templates");
      emailTemplateDefinitions = body.data || {};
      if (Object.keys(emailTemplateDefinitions).length) {
        const select = $("#emailTemplate");
        const current = select.value;
        select.innerHTML = Object.keys(emailTemplateDefinitions)
          .map(function (name) {
            return '<option value="' + esc(name) + '">' + esc(emailTemplateDefinitions[name].label || name) + "</option>";
          })
          .join("");
        select.value = emailTemplateDefinitions[current] ? current : "welcome";
        setEmailTemplateDefaults(select.value);
      }
    } catch (err) {
      $("#emailPreviewStatus").textContent = "Templates could not be loaded: " + err.message;
    }
  }

  function scheduleEmailPreview() {
    clearTimeout(emailPreviewTimer);
    emailPreviewTimer = setTimeout(renderEmailPreview, 300);
  }

  async function renderEmailPreview() {
    const sequence = ++emailPreviewSequence;
    const status = $("#emailPreviewStatus");
    status.textContent = "Updating preview…";
    try {
      const body = await api("/api/admin/emails/preview", {
        method: "POST",
        body: JSON.stringify(emailPayload()),
      });
      if (sequence !== emailPreviewSequence) return;
      $("#emailPreview").srcdoc = body.data.html;
      status.textContent = "Preview updated. Footer is automatically applied to every delivery.";
    } catch (err) {
      if (sequence !== emailPreviewSequence) return;
      status.textContent = "Preview needs attention: " + err.message;
    }
  }

  function validateEmailComposer() {
    const payload = emailPayload();
    if (!payload.subject || !payload.values.title || !payload.values.message) {
      throw new Error("Subject, heading, and message are required.");
    }
    if (payload.values.actionUrl) {
      let actionUrl;
      try {
        actionUrl = new URL(payload.values.actionUrl);
      } catch (_) {
        throw new Error("Enter a valid HTTPS button destination.");
      }
      if (actionUrl.protocol !== "https:" || actionUrl.username || actionUrl.password) {
        throw new Error("Button destination must use HTTPS.");
      }
    }
    return payload;
  }

  async function sendEmailTest() {
    const status = $("#emailStatus");
    try {
      const payload = validateEmailComposer();
      const testTo = ($("#emailTestTo").value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testTo)) {
        throw new Error("Enter a valid test email address.");
      }
      $("#emailTestBtn").disabled = true;
      status.textContent = "Sending test email…";
      const body = await api("/api/admin/emails/test", {
        method: "POST",
        body: JSON.stringify({ ...payload, testTo }),
      });
      const result = body.data && body.data.result;
      if (result && result.ok) {
        status.textContent = "Test email accepted by " + result.provider + ".";
        toast("Test email accepted");
      } else {
        status.textContent = "Test email was not accepted: " + ((result && result.error) || "email provider is not configured");
      }
    } catch (err) {
      status.textContent = err.message || "Test email failed.";
      toast(err.message);
    } finally {
      $("#emailTestBtn").disabled = false;
    }
  }

  function showEmailProgress(progress) {
    const bar = $("#emailProgress");
    const total = Number(progress && progress.total) || 0;
    const processed = Number(progress && progress.processed) || 0;
    bar.classList.remove("hidden");
    bar.max = total || 1;
    bar.value = Math.min(processed, total || 1);
    $("#emailStatus").textContent =
      "Sending… " +
      processed +
      " / " +
      total +
      " · accepted " +
      (progress.accepted || 0) +
      " · failed " +
      (progress.failed || 0);
  }

  async function waitForEmailJob(jobId) {
    const encodedId = encodeURIComponent(jobId);
    for (let attempt = 0; attempt < 180; attempt += 1) {
      const response = await api("/api/admin/jobs/email/" + encodedId);
      const job = response.data || {};
      if (job.progress && typeof job.progress === "object") showEmailProgress(job.progress);
      else $("#emailStatus").textContent = "Campaign " + (job.status || "queued") + "…";
      if (job.status === "completed") return job.result || {};
      if (job.status === "failed") throw new Error(job.failedReason || "Email campaign failed.");
      if (job.status === "not_found") throw new Error("Email job was not found.");
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    throw new Error("Campaign is still processing. Refresh email history for its latest status.");
  }

  async function sendEmailCampaign() {
    const status = $("#emailStatus");
    const progress = $("#emailProgress");
    try {
      const payload = validateEmailComposer();
      if (payload.template === "password_recovery") {
        throw new Error("Use the user’s secure password-reset action; password recovery cannot be sent as a campaign.");
      }
      const audience = $("#emailAudience").value;
      const uids = parseUids($("#emailUids").value);
      if (audience === "selected" && !uids.length) {
        throw new Error("Add at least one UID for a selected audience.");
      }
      if (!confirm("Send this branded email to the selected audience?")) return;
      $("#emailSendBtn").disabled = true;
      $("#emailTestBtn").disabled = true;
      progress.classList.remove("hidden");
      progress.removeAttribute("value");
      status.textContent = "Preparing campaign…";
      const response = await api("/api/admin/emails/send", {
        method: "POST",
        body: JSON.stringify({ ...payload, audience, uids }),
      });
      const result = response.data || {};
      if (result.jobId) {
        const completed = await waitForEmailJob(result.jobId);
        status.textContent =
          "Campaign complete · accepted " +
          (completed.accepted || 0) +
          " · failed " +
          (completed.failed || 0);
      } else {
        status.textContent =
          "Campaign complete · accepted " +
          (result.accepted || 0) +
          " · failed " +
          (result.failed || 0) +
          (result.providerConfigured === false ? " · email provider is not configured" : "");
      }
      progress.value = 100;
      progress.max = 100;
      toast("Email campaign finished");
      loadEmailHistory();
    } catch (err) {
      status.textContent = err.message || "Email campaign failed.";
      toast(err.message);
    } finally {
      $("#emailSendBtn").disabled = false;
      $("#emailTestBtn").disabled = false;
    }
  }

  async function loadEmailHistory() {
    try {
      const body = await api("/api/admin/emails/campaigns");
      const rows = body.data || [];
      $("#emailHistoryBody").innerHTML = rows.length
        ? rows.map(function (campaign) {
            return (
              "<tr><td class=\"muted\">" +
              esc(fmtDate(campaign.createdAt)) +
              "</td><td>" +
              esc(campaign.subject || "—") +
              "</td><td>" +
              esc(campaign.status || "—") +
              "</td><td>" +
              (campaign.accepted != null ? campaign.accepted : "—") +
              "</td><td>" +
              (campaign.failed != null ? campaign.failed : "—") +
              "</td><td>" +
              (campaign.recipientCount != null ? campaign.recipientCount : "—") +
              "</td></tr>"
            );
          }).join("")
        : '<tr><td colspan="6" class="empty-state">No email campaigns yet.</td></tr>';
    } catch (err) {
      $("#emailHistoryBody").innerHTML =
        '<tr><td colspan="6" class="empty-state">' + esc(err.message) + "</td></tr>";
    }
  }

  if ($("#emailTemplate"))
    $("#emailTemplate").addEventListener("change", function () {
      setEmailTemplateDefaults(this.value);
    });
  $$(".email-control").forEach(function (input) {
    input.addEventListener("input", scheduleEmailPreview);
  });
  if ($("#emailTestBtn")) $("#emailTestBtn").addEventListener("click", sendEmailTest);
  if ($("#emailSendBtn")) $("#emailSendBtn").addEventListener("click", sendEmailCampaign);
  if ($("#emailHistoryBtn")) $("#emailHistoryBtn").addEventListener("click", loadEmailHistory);
  $$("[data-email-preview]").forEach(function (button) {
    button.addEventListener("click", function () {
      const mobile = button.dataset.emailPreview === "mobile";
      $("#emailPreview").style.width = mobile ? "375px" : "100%";
      $$("[data-email-preview]").forEach(function (toggle) {
        const active = toggle === button;
        toggle.classList.toggle("active", active);
        toggle.setAttribute("aria-pressed", active ? "true" : "false");
      });
    });
  });

  if ($("#msgSendBtn"))
    $("#msgSendBtn").addEventListener("click", async function () {
      const title = ($("#msgTitle").value || "").trim();
      const bodyText = ($("#msgBody").value || "").trim();
      if (!title || !bodyText) {
        toast("Title and message required");
        return;
      }
      try {
        const body = await api("/api/admin/messages/send", {
          method: "POST",
          body: JSON.stringify({
            title: title,
            body: bodyText,
            audience: $("#msgAudience").value,
            uids: parseUids($("#msgUids").value),
          }),
        });
        $("#msgStatus").textContent = "Sent to " + ((body.data && body.data.sent) || 0) + " users";
        toast("In-app messages written");
      } catch (err) {
        toast(err.message);
      }
    });



  // ---------- Phase 7 System / Exports / Intelligence ----------
  async function loadSystemHealth() {
    try {
      const body = await api("/api/admin/system/health");
      const d = body.data || {};
      const checks = d.checks || {};
      const k = $("#systemHealthKpis");
      if (k) {
        k.innerHTML =
          kpiHtml("Overall", d.status) +
          kpiHtml("Firestore", checks.firestore && checks.firestore.ok ? "OK" : "FAIL") +
          kpiHtml("AI backend", checks.aiBackend && checks.aiBackend.reachable ? "OK" : checks.aiBackend && checks.aiBackend.configured ? "DOWN" : "N/A") +
          kpiHtml("Email configured", checks.emailConfigured ? "Yes" : "No");
      }
      const al = $("#systemAlerts");
      if (al) {
        const alerts = d.alerts || [];
        al.innerHTML = alerts.length
          ? alerts
              .map(function (a) {
                return (
                  "<div style=\"margin-bottom:6px\"><span class=\"pill " +
                  (a.level === "critical" || a.level === "high" ? "pill-susp" : "pill-eng-regular") +
                  "\">" +
                  esc(a.level) +
                  "</span> " +
                  esc(a.service) +
                  ": " +
                  esc(a.message) +
                  "</div>"
                );
              })
              .join("")
          : "No alerts";
      }
      const detail = $("#healthDetail");
      if (detail)
        detail.innerHTML =
          "<pre style=\"margin:0;white-space:pre-wrap;font-size:12px;color:inherit\">" +
          esc(JSON.stringify(d, null, 2)) +
          "</pre>";
    } catch (err) {
      toast(err.message);
    }
  }

  if ($("#loadSystemHealthBtn")) $("#loadSystemHealthBtn").addEventListener("click", loadSystemHealth);

  async function loadAudit() {
    try {
      const body = await api("/api/admin/audit-logs?limit=50");
      const rows = body.data || [];
      const tb = $("#auditBody");
      if (!tb) return;
      tb.innerHTML = rows.length
        ? rows
            .map(function (l) {
              return (
                "<tr><td class=\"muted\">" +
                esc(fmtDate(l.createdAt)) +
                "</td><td>" +
                esc(l.action) +
                "</td><td class=\"muted\">" +
                esc(l.adminEmail || l.adminUid) +
                "</td><td class=\"muted\">" +
                esc(l.targetUid || "—") +
                "</td><td class=\"muted\">" +
                esc(l.reason || "—") +
                "</td></tr>"
              );
            })
            .join("")
        : "<tr><td colspan=\"5\" class=\"empty-state\">No audit entries</td></tr>";
    } catch (err) {
      toast(err.message);
    }
  }
  if ($("#loadAuditBtn")) $("#loadAuditBtn").addEventListener("click", loadAudit);

  async function loadAtRisk() {
    try {
      const body = await api("/api/admin/intelligence/at-risk?limit=40");
      const d = body.data || {};
      const rows = d.users || [];
      const tb = $("#atRiskBody");
      if (!tb) return;
      tb.innerHTML = rows.length
        ? rows
            .map(function (u) {
              return (
                "<tr data-uid=\"" +
                esc(u.uid) +
                "\"><td>" +
                esc(u.displayName || u.email || u.uid) +
                "</td><td>" +
                u.daysSinceLastActive +
                "</td><td>" +
                (u.isPremium ? "Yes" : "No") +
                "</td><td class=\"muted\">" +
                esc((u.reasons || []).join("; ")) +
                "</td></tr>"
              );
            })
            .join("")
        : "<tr><td colspan=\"4\" class=\"empty-state\">None detected in sample</td></tr>";
      $$("#atRiskBody tr[data-uid]").forEach(function (tr) {
        tr.addEventListener("click", function () {
          openUser(tr.getAttribute("data-uid"));
        });
      });
    } catch (err) {
      toast(err.message);
    }
  }
  if ($("#loadAtRiskBtn")) $("#loadAtRiskBtn").addEventListener("click", loadAtRisk);

  async function loadRecs() {
    try {
      const body = await api("/api/admin/intelligence/recommendations");
      const d = body.data || {};
      const list = d.recommendations || [];
      const el = $("#recsList");
      if (!el) return;
      el.innerHTML = list
        .map(function (r) {
          return (
            "<div style=\"margin-bottom:12px\"><span class=\"pill pill-eng-regular\">" +
            esc(r.priority) +
            "</span> <strong>" +
            esc(r.title) +
            "</strong><ul style=\"margin:6px 0 0;padding-left:18px\">" +
            (r.suggestedActions || [])
              .map(function (a) {
                return "<li>" + esc(a) + "</li>";
              })
              .join("") +
            "</ul></div>"
          );
        })
        .join("");
    } catch (err) {
      toast(err.message);
    }
  }
  if ($("#loadRecsBtn")) $("#loadRecsBtn").addEventListener("click", loadRecs);

  if ($("#exportBtn"))
    $("#exportBtn").addEventListener("click", async function () {
      const type = $("#exportType").value;
      const format = $("#exportFormat").value;
      try {
        const token = await getIdToken();
        const url = API + "/api/admin/exports/" + encodeURIComponent(type) + "?format=" + encodeURIComponent(format);
        const res = await fetch(url, { headers: { Authorization: "Bearer " + token } });
        if (!res.ok) {
          const t = await res.text();
          throw new Error(t || res.statusText);
        }
        const blob = await res.blob();
        const disp = res.headers.get("Content-Disposition") || "";
        const match = /filename=\"?([^\";]+)\"?/.exec(disp);
        const filename = match ? match[1] : type + "." + format;
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast("Export downloaded");
      } catch (err) {
        toast(err.message || "Export failed");
      }
    });

  setInterval(refreshServerStatus, 60000);
})();
