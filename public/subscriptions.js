/* ============================================================
   Subscription Tracker — Client
   ============================================================ */

const CATEGORIES = [
  'Analytics', 'Communication', 'Design', 'Development', 'Entertainment',
  'Finance', 'HR', 'IT / Infrastructure', 'Legal', 'Marketing',
  'Productivity', 'Sales / CRM', 'Security', 'Storage', 'Other',
];

// ── State ───────────────────────────────────────────────
let allSubs = [];
let insights = {};
let editingId = null;
let deletingId = null;

// ── DOM refs ────────────────────────────────────────────
const subList        = document.getElementById('subList');
const listEmpty      = document.getElementById('listEmpty');
const statMonthly    = document.getElementById('statMonthly');
const statAnnual     = document.getElementById('statAnnual');
const statCount      = document.getElementById('statCount');
const statSavings    = document.getElementById('statSavings');
const insightsContent= document.getElementById('insightsContent');
const searchInput    = document.getElementById('searchInput');
const categoryFilter = document.getElementById('categoryFilter');
const statusFilter   = document.getElementById('statusFilter');
const sortSelect     = document.getElementById('sortSelect');

// Modal
const modalBackdrop  = document.getElementById('modalBackdrop');
const modalTitle     = document.getElementById('modalTitle');
const subForm        = document.getElementById('subForm');
const editId         = document.getElementById('editId');
const fName          = document.getElementById('fName');
const fVendor        = document.getElementById('fVendor');
const fCategory      = document.getElementById('fCategory');
const fBilling       = document.getElementById('fBilling');
const fCost          = document.getElementById('fCost');
const fAnnualCost    = document.getElementById('fAnnualCost');
const fRenewal       = document.getElementById('fRenewal');
const fActive        = document.getElementById('fActive');
const fNotes         = document.getElementById('fNotes');

// Delete modal
const deleteBackdrop  = document.getElementById('deleteBackdrop');
const deleteName      = document.getElementById('deleteName');
const deleteConfirmBtn= document.getElementById('deleteConfirmBtn');

// ── Utilities ───────────────────────────────────────────
const fmt = (n) => '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function toMonthly(cost, cycle) {
  switch (cycle) {
    case 'weekly':    return (cost * 52) / 12;
    case 'monthly':   return cost;
    case 'quarterly': return cost / 3;
    case 'annual':    return cost / 12;
    default:          return 0;
  }
}

function cycleLabel(cycle) {
  return { monthly: '/mo', annual: '/yr', quarterly: '/qtr', weekly: '/wk', 'one-time': '' }[cycle] ?? '';
}

