const state = {
  user: null,
  meta: { wards: [], departments: [], sourceTypes: [], issueTypes: [] },
  reports: [],
  usersDirectory: [],
  currentView: 'dashboard'
};

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Request failed');
  }
  return data;
}

function showAlert(message, isError = false) {
  const el = document.getElementById('alertBanner');
  el.textContent = message;
  el.className = isError ? 'alert alert-error' : 'alert';
  setTimeout(() => {
    el.classList.add('hidden');
  }, 4500);
}

function switchView(viewName) {
  state.currentView = viewName;
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
  const target = document.getElementById(`view-${viewName}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });

  if (viewName === 'dashboard') loadDashboard();
  if (viewName === 'reports') loadReports();
  if (viewName === 'submit') updateSubmitAuthNotice();
  if (viewName === 'guide') loadGuidelines();
  if (viewName === 'account') loadAccountView();
}

function renderAuthControls() {
  const container = document.getElementById('authControls');
  const mineWrap = document.getElementById('mineFilterWrap');

  if (state.user) {
    const roleLabel = state.user.role === 'inspector' ? 'Inspector' : 'Citizen';
    container.innerHTML = `
      <button type="button" class="user-pill" id="userPillBtn" title="View or edit account details">${escapeHtml(state.user.name)} · ${roleLabel}</button>
      <button type="button" class="btn btn-outline btn-sm" id="logoutBtn">Sign Out</button>
    `;
    document.getElementById('userPillBtn').addEventListener('click', () => switchView('account'));
    document.getElementById('logoutBtn').addEventListener('click', handleLogout);
    mineWrap.classList.remove('hidden');
  } else {
    container.innerHTML = `
      <button type="button" class="btn btn-outline btn-sm" id="openAuthBtn">Sign In</button>
    `;
    document.getElementById('openAuthBtn').addEventListener('click', () => openAuthModal('login'));
    mineWrap.classList.add('hidden');
    document.getElementById('filterMine').checked = false;
  }

  updateSubmitAuthNotice();
  if (state.currentView === 'account') loadAccountView();
}

function updateSubmitAuthNotice() {
  const notice = document.getElementById('submitAuthNotice');
  if (state.user) {
    notice.classList.add('hidden');
  } else {
    notice.classList.remove('hidden');
  }
}

function openAuthModal(tab = 'login') {
  const modal = document.getElementById('authModal');
  modal.classList.remove('hidden');
  setAuthTab(tab);
  document.getElementById('authError').classList.add('hidden');
}

function closeAuthModal() {
  document.getElementById('authModal').classList.add('hidden');
}

function setAuthTab(tab) {
  document.querySelectorAll('.tab-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.authTab === tab);
  });
  document.getElementById('loginForm').classList.toggle('hidden', tab !== 'login');
  document.getElementById('registerForm').classList.toggle('hidden', tab !== 'register');
  document.getElementById('authError').classList.add('hidden');
}

async function handleLogout() {
  await apiFetch('/api/auth/logout', { method: 'POST' });
  state.user = null;
  renderAuthControls();
  showAlert('You have been signed out.');
  if (state.currentView === 'reports') loadReports();
}

function populateSelectOptions() {
  const { wards, departments, sourceTypes, issueTypes } = state.meta;

  const filterWard = document.getElementById('filterWard');
  filterWard.innerHTML = '<option value="All">All Wards</option>' +
    wards.map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');

  const repWard = document.getElementById('repWard');
  repWard.innerHTML = wards.map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');

  const regWard = document.getElementById('regWard');
  regWard.innerHTML = wards.map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');

  const editUserWard = document.getElementById('editUserWard');
  editUserWard.innerHTML = (departments && departments.length ? departments : wards)
    .map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`)
    .join('');

  const repSource = document.getElementById('repSource');
  repSource.innerHTML = sourceTypes.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');

  const repIssue = document.getElementById('repIssue');
  repIssue.innerHTML = issueTypes.map((i) => `<option value="${escapeHtml(i)}">${escapeHtml(i)}</option>`).join('');
}

