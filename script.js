/**
 * مخزون المنزل — منطق التطبيق (HTML/CSS/JS فقط، تخزين LocalStorage)
 *
 * =============================================================================
 * فضاء التطوير المستقبلي (Future extensions) — يُرجى الإبقاء على هذا القسم:
 * - قائمة مشتريات: تجميع المواد منخفضة المخزون + تصدير/طباعة
 * - وصفات طبخ: مكونات لكل وصفة ومقارنة بالمخزون المتاح
 * - تنبيهات أذكى: Service Worker، إشعارات، أو تذكير قبل تاريخ انتهاء
 * =============================================================================
 */

// --- ثوابت ---
const STORAGE_KEY = 'homeInventory_v1';
const INIT_FLAG_KEY = 'homeInventory_initialized_v1';
const LOW_ACK_KEY = 'homeInventory_low_ack_ids_v1';
const WHATS_NEW_ACK_KEY = 'homeInventory_whats_new_ack_v1';

// زِد هذا الرقم عند تحديث كبير (UI >30% أو ميزة جديدة)
const APP_RELEASE = {
  version: '1.2.0',
  title: 'تحديث واجهة وتنقّل',
  summary: 'أضفنا صفحات للتنقل داخل التطبيق مع تحسينات كبيرة على الواجهة وتجربة الاستخدام.',
  bullets: [
    'تقسيم الأقسام إلى صفحات: لوحة التحكم / المخزون / قارب على النفاد.',
    'تنبيه بصري لبطاقة قريب النفاد حتى يتم الاطلاع عليها.',
    'تحسين تجربة إضافة المواد لتجنب التكرار ضمن نفس التصنيف.',
  ],
};

const UNITS = [
  'كيلوجرام',
  'جرام',
  'لتر',
  'مل',
  'حبة',
  'علبة',
  'كيس',
];

const CATEGORIES = ['طبخ', 'بهارات', 'مشروبات', 'منظفات', 'أخرى'];

/** @typedef {{ id: string, name: string, quantity: number, unit: string, alertThreshold: number, category: string }} InventoryItem */

// --- حالة التطبيق ---
/** @type {InventoryItem[]} */
let items = [];

/** @type {'use' | 'add' | null} */
let qtyModalMode = null;
/** @type {string | null} */
let qtyModalItemId = null;

// --- عناصر DOM (تُعيَّن بعد التحميل) ---
let els = {};

// --- تهيئة ---
function init() {
  cacheElements();
  populateSelectOptions();
  loadFromStorage();
  ensureSeedOnFirstRun();
  bindEvents();
  renderAll();
  updateRoute();
  // تنبيه لطيف عند الفتح إذا كان هناك مواد منخفضة
  setTimeout(startLowStockBellAlert, 120);
  // تحديث حالة اهتزاز بطاقة "قريب من النفاد" عند الفتح
  setTimeout(updateLowStatAttention, 150);
  // ما الجديد؟ (مرة واحدة لكل إصدار)
  setTimeout(maybeShowWhatsNew, 180);
}