function daysUntil(dateStr) {
  if (!dateStr) return null;
  const diff = new Date(dateStr) - new Date();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

function avatarLetter(name) {
  return (name || '?').charAt(0).toUpperCase();
}

function categoryColor(cat) {
  const palette = {
    'Analytics':         '#7c3aed',
    'Communication':     '#0891b2',
    'Design':            '#db2777',
    'Development':       '#059669',
    'Entertainment':     '#d97706',
    'Finance':           '#16a34a',
    'HR':                '#9333ea',
    'IT / Infrastructure':'#0284c7',
    'Legal':             '#64748b',
    'Marketing':         '#ea580c',
    'Productivity':      '#4f46e5',
    'Sales / CRM':       '#0d9488',
    'Security':          '#dc2626',
    'Storage':           '#2563eb',
    'Other':             '#94a3b8',
  };
  return palette[cat] ?? '#94a3b8';
}

// ── Fetch data ──────────────────────────────────────────
async function loadData() {
  const res = await fetch('/api/subscriptions');
  if (!res.ok) throw new Error('Failed to load subscriptions');
  const data = await res.json();
  allSubs = data.subscriptions;
  insights = data.insights;
  renderAll();
}

// ── Render ──────────────────────────────────────────────
function renderAll() {
  renderStats();
  renderList();
  renderInsights();
  populateCategoryFilter();
}

function renderStats() {
  statMonthly.textContent = fmt(insights.totalMonthly ?? 0);
  statAnnual.textContent  = fmt(insights.totalAnnual ?? 0);
  statCount.textContent   = allSubs.filter(s => s.active).length;
  statSavings.textContent = fmt(insights.potentialSavings ?? 0);
}

function renderList() {
  const search   = searchInput.value.toLowerCase().trim();
  const catVal   = categoryFilter.value;
  const status   = statusFilter.value;
  const sortVal  = sortSelect.value;

  let list = allSubs.filter(s => {
    if (status === 'active' && !s.active) return false;
    if (status === 'inactive' && s.active) return false;
    if (catVal && s.category !== catVal) return false;
    if (search && !s.name.toLowerCase().includes(search) && !(s.vendor ?? '').toLowerCase().includes(search)) return false;
    return true;
  });

  list.sort((a, b) => {
    if (sortVal === 'cost-desc') return toMonthly(b.cost, b.billing_cycle) - toMonthly(a.cost, a.billing_cycle);
    if (sortVal === 'cost-asc')  return toMonthly(a.cost, a.billing_cycle) - toMonthly(b.cost, b.billing_cycle);
    if (sortVal === 'renewal') {
      if (!a.renewal_date) return 1;
      if (!b.renewal_date) return -1;
      return new Date(a.renewal_date) - new Date(b.renewal_date);
    }
    return a.name.localeCompare(b.name);
  });

  if (list.length === 0) {
    subList.innerHTML = '';
    listEmpty.classList.remove('hidden');
    return;
  }
  listEmpty.classList.add('hidden');

  // Build sets for flagging
  const duplicateIds = new Set(
    (insights.duplicates ?? []).flatMap(d => d.subscriptions.map(s => s.id))
  );
  const overpayIds = new Set((insights.overpayAlerts ?? []).map(s => s.id));
  const renewalSoonIds = new Set((insights.upcomingRenewals ?? []).map(s => s.id));

  subList.innerHTML = list.map(s => {
    const monthly = toMonthly(s.cost, s.billing_cycle);
    const days = daysUntil(s.renewal_date);
    const isDup = duplicateIds.has(s.id);
    const isOverpay = overpayIds.has(s.id);
    const isRenewingSoon = renewalSoonIds.has(s.id);
    const isFlagged = isDup || isOverpay;
    const color = categoryColor(s.category);

    let renewalHtml = '';
    if (s.renewal_date) {
      const label = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : days < 0 ? 'Overdue' : `in ${days}d`;
      renewalHtml = `
        <span class="sub-meta-item ${isRenewingSoon || days < 0 ? 'sub-renewal--soon' : ''}">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          ${new Date(s.renewal_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} (${label})
        </span>`;
    }

    let vendorHtml = s.vendor ? `<span class="sub-meta-item">${escHtml(s.vendor)}</span>` : '';

    return `
      <div class="sub-card ${s.active ? '' : 'sub-card--inactive'} ${isFlagged ? 'sub-card--flag' : ''}" data-id="${s.id}">
        <div class="sub-avatar" style="background:${color}18; color:${color}">${avatarLetter(s.name)}</div>
        <div class="sub-info">
          <div class="sub-name-row">
            <span class="sub-name">${escHtml(s.name)}</span>
            <span class="sub-badge badge--category">${escHtml(s.category)}</span>
            ${!s.active ? '<span class="sub-badge badge--inactive">Inactive</span>' : ''}
            ${isDup ? '<span class="sub-badge badge--duplicate">Duplicate?</span>' : ''}
            ${isOverpay ? '<span class="sub-badge badge--overpay">Overpaying?</span>' : ''}
          </div>
          <div class="sub-meta">
            ${vendorHtml}
            <span class="sub-meta-item">${capitalize(s.billing_cycle)} billing</span>
            ${renewalHtml}
            ${s.notes ? `<span class="sub-meta-item" title="${escHtml(s.notes)}">${escHtml(truncate(s.notes, 40))}</span>` : ''}
          </div>
        </div>
        <div class="sub-cost-col">
          <div class="sub-cost-main">${fmt(s.cost)}${cycleLabel(s.billing_cycle)}</div>
          ${s.billing_cycle !== 'monthly' && s.billing_cycle !== 'one-time'
            ? `<div class="sub-cost-monthly">${fmt(monthly)}/mo equiv.</div>`
            : ''}
        </div>
        <div class="sub-actions">
          <button class="icon-btn" title="Edit" onclick="openEdit(${s.id})">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
          </button>
          <button class="icon-btn icon-btn--danger" title="Delete" onclick="openDelete(${s.id})">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
          </button>
        </div>
      </div>`;
  }).join('');
}

function renderInsights() {
  const { duplicates = [], overpayAlerts = [], upcomingRenewals = [], totalMonthly = 0 } = insights;
  const active = allSubs.filter(s => s.active);

  if (active.length === 0) {
    insightsContent.innerHTML = '<div class="insight-placeholder">Add subscriptions to see cost insights and savings opportunities.</div>';
    return;
  }

  const sections = [];

  // Duplicates section
  if (duplicates.length > 0) {
    const items = duplicates.map(d => `
      <div class="insight-item insight-item--amber">
        <div class="insight-item-title">${escHtml(d.category)}</div>
        <div class="insight-item-detail">${d.subscriptions.map(s => escHtml(s.name)).join(', ')} — do you need both?</div>
      </div>`).join('');
    sections.push(`
      <div class="insight-section">
        <div class="insight-section-title"><span class="dot-indicator dot--amber"></span>Potential Duplicates (${duplicates.length})</div>
        ${items}
      </div>`);
  } else {
    sections.push(`
      <div class="insight-section">
        <div class="insight-section-title"><span class="dot-indicator dot--green"></span>Duplicates</div>
        <div class="insight-no-issues">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
          No duplicate categories found
        </div>
      </div>`);
  }

  // Overpay section
  if (overpayAlerts.length > 0) {
    const items = overpayAlerts.map(s => `
      <div class="insight-item insight-item--green">
        <div class="insight-item-title">${escHtml(s.name)}</div>
        <div class="insight-item-detail">Switch to annual → save <strong>${fmt(s.savings)}/yr</strong></div>
      </div>`).join('');
    sections.push(`
      <div class="insight-section">
        <div class="insight-section-title"><span class="dot-indicator dot--green"></span>Switch & Save (${overpayAlerts.length})</div>
        ${items}
      </div>`);
  }

  // Upcoming renewals
  if (upcomingRenewals.length > 0) {
    const items = upcomingRenewals.map(s => {
      const days = daysUntil(s.renewal_date);
      const label = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `in ${days} days`;
      return `
        <div class="insight-item insight-item--amber">
          <div class="insight-item-title">${escHtml(s.name)}</div>
          <div class="insight-item-detail">Renews ${label} — ${fmt(s.cost)}${cycleLabel(s.billing_cycle)}</div>
        </div>`;
    }).join('');
    sections.push(`
      <div class="insight-section">
        <div class="insight-section-title"><span class="dot-indicator dot--amber"></span>Renewing Soon (${upcomingRenewals.length})</div>
        ${items}
      </div>`);
  }

  // Category breakdown
  if (active.length > 0 && totalMonthly > 0) {
    const byCategory = {};
    for (const s of active) {
      const m = toMonthly(s.cost, s.billing_cycle);
      byCategory[s.category] = (byCategory[s.category] ?? 0) + m;
    }
    const sorted = Object.entries(byCategory).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const max = sorted[0]?.[1] ?? 1;

    const bars = sorted.map(([cat, amt]) => `
      <div class="cat-bar-item">
        <div class="cat-bar-label">
          <span>${escHtml(cat)}</span>
          <span>${fmt(amt)}/mo</span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width: ${Math.round((amt / max) * 100)}%"></div>
        </div>
      </div>`).join('');

    sections.push(`
      <div class="insight-section">
        <div class="insight-section-title"><span class="dot-indicator dot--blue"></span>Spend by Category</div>
        <div class="cat-bar-list">${bars}</div>
      </div>`);
  }

  insightsContent.innerHTML = sections.join('');
}

function populateCategoryFilter() {
  const used = [...new Set(allSubs.map(s => s.category))].sort();
  const current = categoryFilter.value;
  categoryFilter.innerHTML = '<option value="">All categories</option>';
  used.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    if (cat === current) opt.selected = true;
    categoryFilter.appendChild(opt);
  });
}