async function loadDashboard() {
  try {
    const data = await apiFetch('/api/dashboard');
    document.getElementById('statTotal').textContent = data.summary.total;
    document.getElementById('statPending').textContent = data.summary.pending;
    document.getElementById('statInspecting').textContent = data.summary.inspecting;
    document.getElementById('statResolved').textContent = data.summary.resolved;

    const maxWard = Math.max(1, ...data.byWard.map((w) => w.total));
    document.getElementById('wardChart').innerHTML = data.byWard.length
      ? data.byWard
          .map((item) => {
            const pct = Math.round((item.total / maxWard) * 100);
            return `
              <div class="bar-row">
                <div class="bar-meta">
                  <span>${escapeHtml(item.ward)}</span>
                  <strong>${item.active} active / ${item.total} total</strong>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
              </div>
            `;
          })
          .join('')
      : '<p class="subtitle">No ward data available.</p>';

    const maxIssue = Math.max(1, ...data.byIssue.map((i) => i.total));
    document.getElementById('issueChart').innerHTML = data.byIssue.length
      ? data.byIssue
          .map((item) => {
            const pct = Math.round((item.total / maxIssue) * 100);
            return `
              <div class="bar-row">
                <div class="bar-meta">
                  <span>${escapeHtml(item.issue_type)}</span>
                  <strong>${item.total}</strong>
                </div>
                <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
              </div>
            `;
          })
          .join('')
      : '<p class="subtitle">No reports yet.</p>';

    const tbody = document.getElementById('recentTableBody');
    tbody.innerHTML = data.recentReports.length
      ? data.recentReports
          .map(
            (r) => `
          <tr>
            <td><span class="ticket-id">${escapeHtml(r.ticket_code)}</span></td>
            <td>
              ${escapeHtml(r.ward)}
              <span class="sub-text">${escapeHtml(r.location_detail)}</span>
            </td>
            <td>${escapeHtml(r.issue_type)}</td>
            <td><span class="badge sev-${escapeHtml(r.severity)}">${escapeHtml(r.severity)}</span></td>
            <td><span class="badge status-${escapeHtml(r.status)}">${escapeHtml(r.status)}</span></td>
            <td>${r.confirmations} residents</td>
          </tr>
        `
          )
          .join('')
      : '<tr><td colspan="6">No reports recorded yet.</td></tr>';
  } catch (err) {
    showAlert(err.message, true);
  }
}

async function loadReports() {
  const params = new URLSearchParams();
  const search = document.getElementById('filterSearch').value.trim();
  const ward = document.getElementById('filterWard').value;
  const status = document.getElementById('filterStatus').value;
  const severity = document.getElementById('filterSeverity').value;
  const mine = document.getElementById('filterMine').checked;

  if (search) params.set('search', search);
  if (ward !== 'All') params.set('ward', ward);
  if (status !== 'All') params.set('status', status);
  if (severity !== 'All') params.set('severity', severity);
  if (mine) params.set('mine', 'true');

  try {
    const data = await apiFetch(`/api/reports?${params.toString()}`);
    state.reports = data.reports;
    renderReportsList();
  } catch (err) {
    showAlert(err.message, true);
  }
}