function cacheElements() {
  els = {
    statTotal: document.getElementById('statTotal'),
    statLow: document.getElementById('statLow'),
    statCategories: document.getElementById('statCategories'),
    lowStockList: document.getElementById('lowStockList'),
    lowStockEmpty: document.getElementById('lowStockEmpty'),
    lowStockCount: document.getElementById('lowStockCount'),
    lowStockList2: document.getElementById('lowStockList2'),
    lowStockEmpty2: document.getElementById('lowStockEmpty2'),
    lowStockCount2: document.getElementById('lowStockCount2'),
    searchInput: document.getElementById('searchInput'),
    searchInputMirror: document.getElementById('searchInputMirror'),
    filterCategory: document.getElementById('filterCategory'),
    filterStatus: document.getElementById('filterStatus'),
    itemsGrid: document.getElementById('itemsGrid'),
    gridEmpty: document.getElementById('gridEmpty'),
    openAddBtn: document.getElementById('openAddBtn'),
    openAddBtnInline: document.getElementById('openAddBtnInline'),
    openAddBtnMini: document.getElementById('openAddBtnMini'),
    sidebarOpenBtn: document.getElementById('sidebarOpenBtn'),
    sidebarCloseBtn: document.getElementById('sidebarCloseBtn'),
    bellBtn: document.getElementById('bellBtn'),
    lowStatCard: document.getElementById('lowStatCard'),
    goInventoryBtn: document.getElementById('goInventoryBtn'),
    pageTitle: document.getElementById('pageTitle'),
    pageSubtitle: document.getElementById('pageSubtitle'),
    viewDashboard: document.getElementById('viewDashboard'),
    viewInventory: document.getElementById('viewInventory'),
    viewLow: document.getElementById('viewLow'),
    itemFormModal: document.getElementById('itemFormModal'),
    itemForm: document.getElementById('itemForm'),
    itemFormTitle: document.getElementById('itemFormTitle'),
    editItemId: document.getElementById('editItemId'),
    namePicker: document.getElementById('namePicker'),
    nameField: document.getElementById('nameField'),
    existingItemSelect: document.getElementById('existingItemSelect'),
    useSelectedItemBtn: document.getElementById('useSelectedItemBtn'),
    clearExistingBtn: document.getElementById('clearExistingBtn'),
    fName: document.getElementById('fName'),
    fQuantity: document.getElementById('fQuantity'),
    fUnit: document.getElementById('fUnit'),
    fThreshold: document.getElementById('fThreshold'),
    fCategory: document.getElementById('fCategory'),
    closeFormModal: document.getElementById('closeFormModal'),
    qtyModal: document.getElementById('qtyModal'),
    qtyModalTitle: document.getElementById('qtyModalTitle'),
    qtyBanner: document.getElementById('qtyBanner'),
    qtyContext: document.getElementById('qtyContext'),
    qtyLabel: document.getElementById('qtyLabel'),
    qtyInput: document.getElementById('qtyInput'),
    qtyError: document.getElementById('qtyError'),
    closeQtyModal: document.getElementById('closeQtyModal'),
    confirmQtyBtn: document.getElementById('confirmQtyBtn'),
    whatsNewModal: document.getElementById('whatsNewModal'),
    closeWhatsNewModal: document.getElementById('closeWhatsNewModal'),
    ackWhatsNewBtn: document.getElementById('ackWhatsNewBtn'),
    whatsNewVersion: document.getElementById('whatsNewVersion'),
    whatsNewSummary: document.getElementById('whatsNewSummary'),
    whatsNewList: document.getElementById('whatsNewList'),
  };
}