// ── Modal: Add / Edit ────────────────────────────────────
function openAdd() {
  editingId = null;
  modalTitle.textContent = 'Add Subscription';
  document.getElementById('saveBtn').textContent = 'Add Subscription';
  subForm.reset();
  fActive.checked = true;
  clearErrors();
  modalBackdrop.classList.remove('hidden');
  fName.focus();
}

window.openEdit = function(id) {
  const sub = allSubs.find(s => s.id === id);
  if (!sub) return;
  editingId = id;
  modalTitle.textContent = 'Edit Subscription';
  document.getElementById('saveBtn').textContent = 'Save Changes';
  editId.value = id;
  fName.value = sub.name;
  fVendor.value = sub.vendor ?? '';
  fCategory.value = sub.category;
  fBilling.value = sub.billing_cycle;
  fCost.value = sub.cost;
  fAnnualCost.value = sub.annual_option_cost ?? '';
  fRenewal.value = sub.renewal_date ?? '';
  fActive.checked = !!sub.active;
  fNotes.value = sub.notes ?? '';
  clearErrors();
  modalBackdrop.classList.remove('hidden');
  fName.focus();
};

function closeModal() {
  modalBackdrop.classList.add('hidden');
  editingId = null;
}

// ── Modal: Delete ────────────────────────────────────────
window.openDelete = function(id) {
  const sub = allSubs.find(s => s.id === id);
  if (!sub) return;
  deletingId = id;
  deleteName.textContent = sub.name;
  deleteBackdrop.classList.remove('hidden');
};