function renderReportsList() {
  const container = document.getElementById('reportsList');
  if (!state.reports.length) {
    container.innerHTML = '<div class="card"><p class="subtitle">No water quality reports match the selected filters.</p></div>';
    return;
  }

  const isInspector = state.user && state.user.role === 'inspector';

  container.innerHTML = state.reports
    .map((r) => {
      const canDelete =
        isInspector || (state.user && r.user_id === state.user.id && r.status === 'Pending');
      const confirmClass = r.user_confirmed ? 'btn btn-confirmed btn-sm' : 'btn btn-outline btn-sm';
      const confirmLabel = r.user_confirmed ? `Confirmed (${r.confirmations})` : `Confirm Issue (${r.confirmations})`;

      return `
        <article class="report-card" data-id="${r.id}">
          <div class="report-top">
            <div>
              <span class="ticket-id">${escapeHtml(r.ticket_code)}</span>
              <span class="badge status-${escapeHtml(r.status)}">${escapeHtml(r.status)}</span>
              <span class="badge sev-${escapeHtml(r.severity)}">${escapeHtml(r.severity)} Severity</span>
            </div>
            <span class="sub-text">Reported ${escapeHtml(r.created_at)} by ${escapeHtml(r.reporter_name)}</span>
          </div>

          <h3 class="report-title">${escapeHtml(r.issue_type)} — ${escapeHtml(r.source_type)}</h3>
          <div class="report-meta">${escapeHtml(r.ward)} · ${escapeHtml(r.location_detail)}</div>
          <p class="report-desc">${escapeHtml(r.description)}</p>

          ${
            r.inspector_note
              ? `<div class="inspector-note"><strong>Inspector Note:</strong> ${escapeHtml(r.inspector_note)} <span class="sub-text">Updated ${escapeHtml(r.updated_at)}</span></div>`
              : ''
          }

          <div class="report-actions">
            <div class="action-group">
              <button type="button" class="${confirmClass}" data-action="confirm" data-id="${r.id}">
                ${confirmLabel}
              </button>
              <button type="button" class="btn btn-outline btn-sm" data-action="advice" data-id="${r.id}">
                Safety Advice
              </button>
            </div>
            <div class="action-group">
              ${
                isInspector
                  ? `<button type="button" class="btn btn-primary btn-sm" data-action="inspect" data-id="${r.id}">Update Status</button>`
                  : ''
              }
              ${
                canDelete
                  ? `<button type="button" class="btn btn-danger-outline btn-sm" data-action="delete" data-id="${r.id}">Delete</button>`
                  : ''
              }
            </div>
          </div>

          ${
            r.guideline
              ? `<div class="advice-drawer hidden" id="advice-${r.id}">
                  <strong>Risk Level: ${escapeHtml(r.guideline.riskLevel)}</strong><br />
                  <span><strong>Immediate Action:</strong> ${escapeHtml(r.guideline.immediateAction)}</span><br />
                  <span><strong>Avoid:</strong> ${escapeHtml(r.guideline.avoid)}</span>
                </div>`
              : ''
          }
        </article>
      `;
    })
    .join('');
}

async function handleReportAction(event) {
  const btn = event.target.closest('button[data-action]');
  if (!btn) return;
  const action = btn.dataset.action;
  const id = Number(btn.dataset.id);

  if (action === 'advice') {
    const drawer = document.getElementById(`advice-${id}`);
    if (drawer) drawer.classList.toggle('hidden');
    return;
  }

  if (action === 'confirm') {
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    try {
      await apiFetch(`/api/reports/${id}/confirm`, { method: 'POST' });
      await loadReports();
    } catch (err) {
      showAlert(err.message, true);
    }
    return;
  }

  if (action === 'inspect') {
    const report = state.reports.find((r) => r.id === id);
    if (!report) return;
    document.getElementById('inspectReportId').value = report.id;
    document.getElementById('inspectReportLabel').textContent = `${report.ticket_code} · ${report.ward} (${report.issue_type})`;
    document.getElementById('inspectStatus').value = report.status;
    document.getElementById('inspectNote').value = report.inspector_note || '';
    document.getElementById('inspectModal').classList.remove('hidden');
    return;
  }

  if (action === 'delete') {
    if (!confirm('Delete this water report?')) return;
    try {
      await apiFetch(`/api/reports/${id}`, { method: 'DELETE' });
      showAlert('Report deleted.');
      await loadReports();
    } catch (err) {
      showAlert(err.message, true);
    }
  }
}