/** ملء قوائم الوحدات والتصنيفات في النماذج والفلتر */
function populateSelectOptions() {
  els.fUnit.innerHTML = UNITS.map((u) => `<option value="${escapeHtml(u)}">${escapeHtml(u)}</option>`).join('');
  els.fCategory.innerHTML = CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

  const filterCats = ['<option value="all">كل التصنيفات</option>']
    .concat(CATEGORIES.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`))
    .join('');
  els.filterCategory.innerHTML = filterCats;
}

function normalizeText(s) {
  return String(s || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function getItemsInCategory(category) {
  return items.filter((i) => i.category === category);
}

function populateExistingItemsSelectForCategory(category) {
  const list = getItemsInCategory(category);
  const byName = new Map();
  list.forEach((it) => {
    const key = normalizeText(it.name);
    if (!key) return;
    if (!byName.has(key)) byName.set(key, it);
  });

  const options = [
    { value: '', label: list.length ? '— اختر منتجاً —' : 'لا توجد منتجات ضمن هذا التصنيف' },
    ...Array.from(byName.values()).map((it) => ({
      value: it.id,
      label: `${it.name} (${formatQty(it.quantity)} ${it.unit})`,
    })),
  ];

  els.existingItemSelect.innerHTML = options
    .map((o) => `<option value="${escapeHtml(o.value)}">${escapeHtml(o.label)}</option>`)
    .join('');

  els.existingItemSelect.disabled = options.length <= 1;
  els.useSelectedItemBtn.disabled = true;
}

function clearExistingSelection() {
  els.existingItemSelect.value = '';
  els.useSelectedItemBtn.disabled = true;
  unlockNewItemFields();
  els.fName.focus();
}

function lockNewItemFieldsWithItem(item) {
  // نعرض الاسم كإشارة، لكن نمنع الالتباس: الإضافة ستكون عبر زر "إضافة لهذا المنتج"
  els.fName.value = item.name;
  els.fUnit.value = item.unit;
  els.fThreshold.value = String(item.alertThreshold);

  els.fName.readOnly = true;
  els.fUnit.disabled = true;
  els.fThreshold.readOnly = true;
}

function unlockNewItemFields() {
  els.fName.readOnly = false;
  els.fUnit.disabled = false;
  els.fThreshold.readOnly = false;
}

function bindEvents() {
  els.openAddBtn.addEventListener('click', () => openItemFormModal(null));
  els.openAddBtnInline?.addEventListener('click', () => openItemFormModal(null));
  els.openAddBtnMini?.addEventListener('click', () => openItemFormModal(null));
  els.closeFormModal.addEventListener('click', () => closeModal(els.itemFormModal));
  els.itemForm.addEventListener('submit', onItemFormSubmit);

  els.fCategory.addEventListener('change', () => {
    populateExistingItemsSelectForCategory(els.fCategory.value);
    clearExistingSelection();
  });

  els.existingItemSelect.addEventListener('change', () => {
    const id = els.existingItemSelect.value;
    if (!id) {
      els.useSelectedItemBtn.disabled = true;
      unlockNewItemFields();
      return;
    }
    const item = items.find((i) => i.id === id);
    if (!item) return;
    els.useSelectedItemBtn.disabled = false;
    lockNewItemFieldsWithItem(item);
  });

  els.useSelectedItemBtn.addEventListener('click', () => {
    const id = els.existingItemSelect.value;
    const item = items.find((i) => i.id === id);
    if (!item) return;
    closeModal(els.itemFormModal);
    openQtyModal('add', item);
  });

  els.clearExistingBtn.addEventListener('click', clearExistingSelection);

  els.closeQtyModal.addEventListener('click', () => closeModal(els.qtyModal));
  els.confirmQtyBtn.addEventListener('click', onConfirmQty);

  const onSearch = debounce(() => {
    if (els.searchInput.value.trim()) {
      navigateTo('inventory');
    }
    if (els.searchInputMirror && els.searchInputMirror.value !== els.searchInput.value) {
      els.searchInputMirror.value = els.searchInput.value;
    }
    renderMainGrid();
  }, 150);

  els.searchInput.addEventListener('input', onSearch);
  els.searchInputMirror?.addEventListener('input', debounce(() => {
    els.searchInput.value = els.searchInputMirror.value;
    if (els.searchInput.value.trim()) {
      navigateTo('inventory');
    }
    renderMainGrid();
  }, 150));

  els.filterCategory.addEventListener('change', () => {
    navigateTo('inventory');
    renderMainGrid();
  });
  els.filterStatus.addEventListener('change', () => {
    navigateTo('inventory');
    renderMainGrid();
  });

  // Sidebar toggle (mobile)
  els.sidebarOpenBtn?.addEventListener('click', () => document.body.classList.add('sidebar-open'));
  els.sidebarCloseBtn?.addEventListener('click', () => document.body.classList.remove('sidebar-open'));

  els.goInventoryBtn?.addEventListener('click', () => {
    navigateTo('inventory');
  });

  // تفعيل الجرس يدوياً (في حال منع المتصفح تشغيل الصوت تلقائياً)
  els.bellBtn?.addEventListener('click', () => {
    startLowStockBellAlert();
  });

  // بطاقة "قريب من النفاد" في الإحصائيات: تهتز حتى يضغط المستخدم عليها
  els.lowStatCard?.addEventListener('click', () => {
    acknowledgeCurrentLowStock();
    navigateTo('low');
  });

  els.closeWhatsNewModal?.addEventListener('click', () => closeModal(els.whatsNewModal));
  els.ackWhatsNewBtn?.addEventListener('click', () => {
    acknowledgeWhatsNew();
    closeModal(els.whatsNewModal);
  });

  document.querySelectorAll('[data-close-modal]').forEach((node) => {
    node.addEventListener('click', (e) => {
      const modal = e.target.closest('.modal');
      if (modal) closeModal(modal);
    });
  });

  els.itemsGrid.addEventListener('click', onGridClick);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeModal(els.itemFormModal);
      closeModal(els.qtyModal);
      document.body.classList.remove('sidebar-open');
    }
  });

  window.addEventListener('hashchange', updateRoute);
}

function getWhatsNewAck() {
  try {
    return localStorage.getItem(WHATS_NEW_ACK_KEY) || '';
  } catch {
    return '';
  }
}

function acknowledgeWhatsNew() {
  try {
    localStorage.setItem(WHATS_NEW_ACK_KEY, APP_RELEASE.version);
  } catch {
    // ignore
  }
}

function maybeShowWhatsNew() {
  if (!els.whatsNewModal) return;
  const ack = getWhatsNewAck();
  if (ack === APP_RELEASE.version) return;

  if (els.whatsNewVersion) {
    els.whatsNewVersion.textContent = `الإصدار ${APP_RELEASE.version} — ${APP_RELEASE.title}`;
  }
  if (els.whatsNewSummary) {
    els.whatsNewSummary.textContent = APP_RELEASE.summary;
  }
  if (els.whatsNewList) {
    els.whatsNewList.innerHTML = (APP_RELEASE.bullets || [])
      .map((b) => `<li>${escapeHtml(b)}</li>`)
      .join('');
  }

  openModal(els.whatsNewModal);
}

// --- تخزين محلي ---
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      items = [];
      return;
    }
    const parsed = JSON.parse(raw);
    items = Array.isArray(parsed) ? parsed.filter(isValidItemShape) : [];
  } catch {
    items = [];
  }
}

function saveToStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* ignore quota errors للعرض المحلي */
  }
}

function isValidItemShape(x) {
  return (
    x &&
    typeof x.id === 'string' &&
    typeof x.name === 'string' &&
    typeof x.quantity === 'number' &&
    !Number.isNaN(x.quantity) &&
    typeof x.unit === 'string' &&
    typeof x.alertThreshold === 'number' &&
    !Number.isNaN(x.alertThreshold) &&
    typeof x.category === 'string'
  );
}

/** أول تشغيل: بيانات تجريبية ثم وسم التهيئة */
function ensureSeedOnFirstRun() {
  if (localStorage.getItem(INIT_FLAG_KEY) === '1') return;
  if (items.length > 0) {
    localStorage.setItem(INIT_FLAG_KEY, '1');
    return;
  }
  items = getDefaultSeedItems();
  saveToStorage();
  localStorage.setItem(INIT_FLAG_KEY, '1');
}

function getDefaultSeedItems() {
  return [
    makeItem({ name: 'أرز', quantity: 4, unit: 'كيلوجرام', alertThreshold: 1, category: 'طبخ' }),
    makeItem({ name: 'زيت', quantity: 1.2, unit: 'لتر', alertThreshold: 0.4, category: 'طبخ' }),
    makeItem({ name: 'ملح', quantity: 400, unit: 'جرام', alertThreshold: 150, category: 'بهارات' }),
    makeItem({ name: 'سكر', quantity: 0.35, unit: 'كيلوجرام', alertThreshold: 0.5, category: 'طبخ' }),
    makeItem({ name: 'شاي', quantity: 80, unit: 'حبة', alertThreshold: 25, category: 'مشروبات' }),
    makeItem({ name: 'مسحوق غسيل', quantity: 1.5, unit: 'كيلوجرام', alertThreshold: 0.4, category: 'منظفات' }),
  ];
}

/** توليد معرف بسيط بدون مكتبات */
function generateId() {
  return `i_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function makeItem(partial) {
  return {
    id: partial.id || generateId(),
    name: String(partial.name).trim(),
    quantity: roundQuantity(Number(partial.quantity)),
    unit: partial.unit,
    alertThreshold: roundQuantity(Number(partial.alertThreshold)),
    category: partial.category,
  };
}

/** تقريب منطقي للأرقام العشرية في الواجهة */
function roundQuantity(n) {
  if (Number.isNaN(n) || n < 0) return 0;
  return Math.round(n * 10000) / 10000;
}

// --- منطق المخزون ---
/** @param {InventoryItem} item */
function isLowStock(item) {
  return item.quantity <= item.alertThreshold;
}

/** @param {InventoryItem} item */
function getStockStatus(item) {
  return isLowStock(item) ? 'low' : 'good';
}

function getStockStatusLabel(status) {
  return status === 'low' ? 'قارب على النفاد' : 'جيد';
}

// --- عرض ---
function renderAll() {
  renderStats();
  renderLowStockSection();
  renderMainGrid();
}

function renderStats() {
  const total = items.length;
  const low = items.filter(isLowStock).length;
  const catSet = new Set(items.map((i) => i.category).filter(Boolean));
  els.statTotal.textContent = String(total);
  els.statLow.textContent = String(low);
  els.statCategories.textContent = String(catSet.size);

  updateBellState(low);
  updateLowStatAttention();
}

let bellAlertTimer = null;
let bellAutoplayArmed = false;
let bellAudioCtx = null;
let lowStatAttentionTimer = null;

function updateBellState(lowCount) {
  if (!els.bellBtn) return;
  els.bellBtn.classList.toggle('icon-btn--bell-alert', lowCount > 0);
}

function loadLowAckIds() {
  try {
    const raw = localStorage.getItem(LOW_ACK_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveLowAckIds(ids) {
  try {
    localStorage.setItem(LOW_ACK_KEY, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

function getCurrentLowIds() {
  return items.filter(isLowStock).map((i) => i.id).sort();
}

function updateLowStatAttention() {
  if (!els.lowStatCard) return;

  const lowIds = getCurrentLowIds();
  if (lowIds.length === 0) {
    els.lowStatCard.classList.remove('stat-card--attention');
    clearTimeout(lowStatAttentionTimer);
    lowStatAttentionTimer = null;
    // إذا لا يوجد منخفض، نظّف الإقرار
    saveLowAckIds([]);
    return;
  }

  const ack = new Set(loadLowAckIds());
  const hasNewLow = lowIds.some((id) => !ack.has(id));
  els.lowStatCard.classList.toggle('stat-card--attention', hasNewLow);
}

function acknowledgeCurrentLowStock() {
  const lowIds = getCurrentLowIds();
  saveLowAckIds(lowIds);
  updateLowStatAttention();
}

function startLowStockBellAlert() {
  const lowCount = items.filter(isLowStock).length;
  if (!els.bellBtn || lowCount <= 0) return;

  // حركة لطيفة لمدة 3 ثوان
  els.bellBtn.classList.add('icon-btn--ringing');
  clearTimeout(bellAlertTimer);
  bellAlertTimer = setTimeout(() => {
    els.bellBtn?.classList.remove('icon-btn--ringing');
  }, 3000);

  // اهتزاز خفيف (إن كان مدعوماً) لمدة ~3 ثوان
  if (navigator.vibrate) {
    navigator.vibrate([120, 180, 120, 180, 120, 180, 120, 180, 120]);
  }

  // نغمة غير مزعجة (قد تمنع تلقائياً بدون تفاعل المستخدم)
  const ok = playSoftChimeFor3s();
  if (!ok) armBellAutoplayOnFirstGesture();
}

function playSoftChimeFor3s() {
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return false;
    if (!bellAudioCtx) bellAudioCtx = new AudioContextCtor();

    // إذا كان المتصفح يمنع التشغيل التلقائي، ستكون الحالة "suspended"
    if (bellAudioCtx.state === 'suspended') return false;

    const ctx = bellAudioCtx;
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    // نغمة لطيفة: موجة sine + خافتة جداً
    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now); // E5
    osc2.frequency.setValueAtTime(880.0, now);  // A5

    // Envelope: دخول سريع + خفوت تدريجي
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.03, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 3.0);

    osc1.connect(gain);
    osc2.connect(gain);
    gain.connect(ctx.destination);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 3.05);
    osc2.stop(now + 3.05);
    return true;
  } catch {
    return false;
  }
}

function armBellAutoplayOnFirstGesture() {
  if (bellAutoplayArmed) return;
  bellAutoplayArmed = true;

  const handler = async () => {
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) {
        if (!bellAudioCtx) bellAudioCtx = new AudioContextCtor();
        if (bellAudioCtx.state === 'suspended') await bellAudioCtx.resume();
      }
    } catch {
      // ignore
    }

    playSoftChimeFor3s();
    document.removeEventListener('pointerdown', handler, true);
    document.removeEventListener('keydown', handler, true);
  };

  document.addEventListener('pointerdown', handler, true);
  document.addEventListener('keydown', handler, true);
}

function renderLowStockSection() {
  const lowItems = items.filter(isLowStock);
  els.lowStockCount.textContent = String(lowItems.length);
  if (els.lowStockCount2) els.lowStockCount2.textContent = String(lowItems.length);

  renderLowListInto(els.lowStockList, els.lowStockEmpty, lowItems);
  if (els.lowStockList2 && els.lowStockEmpty2) {
    renderLowListInto(els.lowStockList2, els.lowStockEmpty2, lowItems);
  }
}

function renderLowListInto(listEl, emptyEl, lowItems) {
  if (!listEl || !emptyEl) return;

  if (lowItems.length === 0) {
    emptyEl.hidden = false;
    listEl.querySelectorAll('.low-chip').forEach((n) => n.remove());
    return;
  }

  emptyEl.hidden = true;
  listEl.querySelectorAll('.low-chip').forEach((n) => n.remove());

  const frag = document.createDocumentFragment();
  lowItems.forEach((item) => {
    const el = document.createElement('span');
    el.className = 'low-chip';
    el.innerHTML = `<strong>${escapeHtml(item.name)}</strong> — ${formatQty(item.quantity)} ${escapeHtml(item.unit)}`;
    frag.appendChild(el);
  });
  listEl.appendChild(frag);
}

function setActiveView(viewKey) {
  const map = {
    dashboard: els.viewDashboard,
    inventory: els.viewInventory,
    low: els.viewLow,
  };

  Object.entries(map).forEach(([k, el]) => {
    if (!el) return;
    el.classList.toggle('view--active', k === viewKey);
  });

  document.querySelectorAll('[data-nav]').forEach((a) => {
    const isActive = a.getAttribute('data-nav') === viewKey;
    a.classList.toggle('nav__item--active', isActive);
    if (isActive) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  const titles = {
    dashboard: { t: 'لوحة التحكم', s: 'نظرة سريعة على مخزون المنزل' },
    inventory: { t: 'المخزون', s: 'عرض وإدارة جميع المواد' },
    low: { t: 'قارب على النفاد', s: 'مواد تحتاج تعبئة أو شراء قريباً' },
  };
  if (els.pageTitle) els.pageTitle.textContent = titles[viewKey]?.t || 'مخزون المنزل';
  if (els.pageSubtitle) els.pageSubtitle.textContent = titles[viewKey]?.s || '';
}

function updateRoute() {
  const hash = (location.hash || '').trim();
  const key = hash.startsWith('#/') ? hash.slice(2) : '';
  const view = key || 'dashboard';
  if (!['dashboard', 'inventory', 'low'].includes(view)) {
    setActiveView('dashboard');
    return;
  }
  setActiveView(view);
  document.body.classList.remove('sidebar-open');
}

function navigateTo(view) {
  location.hash = `#/${view}`;
}

function getFilteredItems() {
  const q = els.searchInput.value.trim().toLowerCase();
  const cat = els.filterCategory.value;
  const st = els.filterStatus.value;

  return items.filter((item) => {
    if (q && !item.name.toLowerCase().includes(q)) return false;
    if (cat !== 'all' && item.category !== cat) return false;
    if (st === 'good' && isLowStock(item)) return false;
    if (st === 'low' && !isLowStock(item)) return false;
    return true;
  });
}

function renderMainGrid() {
  const list = getFilteredItems();
  els.itemsGrid.innerHTML = '';

  if (list.length === 0) {
    els.gridEmpty.hidden = false;
    return;
  }

  els.gridEmpty.hidden = true;
  const frag = document.createDocumentFragment();
  list.forEach((item) => {
    frag.appendChild(createItemCard(item));
  });
  els.itemsGrid.appendChild(frag);
}

/** أول حرف من اسم المادة لعرضه في الأفاتار */
function getNameInitial(name) {
  const t = String(name).trim();
  if (!t) return '؟';
  return t.charAt(0);
}

/** @param {InventoryItem} item */
function createItemCard(item) {
  const status = getStockStatus(item);
  const card = document.createElement('article');
  card.className = 'card' + (status === 'low' ? ' card--low' : '');
  card.dataset.itemId = item.id;
  card.setAttribute('role', 'listitem');

  const statusClass = status === 'low' ? 'status--low' : 'status--good';
  const statusLabel = getStockStatusLabel(status);
  const initial = escapeHtml(getNameInitial(item.name));

  card.innerHTML = `
    <div class="card__accent" aria-hidden="true"></div>
    <div class="card__head">
      <div class="card__avatar" aria-hidden="true">${initial}</div>
      <div class="card__head-main">
        <h3 class="card__name">${escapeHtml(item.name)}</h3>
        <span class="card__cat">${escapeHtml(item.category)}</span>
      </div>
      <span class="status ${statusClass}" aria-label="حالة المخزون">${escapeHtml(statusLabel)}</span>
    </div>
    <dl class="card__metrics">
      <div class="card__metric">
        <dt>الكمية الحالية</dt>
        <dd><span class="card__metric-num">${escapeHtml(formatQty(item.quantity))}</span> <span class="card__metric-unit">${escapeHtml(item.unit)}</span></dd>
      </div>
      <div class="card__metric">
        <dt>حد التنبيه</dt>
        <dd><span class="card__metric-num">${escapeHtml(formatQty(item.alertThreshold))}</span> <span class="card__metric-unit">${escapeHtml(item.unit)}</span></dd>
      </div>
    </dl>
    <div class="card__divider" aria-hidden="true"></div>
    <div class="card__actions">
      <button type="button" class="btn btn--sm btn--use" data-action="use">− استخدام</button>
      <button type="button" class="btn btn--sm btn--add-qty" data-action="addqty">+ إضافة</button>
      <div class="card__actions-row2">
        <button type="button" class="btn btn--sm btn--ghost" data-action="edit">تعديل</button>
        <button type="button" class="btn btn--sm btn--danger" data-action="delete">حذف</button>
      </div>
    </div>
  `;
  return card;
}

function onGridClick(e) {
  const btn = e.target.closest('[data-action]');
  if (!btn || !els.itemsGrid.contains(btn)) return;
  const card = btn.closest('.card');
  if (!card) return;
  const id = card.dataset.itemId;
  const action = btn.dataset.action;
  const item = items.find((i) => i.id === id);
  if (!item) return;

  if (action === 'use') openQtyModal('use', item);
  else if (action === 'addqty') openQtyModal('add', item);
  else if (action === 'edit') openItemFormModal(item);
  else if (action === 'delete') confirmDelete(item);
}

function confirmDelete(item) {
  const ok = window.confirm(`حذف «${item.name}» من المخزون؟`);
  if (!ok) return;
  items = items.filter((i) => i.id !== item.id);
  saveToStorage();
  renderAll();
}

// --- نموذج إضافة / تعديل ---
function openItemFormModal(item) {
  els.itemForm.reset();
  if (item) {
    els.itemFormTitle.textContent = 'تعديل مادة';
    els.editItemId.value = item.id;
    els.namePicker.hidden = true;
    unlockNewItemFields();
    els.fName.value = item.name;
    els.fQuantity.value = String(item.quantity);
    els.fUnit.value = item.unit;
    els.fThreshold.value = String(item.alertThreshold);
    els.fCategory.value = item.category;
  } else {
    els.itemFormTitle.textContent = 'إضافة مادة جديدة';
    els.editItemId.value = '';
    els.fUnit.value = UNITS[0];
    els.fCategory.value = CATEGORIES[0];
    els.namePicker.hidden = false;
    populateExistingItemsSelectForCategory(els.fCategory.value);
    clearExistingSelection();
  }
  openModal(els.itemFormModal);
  els.fName.focus();
}

function onItemFormSubmit(e) {
  e.preventDefault();
  const name = els.fName.value.trim();
  const quantity = parseNumberStrict(els.fQuantity.value);
  const threshold = parseNumberStrict(els.fThreshold.value);
  const unit = els.fUnit.value;
  const category = els.fCategory.value;

  if (!name) {
    alert('يرجى إدخال اسم المادة.');
    return;
  }
  if (quantity === null || threshold === null) {
    alert('يرجى إدخال أرقام صحيحة للكمية وحد التنبيه.');
    return;
  }
  if (quantity < 0 || threshold < 0) {
    alert('لا يُسمح بالقيم السالبة.');
    return;
  }

  const editId = els.editItemId.value;
  if (editId) {
    const idx = items.findIndex((i) => i.id === editId);
    if (idx !== -1) {
      items[idx] = makeItem({
        id: editId,
        name,
        quantity,
        unit,
        alertThreshold: threshold,
        category,
      });
    }
  } else {
    // منع التكرار داخل نفس التصنيف: إذا كان الاسم موجوداً، نضيف للكمية بدلاً من إنشاء عنصر جديد.
    const existing = items.find(
      (i) => i.category === category && normalizeText(i.name) === normalizeText(name)
    );
    if (existing) {
      existing.quantity = roundQuantity(existing.quantity + quantity);
    } else {
      items.push(makeItem({ name, quantity, unit, alertThreshold: threshold, category }));
    }
  }

  saveToStorage();
  closeModal(els.itemFormModal);
  renderAll();
}

// --- مودال الكمية (استخدام / إضافة) ---
/** @param {'use'|'add'} mode @param {InventoryItem} item */
function openQtyModal(mode, item) {
  qtyModalMode = mode;
  qtyModalItemId = item.id;
  els.qtyError.hidden = true;
  els.qtyError.textContent = '';
  els.qtyInput.value = '';
  els.qtyBanner.dataset.mode = mode;

  if (mode === 'use') {
    els.qtyModalTitle.textContent = 'استخدام من المخزون';
    els.qtyLabel.textContent = 'الكمية المراد خصمها';
    els.qtyContext.textContent = `المتاح الآن: ${formatQty(item.quantity)} ${item.unit} — ${item.name}`;
  } else {
    els.qtyModalTitle.textContent = 'شراء / إضافة للمخزون';
    els.qtyLabel.textContent = 'الكمية المراد إضافتها';
    els.qtyContext.textContent = `الكمية الحالية: ${formatQty(item.quantity)} ${item.unit} — ${item.name}`;
  }

  openModal(els.qtyModal);
  els.qtyInput.focus();
}

function onConfirmQty() {
  els.qtyError.hidden = true;
  els.qtyError.textContent = '';

  if (!qtyModalMode || !qtyModalItemId) return;
  const item = items.find((i) => i.id === qtyModalItemId);
  if (!item) {
    closeModal(els.qtyModal);
    return;
  }

  const amount = parseNumberStrict(els.qtyInput.value);
  if (amount === null) {
    showQtyError('يرجى إدخال رقم صالح.');
    return;
  }
  if (amount <= 0) {
    showQtyError('يجب أن تكون الكمية أكبر من صفر.');
    return;
  }

  let next = item.quantity;
  if (qtyModalMode === 'use') {
    next = roundQuantity(item.quantity - amount);
    if (next < 0) {
      showQtyError('لا يمكن أن تصبح الكمية سالبة. قلّل الكمية أو عدّل المخزون.');
      return;
    }
  } else {
    next = roundQuantity(item.quantity + amount);
  }

  item.quantity = next;
  saveToStorage();
  closeModal(els.qtyModal);
  qtyModalMode = null;
  qtyModalItemId = null;
  renderAll();
}

function showQtyError(msg) {
  els.qtyError.textContent = msg;
  els.qtyError.hidden = false;
}

// --- مساعدات واجهة ---
function openModal(modal) {
  modal.hidden = false;
}

function closeModal(modal) {
  modal.hidden = true;
}

/** يقبل الأرقام العربية/الإنجليزية بشكل بسيط */
function parseNumberStrict(raw) {
  if (raw === '' || raw == null) return null;
  const normalized = String(raw).trim().replace(/٬/g, '').replace(/,/g, '');
  const mapAr = '٠١٢٣٤٥٦٧٨٩';
  const mapEn = '0123456789';
  let s = normalized;
  for (let i = 0; i < 10; i++) s = s.replace(new RegExp(mapAr[i], 'g'), mapEn[i]);
  const n = Number(s);
  if (Number.isNaN(n) || !Number.isFinite(n)) return null;
  return n;
}

function formatQty(n) {
  if (typeof n !== 'number' || Number.isNaN(n)) return '0';
  const r = Math.round(n * 10000) / 10000;
  return Number.isInteger(r) ? String(r) : String(r);
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

document.addEventListener('DOMContentLoaded', init);