function closeDelete() {
  deleteBackdrop.classList.add('hidden');
  deletingId = null;
}

// ── Form submit ──────────────────────────────────────────
subForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearErrors();

  let valid = true;
  if (!fName.value.trim()) { fName.classList.add('error'); valid = false; }
  if (!fCategory.value)    { fCategory.classList.add('error'); valid = false; }
  if (!fCost.value || isNaN(fCost.value)) { fCost.classList.add('error'); valid = false; }
  if (!valid) return;

  const payload = {
    name: fName.value.trim(),
    vendor: fVendor.value.trim() || null,
    category: fCategory.value,
    billing_cycle: fBilling.value,
    cost: parseFloat(fCost.value),
    annual_option_cost: fAnnualCost.value ? parseFloat(fAnnualCost.value) : null,
    renewal_date: fRenewal.value || null,
    notes: fNotes.value.trim() || null,
    active: fActive.checked,
  };

  const url = editingId ? `/api/subscriptions/${editingId}` : '/api/subscriptions';
  const method = editingId ? 'PUT' : 'POST';

  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Request failed' }));
    alert(err.error ?? 'Something went wrong');
    return;
  }

  closeModal();
  await loadData();
});

deleteConfirmBtn.addEventListener('click', async () => {
  if (!deletingId) return;
  const res = await fetch(`/api/subscriptions/${deletingId}`, { method: 'DELETE' });
  if (!res.ok) { alert('Failed to delete'); return; }
  closeDelete();
  await loadData();
});

// ── Event wiring ─────────────────────────────────────────
document.getElementById('addBtn').addEventListener('click', openAdd);
document.getElementById('addBtnEmpty').addEventListener('click', openAdd);
document.getElementById('modalClose').addEventListener('click', closeModal);
document.getElementById('cancelBtn').addEventListener('click', closeModal);
document.getElementById('deleteClose').addEventListener('click', closeDelete);
document.getElementById('deleteCancelBtn').addEventListener('click', closeDelete);

modalBackdrop.addEventListener('click', (e) => { if (e.target === modalBackdrop) closeModal(); });
deleteBackdrop.addEventListener('click', (e) => { if (e.target === deleteBackdrop) closeDelete(); });

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeModal(); closeDelete(); }
});

searchInput.addEventListener('input', renderList);
categoryFilter.addEventListener('change', renderList);
statusFilter.addEventListener('change', renderList);
sortSelect.addEventListener('change', renderList);

// ── Helpers ──────────────────────────────────────────────
function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(str, n) {
  return str.length > n ? str.slice(0, n) + '…' : str;
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : '';
}

function clearErrors() {
  [fName, fCategory, fCost].forEach(el => el.classList.remove('error'));
}

// ── Boot ─────────────────────────────────────────────────
loadData().catch(err => {
  console.error(err);
  subList.innerHTML = '<div style="padding:20px;color:#dc2626">Failed to load subscriptions. Is the server running?</div>';
});