async function loadGuidelines() {
  try {
    const data = await apiFetch('/api/guidelines');
    const grid = document.getElementById('guidelinesGrid');
    grid.innerHTML = Object.entries(data.guidelines)
      .map(
        ([issue, g]) => `
        <div class="guide-card">
          <h3>${escapeHtml(issue)}</h3>
          <p><strong>Risk Level:</strong> ${escapeHtml(g.riskLevel)}</p>
          <p><strong>Recommended Action:</strong> ${escapeHtml(g.immediateAction)}</p>
          <p><strong>Precaution:</strong> ${escapeHtml(g.avoid)}</p>
          <p><strong>Next Step:</strong> ${escapeHtml(g.resourceTip)}</p>
        </div>
      `
      )
      .join('');

    const tbody = document.getElementById('centersTableBody');
    tbody.innerHTML = data.testingCenters
      .map(
        (c) => `
        <tr>
          <td><strong>${escapeHtml(c.name)}</strong></td>
          <td>${escapeHtml(c.address)}</td>
          <td>${escapeHtml(c.hours)}</td>
          <td>${escapeHtml(c.phone)}</td>
        </tr>
      `
      )
      .join('');
  } catch (err) {
    showAlert(err.message, true);
  }
}

async function loadAccountView() {
  const notice = document.getElementById('accountAuthNotice');
  const content = document.getElementById('accountContent');

  if (!state.user) {
    notice.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }

  notice.classList.add('hidden');
  content.classList.remove('hidden');

  const isInspector = state.user.role === 'inspector';
  const roleBadge = document.getElementById('profileRoleBadge');
  roleBadge.textContent = isInspector ? 'Municipal Inspector' : 'Citizen';
  roleBadge.className = `badge role-${state.user.role}`;

  const wardOptions = isInspector
    ? (state.meta.departments && state.meta.departments.length ? state.meta.departments : state.meta.wards)
    : state.meta.wards;

  const profWard = document.getElementById('profWard');
  profWard.innerHTML = wardOptions
    .map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`)
    .join('');

  document.getElementById('profName').value = state.user.name;
  document.getElementById('profEmail').value = state.user.email;
  profWard.value = wardOptions.includes(state.user.ward) ? state.user.ward : wardOptions[0];
  document.getElementById('profPassword').value = '';

  document.getElementById('accountSummaryList').innerHTML = `
    <dt>Account ID</dt><dd>#${escapeHtml(state.user.id)}</dd>
    <dt>Role</dt><dd>${isInspector ? 'Municipal Inspector' : 'Citizen'}</dd>
    <dt>Ward / Dept</dt><dd>${escapeHtml(state.user.ward)}</dd>
    <dt>Email</dt><dd>${escapeHtml(state.user.email)}</dd>
    <dt>Joined</dt><dd>${escapeHtml(state.user.created_at)}</dd>
  `;

  document.getElementById('inspectorPrivilegeNote').textContent = isInspector
    ? 'As an Inspector, you can edit details and roles for any Citizen or Inspector in the directory below.'
    : 'Citizens can edit their own details above. Municipal Inspectors manage ward assignments and roles in the directory.';

  try {
    const data = await apiFetch('/api/users');
    state.usersDirectory = data.users;
    renderDirectoryTable();
  } catch (err) {
    showAlert(err.message, true);
  }
}

function renderDirectoryTable() {
  const roleFilter = document.getElementById('directoryRoleFilter').value;
  const tbody = document.getElementById('directoryTableBody');
  const isInspector = state.user && state.user.role === 'inspector';

  const filtered = state.usersDirectory.filter((u) =>
    roleFilter === 'All' ? true : u.role === roleFilter
  );

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6">No accounts match this role filter.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((u) => {
      const isSelf = state.user && u.id === state.user.id;
      const roleText = u.role === 'inspector' ? 'Inspector' : 'Citizen';
      let actionHtml = '<span class="sub-text">View only</span>';
      if (isInspector) {
        actionHtml = `<button type="button" class="btn btn-outline btn-sm" data-edit-user="${u.id}">Edit Details</button>`;
      } else if (isSelf) {
        actionHtml = `<button type="button" class="link-btn" data-focus-profile="true">Edit above</button>`;
      }

      return `
        <tr>
          <td><strong>${escapeHtml(u.name)}</strong>${isSelf ? ' <span class="sub-text">(You)</span>' : ''}</td>
          <td>${escapeHtml(u.email)}</td>
          <td><span class="badge role-${escapeHtml(u.role)}">${roleText}</span></td>
          <td>${escapeHtml(u.ward)}</td>
          <td>${escapeHtml(u.created_at)}</td>
          <td>${actionHtml}</td>
        </tr>
      `;
    })
    .join('');
}

function openEditUserModal(userId) {
  const user = state.usersDirectory.find((u) => u.id === userId);
  if (!user) return;
  document.getElementById('editUserError').classList.add('hidden');
  document.getElementById('editUserId').value = user.id;
  document.getElementById('editUserName').value = user.name;
  document.getElementById('editUserEmail').value = user.email;
  document.getElementById('editUserRole').value = user.role;
  document.getElementById('editUserWard').value = user.ward;
  document.getElementById('editUserPassword').value = '';
  document.getElementById('editUserModal').classList.remove('hidden');
}

async function init() {
  try {
    const [meta, me] = await Promise.all([apiFetch('/api/meta'), apiFetch('/api/auth/me')]);
    state.meta = meta;
    state.user = me.user;
    populateSelectOptions();
    renderAuthControls();
    if (state.user && state.user.ward && state.meta.wards.includes(state.user.ward)) {
      document.getElementById('repWard').value = state.user.ward;
    }
  } catch (err) {
    showAlert(err.message, true);
  }

  document.querySelectorAll('[data-view]').forEach((el) => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      switchView(el.dataset.view);
    });
  });

  document.querySelectorAll('[data-goto]').forEach((el) => {
    el.addEventListener('click', () => switchView(el.dataset.goto));
  });

  document.getElementById('submitLoginBtn').addEventListener('click', () => openAuthModal('login'));
  document.getElementById('accountLoginBtn').addEventListener('click', () => openAuthModal('login'));
  document.getElementById('closeAuthBtn').addEventListener('click', closeAuthModal);
  document.getElementById('closeInspectBtn').addEventListener('click', () => {
    document.getElementById('inspectModal').classList.add('hidden');
  });
  document.getElementById('closeEditUserBtn').addEventListener('click', () => {
    document.getElementById('editUserModal').classList.add('hidden');
  });

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => setAuthTab(btn.dataset.authTab));
  });

  document.getElementById('fillCitizenBtn').addEventListener('click', () => {
    document.getElementById('loginEmail').value = 'ananya@example.com';
    document.getElementById('loginPassword').value = 'citizen123';
  });

  document.getElementById('fillInspectorBtn').addEventListener('click', () => {
    document.getElementById('loginEmail').value = 'inspector@cleanwater.org';
    document.getElementById('loginPassword').value = 'inspector123';
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('authError');
    errorEl.classList.add('hidden');
    try {
      const data = await apiFetch('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: document.getElementById('loginEmail').value,
          password: document.getElementById('loginPassword').value
        })
      });
      state.user = data.user;
      renderAuthControls();
      closeAuthModal();
      showAlert(`Signed in as ${data.user.name}.`);
      if (state.user.ward && state.meta.wards.includes(state.user.ward)) {
        document.getElementById('repWard').value = state.user.ward;
      }
      if (state.currentView === 'reports') loadReports();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('hidden');
    }
  });

  document.getElementById('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('authError');
    errorEl.classList.add('hidden');
    try {
      const data = await apiFetch('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: document.getElementById('regName').value,
          email: document.getElementById('regEmail').value,
          ward: document.getElementById('regWard').value,
          password: document.getElementById('regPassword').value
        })
      });
      state.user = data.user;
      renderAuthControls();
      closeAuthModal();
      showAlert(`Account created. Welcome, ${data.user.name}!`);
      if (state.user.ward && state.meta.wards.includes(state.user.ward)) {
        document.getElementById('repWard').value = state.user.ward;
      }
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('hidden');
    }
  });

  document.getElementById('reportForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.user) {
      openAuthModal('login');
      return;
    }
    const resultBox = document.getElementById('submissionResult');
    resultBox.classList.add('hidden');

    try {
      const data = await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          ward: document.getElementById('repWard').value,
          source_type: document.getElementById('repSource').value,
          location_detail: document.getElementById('repLocation').value,
          issue_type: document.getElementById('repIssue').value,
          severity: document.getElementById('repSeverity').value,
          description: document.getElementById('repDescription').value
        })
      });

      const r = data.report;
      e.target.reset();
      if (state.user.ward && state.meta.wards.includes(state.user.ward)) {
        document.getElementById('repWard').value = state.user.ward;
      }

      resultBox.innerHTML = `
        <h2>Report Submitted — Ticket ${escapeHtml(r.ticket_code)}</h2>
        <p>Your water quality report for <strong>${escapeHtml(r.ward)}</strong> (${escapeHtml(r.location_detail)}) has been logged with status <strong>Pending</strong>.</p>
        ${
          r.guideline
            ? `<div class="advice-drawer">
                <strong>Recommended Precaution (${escapeHtml(r.issue_type)}):</strong><br />
                ${escapeHtml(r.guideline.immediateAction)}<br />
                <strong>Avoid:</strong> ${escapeHtml(r.guideline.avoid)}
              </div>`
            : ''
        }
        <p style="margin-top:12px;"><button type="button" class="btn btn-outline btn-sm" id="viewSubmittedBtn">View in Water Reports</button></p>
      `;
      resultBox.classList.remove('hidden');
      document.getElementById('viewSubmittedBtn').addEventListener('click', () => switchView('reports'));
      showAlert(`Report ${r.ticket_code} submitted successfully.`);
    } catch (err) {
      showAlert(err.message, true);
    }
  });

  document.getElementById('inspectForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('inspectReportId').value;
    try {
      await apiFetch(`/api/reports/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: document.getElementById('inspectStatus').value,
          inspector_note: document.getElementById('inspectNote').value
        })
      });
      document.getElementById('inspectModal').classList.add('hidden');
      showAlert('Inspection status updated.');
      await loadReports();
    } catch (err) {
      showAlert(err.message, true);
    }
  });

  ['filterSearch', 'filterWard', 'filterStatus', 'filterSeverity', 'filterMine'].forEach((id) => {
    const el = document.getElementById(id);
    const evt = id === 'filterSearch' ? 'input' : 'change';
    el.addEventListener(evt, loadReports);
  });

  document.getElementById('resetFiltersBtn').addEventListener('click', () => {
    document.getElementById('filterSearch').value = '';
    document.getElementById('filterWard').value = 'All';
    document.getElementById('filterStatus').value = 'All';
    document.getElementById('filterSeverity').value = 'All';
    document.getElementById('filterMine').checked = false;
    loadReports();
  });

  document.getElementById('reportsList').addEventListener('click', handleReportAction);

  document.getElementById('profileForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const data = await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: document.getElementById('profName').value,
          email: document.getElementById('profEmail').value,
          ward: document.getElementById('profWard').value,
          new_password: document.getElementById('profPassword').value
        })
      });
      state.user = data.user;
      renderAuthControls();
      showAlert('Your account details have been updated.');
      await loadAccountView();
    } catch (err) {
      showAlert(err.message, true);
    }
  });

  document.getElementById('directoryRoleFilter').addEventListener('change', renderDirectoryTable);

  document.getElementById('directoryTableBody').addEventListener('click', (e) => {
    const editBtn = e.target.closest('button[data-edit-user]');
    if (editBtn) {
      openEditUserModal(Number(editBtn.dataset.editUser));
      return;
    }
    const focusBtn = e.target.closest('button[data-focus-profile]');
    if (focusBtn) {
      document.getElementById('profName').focus();
    }
  });

  document.getElementById('editUserForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('editUserError');
    errEl.classList.add('hidden');
    const id = Number(document.getElementById('editUserId').value);
    try {
      const data = await apiFetch(`/api/users/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: document.getElementById('editUserName').value,
          email: document.getElementById('editUserEmail').value,
          role: document.getElementById('editUserRole').value,
          ward: document.getElementById('editUserWard').value,
          new_password: document.getElementById('editUserPassword').value
        })
      });
      if (state.user && data.user.id === state.user.id) {
        state.user = data.user;
        renderAuthControls();
      }
      document.getElementById('editUserModal').classList.add('hidden');
      showAlert(`Updated details for ${data.user.name}.`);
      await loadAccountView();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.classList.remove('hidden');
    }
  });

  loadDashboard();
}

init();
