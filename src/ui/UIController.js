/**
 * Antique Chinese UI Controller:
 *   - Bottom-right dual primary buttons (重抽 / 确认签运)
 *   - Top-right subtle utility icons (静音 / 签簿 / 光影切换 / 防误触锁)
 *   - Hover tooltip card positioned cleanly next to the cursor
 *   - Xuan-paper Oracle Scroll modal with 5-topic tabs
 *   - History drawer (近三十录)
 */

import { loadHistory, saveReadingToHistory, clearHistory } from './Storage.js';

const LIGHTING_LABELS = {
  auto: '光影氛围：自动昼夜',
  day: '光影氛围：书房日景',
  night: '光影氛围：夜阑烛火'
};

const BAZI_SLOT_ORDER = ['year', 'month', 'day', 'hour'];
const BAZI_SLOT_META = {
  year:  { label: '出生年份', range: '1900–2099 · 滚轮可调', min: 1900, max: 2099, fallback: 1996, maxLen: 4 },
  month: { label: '出生月份', range: '1–12 · 滚轮可调',      min: 1,    max: 12,   fallback: 8,    maxLen: 2 },
  day:   { label: '出生日期', range: '1–31 · 滚轮可调',      min: 1,    max: 31,   fallback: 15,   maxLen: 2 },
  hour:  { label: '出生时辰', range: '0–23 · 可留空',        min: 0,    max: 23,   fallback: 14,   maxLen: 2 }
};

export class UIController {
  constructor(callbacks) {
    this.cb = callbacks;
    this.currentReading = null;
    this.currentTopic = 'overall';
    this.selectedTopic = 'overall';
    this.safeLeftPct = 25;

    this.el = {
      wishBar: document.getElementById('wish-bar'),
      statusText: document.getElementById('status-text'),
      tooltip: document.getElementById('stick-tooltip'),
      ttLabel: document.getElementById('tt-label'),
      ttSymbol: document.getElementById('tt-symbol'),
      ttGanzhi: document.getElementById('tt-ganzhi'),
      ttHex: document.getElementById('tt-hex'),
      ttEl: document.getElementById('tt-el'),
      btnMute: document.getElementById('btn-mute'),
      iconVolPath: document.getElementById('icon-vol-path'),
      btnHistory: document.getElementById('btn-history'),
      btnLighting: document.getElementById('btn-lighting'),
      btnLock: document.getElementById('btn-lock'),
      iconLockShackle: document.getElementById('icon-lock-shackle'),
      lockBadge: document.getElementById('lock-badge'),
      btnJiaobeiToggle: document.getElementById('btn-jiaobei-toggle'),
      jiaobeiToggleLabel: document.getElementById('jiaobei-toggle-label'),
      btnViewToggle: document.getElementById('btn-view-toggle'),
      viewToggleLabel: document.getElementById('view-toggle-label'),
      baziOverlay: document.getElementById('bazi-overlay'),
      baziForm: document.getElementById('bazi-form'),
      baziSlotYear: document.getElementById('bazi-slot-year'),
      baziSlotMonth: document.getElementById('bazi-slot-month'),
      baziSlotDay: document.getElementById('bazi-slot-day'),
      baziSlotHour: document.getElementById('bazi-slot-hour'),
      baziYear: document.getElementById('bazi-year'),
      baziMonth: document.getElementById('bazi-month'),
      baziDay: document.getElementById('bazi-day'),
      baziHour: document.getElementById('bazi-hour'),
      baziGenderBtn: document.getElementById('bazi-gender-btn'),
      baziSubmitBtn: document.getElementById('bazi-submit-btn'),
      baziBackDom: document.getElementById('bazi-back-dom'),
      baziError: document.getElementById('bazi-error'),
      baziErrorMsg: document.getElementById('bazi-error-msg'),
      baziLoreTip: document.getElementById('bazi-lore-tip'),
      baziNumpad: document.getElementById('bazi-numpad'),
      bnpTitle: document.getElementById('bnp-title'),
      bnpRange: document.getElementById('bnp-range'),
      bnpClose: document.getElementById('bnp-close'),
      bnpNext: document.getElementById('bnp-next'),
      baziActionBar: document.getElementById('bazi-action-bar'),
      btnBaziSkip: document.getElementById('btn-bazi-skip'),
      btnBaziReset: document.getElementById('btn-bazi-reset'),
      btnBaziBack: document.getElementById('btn-bazi-back'),
      btnBaziFlip: document.getElementById('btn-bazi-flip'),
      baziFlipGuide: document.getElementById('bazi-flip-guide'),
      btnRedraw: document.getElementById('btn-redraw'),
      btnConfirm: document.getElementById('btn-confirm'),
      confirmLabel: document.getElementById('confirm-label'),
      scrollOverlay: document.getElementById('scroll-overlay'),
      btnCloseScroll: document.getElementById('btn-close-scroll'),
      scrollTitleSeal: document.getElementById('scroll-seal'),
      scrollPillars: document.getElementById('scroll-pillars'),
      scrollCards: document.getElementById('scroll-cards'),
      scrollOverallGrade: document.getElementById('scroll-overall-grade'),
      scrollElementAnalysis: document.getElementById('scroll-element-analysis'),
      scrollAdvice: document.getElementById('scroll-advice'),
      btnCommitFortune: document.getElementById('btn-commit-fortune'),
      topicTabs: document.getElementById('topic-tabs'),
      historyDrawer: document.getElementById('history-drawer'),
      historyList: document.getElementById('history-list'),
      btnClearHistory: document.getElementById('btn-clear-history'),
      btnCloseHistory: document.getElementById('btn-close-history'),
      jbToast: document.getElementById('jiaobei-toast'),
      jbTitle: document.getElementById('jb-title'),
      jbStreak: document.getElementById('jb-streak'),
      jbFaces: document.getElementById('jb-faces'),
      jbDesc: document.getElementById('jb-desc'),
      jbLegend: document.getElementById('jb-legend'),
      btnJbRetry: document.getElementById('btn-jb-retry'),
      btnJbOpen: document.getElementById('btn-jb-open'),
      loading: document.getElementById('loading-screen'),
      loadingText: document.querySelector('#loading-screen .loading-text')
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.el.btnJiaobeiToggle.addEventListener('click', () => this.cb.onToggleJiaobei());
    this.el.btnViewToggle.addEventListener('click', () => {
      if (this.cb.onCycleCameraView) this.cb.onCycleCameraView();
    });

    this.baziGender = 'qian';
    this.baziFlipGuideDismissed = false;
    this.activeBaZiSlot = null;
    this.baziNumpadOpen = false;
    this._baziSlotMap = {
      year:  { slot: this.el.baziSlotYear,  input: this.el.baziYear },
      month: { slot: this.el.baziSlotMonth, input: this.el.baziMonth },
      day:   { slot: this.el.baziSlotDay,   input: this.el.baziDay },
      hour:  { slot: this.el.baziSlotHour,  input: this.el.baziHour }
    };
    if (this.el.baziGenderBtn) {
      this.el.baziGenderBtn.addEventListener('click', () => {
        this.baziGender = this.baziGender === 'qian' ? 'kun' : 'qian';
        this.el.baziGenderBtn.textContent = this.baziGender === 'kun' ? '女' : '男';
        if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();
      });
    }
    const baziInputs = [this.el.baziYear, this.el.baziMonth, this.el.baziDay, this.el.baziHour].filter(Boolean);
    BAZI_SLOT_ORDER.forEach((slotKey) => {
      const entry = this._baziSlotMap[slotKey];
      if (!entry || !entry.slot || !entry.input) return;
      entry.slot.addEventListener('pointerdown', (e) => {
        if (e.pointerType !== 'touch' && e.pointerType !== 'pen') {
          this.openBaZiNumpad(slotKey);
        }
      });
      entry.slot.addEventListener('wheel', (e) => {
        e.preventDefault();
        const meta = BAZI_SLOT_META[slotKey];
        const curStr = (entry.input.value || '').trim();
        let cur = curStr === '' ? meta.fallback : parseInt(curStr, 10);
        if (Number.isNaN(cur)) cur = meta.fallback;
        const delta = e.deltaY < 0 ? 1 : -1;
        const nextVal = Math.max(meta.min, Math.min(meta.max, cur + delta));
        entry.input.value = String(nextVal);
        this._syncBaZiSlotDisplay(entry.input);
        if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();
      }, { passive: false });
    });

    if (this.el.baziNumpad) {
      const preventSteal = (e) => e.preventDefault();
      this.el.baziNumpad.addEventListener('pointerdown', preventSteal);
      this.el.baziNumpad.addEventListener('mousedown', preventSteal);
      this.el.baziNumpad.addEventListener('click', (e) => {
        const tabBtn = e.target.closest('.bnp-tab');
        if (tabBtn && tabBtn.dataset.slot) {
          this.setActiveBaZiSlot(tabBtn.dataset.slot);
          const targetEntry = this._baziSlotMap[tabBtn.dataset.slot];
          if (targetEntry && targetEntry.input) targetEntry.input.focus();
          if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();
          return;
        }
        const keyBtn = e.target.closest('.bnp-key');
        if (!keyBtn) return;
        this._handleBaZiNumpadKey(keyBtn.dataset.key);
      });
    }
    if (this.el.bnpClose) {
      this.el.bnpClose.addEventListener('click', () => {
        this.closeBaZiNumpad();
      });
    }

    baziInputs.forEach((inp, idx) => {
      inp.addEventListener('input', () => {
        this._syncBaZiSlotDisplay(inp);
        if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();
      });
      inp.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const next = baziInputs[idx + 1];
        if (next) {
          next.focus();
          if (this.baziNumpadOpen) {
            this.setActiveBaZiSlot(BAZI_SLOT_ORDER[idx + 1]);
          }
        } else {
          inp.blur();
          this.closeBaZiNumpad();
          this.resetViewportAfterInput();
        }
      });
      inp.addEventListener('blur', () => {
        const scheduleReset = (delay) => {
          setTimeout(() => {
            const active = document.activeElement;
            if (active && active.classList && active.classList.contains('bazi-input')) return;
            this.resetViewportAfterInput();
          }, delay);
        };
        scheduleReset(0);
        scheduleReset(90);
        scheduleReset(280);
      });
    });
    this.syncAllBaZiSlots();

    if (this.el.baziForm) {
      this.el.baziForm.addEventListener('submit', (e) => {
        e.preventDefault();
        this.closeBaZiNumpad();
        this.blurBaZiInputs();
        this.resetViewportAfterInput();
        if (this.cb.onSubmitBaZi) {
          this.cb.onSubmitBaZi({
            year: this.el.baziYear.value,
            month: this.el.baziMonth.value,
            day: this.el.baziDay.value,
            hour: this.el.baziHour.value,
            gender: this.baziGender
          });
        }
      });
    }
    if (this.el.btnBaziSkip) {
      this.el.btnBaziSkip.addEventListener('click', () => {
        if (this.cb.onFastForwardBaZi) this.cb.onFastForwardBaZi();
      });
    }
    if (this.el.btnBaziReset) {
      this.el.btnBaziReset.addEventListener('click', () => {
        this.closeBaZiNumpad();
        this.clearBaZiError();
        if (this.cb.onResetBaZi) this.cb.onResetBaZi();
      });
    }
    if (this.el.btnBaziBack) {
      this.el.btnBaziBack.addEventListener('click', () => {
        this.closeBaZiNumpad();
        if (this.cb.onSelectCameraView) this.cb.onSelectCameraView('idle');
      });
    }
    if (this.el.btnBaziFlip) {
      this.el.btnBaziFlip.addEventListener('click', () => {
        this.closeBaZiNumpad();
        if (this.cb.onToggleBaZiFlip) this.cb.onToggleBaZiFlip();
      });
    }
    this.el.btnRedraw.addEventListener('click', () => this.cb.onRedraw());
    this.el.btnConfirm.addEventListener('click', () => this.cb.onConfirm());
    this.el.btnMute.addEventListener('click', () => this.cb.onToggleMute());
    this.el.btnLighting.addEventListener('click', () => this.cb.onCycleLighting());
    this.el.btnLock.addEventListener('click', () => this.cb.onToggleLock());

    this.el.btnHistory.addEventListener('click', () => this.toggleHistory());
    this.el.btnCloseHistory.addEventListener('click', () => this.closeHistory());
    this.el.btnClearHistory.addEventListener('click', () => {
      clearHistory();
      this.renderHistory();
    });

    this.el.btnCloseScroll.addEventListener('click', () => this.hideScroll());
    this.el.btnCommitFortune.addEventListener('click', () => {
      if (this.cb.onCommitFortune) this.cb.onCommitFortune();
    });
    this.el.scrollOverlay.addEventListener('click', (e) => {
      if (e.target === this.el.scrollOverlay) this.hideScroll();
    });

    this.el.wishBar.addEventListener('click', (e) => {
      const btn = e.target.closest('.wish-btn');
      if (!btn) return;
      this.selectedTopic = btn.dataset.topic;
      for (const b of this.el.wishBar.querySelectorAll('.wish-btn')) {
        b.classList.toggle('active', b === btn);
      }
      if (this.cb.onSelectTopic) this.cb.onSelectTopic(this.selectedTopic);
    });

    this.el.topicTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('.topic-tab');
      if (!btn || !this.currentReading) return;
      this.currentTopic = btn.dataset.topic;
      for (const t of this.el.topicTabs.querySelectorAll('.topic-tab')) {
        t.classList.toggle('active', t === btn);
      }
      this._renderAdvice(this.currentReading, this.currentTopic);
    });

    this.el.btnJbRetry.addEventListener('click', () => {
      this.hideJiaobeiToast();
      this.cb.onRetryJiaobei();
    });
    this.el.btnJbOpen.addEventListener('click', () => {
      this.hideJiaobeiToast();
      this.cb.onForceOpenScroll();
    });
  }

  setSafeLeftPct(pct) {
    this.safeLeftPct = Math.max(0, Math.min(40, Number(pct) || 0));
    document.documentElement.style.setProperty('--safe-left', `${this.safeLeftPct}vw`);
    this.updateViewportScale();
  }

  updateViewportScale() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(320, window.innerHeight);

    // 1. HUD scale (wish-bar, status-hint, action-bar, utility-bar, tooltip):
    //    1.0x at 1920x1080, scales up proportionally on 2K/4K, and holds a readable >= 0.78x floor on small windows
    const baseScale = Math.min(w / 1910, h / 860);
    const hudScale = Math.min(w / 1020, h / 660, Math.max(0.78, baseScale));
    document.documentElement.style.setProperty('--ui-scale', hudScale.toFixed(4));

    // 2. Scroll panel scale (940px design width):
    //    On desktop (>= 1440px): keeps width <= 49.2% (dead centered at 50%, strictly clear of left 25%!)
    //    On small/square windows (< 1440px): smoothly widens share up to 92% so text stays ~0.80x readable!
    const maxWidthFrac = w >= 1440
      ? 0.492
      : Math.min(0.92, 0.492 + ((1440 - w) / 600) * 0.36);
    const scrollScale = Math.min((w * maxWidthFrac) / 940, (h * 0.90) / 730);
    document.documentElement.style.setProperty('--scroll-scale', scrollScale.toFixed(4));

    // 3. Center X: dead center (50%) at default safeLeftPct <= 25%; on desktop nudges right if user sets safeLeftPct > 25%
    const safePct = Math.max(0, Math.min(40, this.safeLeftPct ?? 25));
    const panelHalfPct = ((940 * scrollScale * 0.5) / w) * 100;
    let centerPct = 50;
    if (w >= 1440) {
      const minCenterPct = safePct + panelHalfPct + 0.6;
      const maxCenterPct = 100 - panelHalfPct - 0.8;
      centerPct = Math.min(maxCenterPct, Math.max(50, minCenterPct));
    }
    document.documentElement.style.setProperty('--ui-center-x', `${centerPct.toFixed(2)}%`);

    // Stack status-hint cleanly above action-bar on narrow windows (< 1360px) so 4-button HUD never overlaps
    document.documentElement.classList.toggle('compact-width', w < 1360);
    this.syncJiaobeiWidth();
  }

  syncJiaobeiWidth() {
    const bar = document.getElementById('action-bar');
    const btnView = this.el.btnViewToggle;
    if (!bar || !btnView) return;
    const w3 = Math.round(bar.offsetWidth - btnView.offsetLeft);
    if (w3 > 260) {
      document.documentElement.style.setProperty('--jb-toast-width', `${w3}px`);
    }
  }

  setLoadingText(msg) {
    if (this.el.loadingText) {
      this.el.loadingText.textContent = msg;
    }
  }

  hideLoading() {
    this.el.loading.classList.add('fade-out');
    setTimeout(() => this.el.loading.classList.add('hidden'), 600);
  }

  updateRoundState(state, isLocked) {
    let hint = '';
    if (isLocked) {
      hint = '已锁定防误触 · 点击右上角解锁继续求签';
    } else if (state.phase === 'idle') {
      hint = '按住签筒左右摇匀，快速向上急抖出签';
    } else if (state.phase === 'shaking') {
      hint = '正在摇匀灵签，快速向上急抖即可出签';
    } else if (state.phase === 'dropping') {
      hint = '灵签落案中，请稍候……';
    } else if (state.phase === 'returning') {
      hint = '正在收签归筒……';
    } else if (state.needsMoreShake) {
      hint = `已落 ${state.droppedCount} 根，请快速向上急抖补足 3 根（或点「重抽」）`;
    } else if (state.needsManualPick) {
      hint = `摇多出 ${state.droppedCount} 根，请点选 3 根灵签（已选 ${state.selectedIds.length}/3）`;
    } else if (state.canConfirm) {
      hint = '三才已定，点击右下角「确认签运」启阅签诗';
    }
    this._lastRoundHint = hint;
    if (!this._tempHintUntil || performance.now() >= this._tempHintUntil) {
      this.el.statusText.textContent = hint;
    }

    this.el.btnConfirm.disabled = !state.canConfirm || state.phase === 'returning' || state.phase === 'dropping';
    if (state.canConfirm) {
      this.el.confirmLabel.textContent = '确认签运';
    } else if (state.needsManualPick || state.needsMoreShake) {
      this.el.confirmLabel.textContent = `已选 ${state.selectedIds.length}/3`;
    } else {
      this.el.confirmLabel.textContent = '确认签运';
    }
  }

  setMutedUI(muted) {
    this.el.btnMute.classList.toggle('active', muted);
    this.el.iconVolPath.setAttribute(
      'd',
      muted
        ? 'M11 5L6 9H2v6h4l5 4V5zM16 9l5 6M21 9l-5 6'
        : 'M11 5L6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 010 7M18.8 5.2a9.5 9.5 0 010 13.6'
    );
  }

  setLightingUI(mode) {
    this.el.btnLighting.title = LIGHTING_LABELS[mode] || LIGHTING_LABELS.auto;
  }

  setLockedUI(locked) {
    this.el.btnLock.classList.toggle('active', locked);
    this.el.lockBadge.classList.toggle('hidden', !locked);
    this.el.iconLockShackle.setAttribute(
      'd',
      locked ? 'M8 11V7a4 4 0 018 0v4' : 'M8 11V7a4 4 0 017.8-1.2'
    );
  }

  setCameraViewUI(preset) {
    const view = preset === 'pick' ? 'pick' : (preset === 'bazi' ? 'bazi' : 'idle');
    document.body.classList.toggle('bazi-active', view === 'bazi');
    if (view === 'pick') {
      this.el.viewToggleLabel.textContent = '视角：看签';
      this.el.btnViewToggle.title = '点击切换至「生辰八字」视角';
      this.el.btnViewToggle.classList.add('is-pick-view');
    } else if (view === 'bazi') {
      this.el.viewToggleLabel.textContent = '视角：八字';
      this.el.btnViewToggle.title = '点击切换回「摇签视角」';
      this.el.btnViewToggle.classList.add('is-pick-view');
    } else {
      this.el.viewToggleLabel.textContent = '视角：摇签';
      this.el.btnViewToggle.title = '点击切换至「俯视看签」视角';
      this.el.btnViewToggle.classList.remove('is-pick-view');
    }
    if (view !== 'bazi' && this.el.baziOverlay) {
      this.el.baziOverlay.classList.add('hidden');
    }
    requestAnimationFrame(() => this.syncJiaobeiWidth());
  }

  showBaZiTooltip(x, y) {
    this.el.ttLabel.textContent = '案头问命笺';
    this.el.ttSymbol.textContent = '八';
    this.el.ttGanzhi.textContent = '生辰八字';
    this.el.ttHex.textContent = '四柱批注 · 钤印启运';
    this.el.ttEl.textContent = '轻点展笺填入生辰';
    this.el.tooltip.style.left = `${x}px`;
    this.el.tooltip.style.top = `${y}px`;
    this.el.tooltip.classList.remove('hidden');
  }

  showBaZiError(msg, autoHideMs = 3400) {
    if (!this.el.baziError) return;
    if (this.el.baziErrorMsg) {
      this.el.baziErrorMsg.textContent = msg;
    } else {
      this.el.baziError.textContent = msg;
    }
    this.el.baziError.classList.remove('hidden');
    if (this._baziNoticeTimer) clearTimeout(this._baziNoticeTimer);
    if (autoHideMs > 0) {
      this._baziNoticeTimer = setTimeout(() => {
        this.clearBaZiError();
      }, autoHideMs);
    }
  }

  showBaZiNotice(msg, ms = 3200) {
    this.showBaZiError(msg, ms);
  }

  focusBaZiYear() {
    if (this.el.baziYear) this.el.baziYear.focus();
  }

  _syncBaZiSlotDisplay(inputEl) {
    if (!inputEl) return;
    const maxLen = inputEl.maxLength > 0 ? inputEl.maxLength : 4;
    const clean = (inputEl.value || '').replace(/\D/g, '').slice(0, maxLen);
    if (inputEl.value !== clean) {
      inputEl.value = clean;
    }
    const slot = inputEl.closest('.bazi-slot');
    const display = slot ? slot.querySelector('.bazi-slot-display') : null;
    if (!display) return;
    const isEmpty = clean.length === 0;
    const text = isEmpty ? (inputEl.dataset.placeholder || '') : clean;
    display.classList.toggle('is-placeholder', isEmpty);
    display.innerHTML = text.split('').map((ch) => `<span>${ch}</span>`).join('');
    this._syncBaZiNumpadTabs();
  }

  _syncBaZiNumpadTabs() {
    if (!this.el.baziNumpad) return;
    for (const tab of this.el.baziNumpad.querySelectorAll('.bnp-tab')) {
      const k = tab.dataset.slot;
      const entry = this._baziSlotMap[k];
      const val = entry && entry.input ? (entry.input.value || '').trim() : '';
      const valSpan = tab.querySelector('.bnp-tab-val');
      if (valSpan) valSpan.textContent = val || '—';
      tab.classList.toggle('is-active', this.baziNumpadOpen && k === this.activeBaZiSlot);
    }
  }

  openBaZiNumpad(slotKey) {
    if (!BAZI_SLOT_META[slotKey]) return;
    this.baziNumpadOpen = true;
    this.setActiveBaZiSlot(slotKey);
  }

  setActiveBaZiSlot(slotKey) {
    if (!BAZI_SLOT_META[slotKey]) return;
    this.activeBaZiSlot = slotKey;
    const meta = BAZI_SLOT_META[slotKey];
    if (this.el.bnpTitle) this.el.bnpTitle.textContent = `✦ ${meta.label}`;
    if (this.el.bnpRange) this.el.bnpRange.textContent = meta.range;
    if (this.el.bnpNext) this.el.bnpNext.textContent = slotKey === 'hour' ? '完成' : '下一格';
    BAZI_SLOT_ORDER.forEach((k) => {
      const entry = this._baziSlotMap[k];
      if (entry && entry.slot) {
        entry.slot.classList.toggle('is-active-slot', this.baziNumpadOpen && k === slotKey);
      }
    });
    this._syncBaZiNumpadTabs();
  }

  closeBaZiNumpad() {
    this.baziNumpadOpen = false;
    this.activeBaZiSlot = null;
    BAZI_SLOT_ORDER.forEach((k) => {
      const entry = this._baziSlotMap[k];
      if (entry && entry.slot) {
        entry.slot.classList.remove('is-active-slot');
      }
    });
    if (this.el.baziNumpad) {
      this.el.baziNumpad.classList.add('hidden');
    }
    this._syncBaZiNumpadTabs();
  }

  isBaZiNumpadOpen() {
    return this.baziNumpadOpen;
  }

  _handleBaZiNumpadKey(key) {
    if (!key) return;
    const slotKey = this.activeBaZiSlot || 'year';
    const meta = BAZI_SLOT_META[slotKey];
    const entry = this._baziSlotMap[slotKey];
    if (!meta || !entry || !entry.input) return;

    const idx = BAZI_SLOT_ORDER.indexOf(slotKey);
    const advanceNext = () => {
      const nextKey = BAZI_SLOT_ORDER[idx + 1];
      if (nextKey) {
        this.setActiveBaZiSlot(nextKey);
        const nextEntry = this._baziSlotMap[nextKey];
        if (nextEntry && nextEntry.input) nextEntry.input.focus();
      } else {
        this.closeBaZiNumpad();
        this.blurBaZiInputs();
      }
    };

    if (key === 'next') {
      if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();
      advanceNext();
      return;
    }

    if (key === 'backspace') {
      const cur = entry.input.value || '';
      entry.input.value = cur.slice(0, -1);
      this._syncBaZiSlotDisplay(entry.input);
      if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();
      return;
    }

    if (/^[0-9]$/.test(key)) {
      const cur = entry.input.value || '';
      const nextVal = cur.length >= meta.maxLen ? key : cur + key;
      entry.input.value = nextVal;
      this._syncBaZiSlotDisplay(entry.input);
      if (this.cb.onBaZiInputTick) this.cb.onBaZiInputTick();

      // Smart auto-advance when a field is unambiguously complete
      if (
        (slotKey === 'year' && nextVal.length === 4) ||
        (slotKey === 'month' && (nextVal.length === 2 || (nextVal.length === 1 && Number(nextVal) >= 2))) ||
        (slotKey === 'day' && (nextVal.length === 2 || (nextVal.length === 1 && Number(nextVal) >= 4)))
      ) {
        advanceNext();
      }
    }
  }

  syncAllBaZiSlots() {
    [this.el.baziYear, this.el.baziMonth, this.el.baziDay, this.el.baziHour].forEach((inp) => {
      if (inp) this._syncBaZiSlotDisplay(inp);
    });
  }

  blurBaZiInputs() {
    const active = document.activeElement;
    if (active && active.classList && active.classList.contains('bazi-input')) {
      active.blur();
    }
  }

  resetViewportAfterInput() {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.documentElement.scrollLeft = 0;
    document.body.scrollLeft = 0;
    this.updateViewportScale();
    if (this.cb.onViewportSettled) this.cb.onViewportSettled();
  }

  dismissBaZiFlipGuide() {
    this.baziFlipGuideDismissed = true;
    if (this.el.baziFlipGuide) this.el.baziFlipGuide.classList.add('hidden');
    if (this.el.btnBaziFlip) this.el.btnBaziFlip.classList.remove('is-guided');
  }

  resetBaZiFlipGuide() {
    this.baziFlipGuideDismissed = false;
    this.syncAllBaZiSlots();
  }

  clearBaZiError() {
    if (this._baziNoticeTimer) {
      clearTimeout(this._baziNoticeTimer);
      this._baziNoticeTimer = null;
    }
    if (!this.el.baziError) return;
    if (this.el.baziErrorMsg) {
      this.el.baziErrorMsg.textContent = '';
    }
    this.el.baziError.classList.add('hidden');
  }

  renderBaZiBackContent(analysis, sealDataUrl) {
    if (!this.el.baziBackDom || !analysis || !analysis.modernReading) return;
    const mr = analysis.modernReading;
    const els = [
      { name: '金', col: '#6d5c3e' },
      { name: '木', col: '#355c3a' },
      { name: '水', col: '#244b6d' },
      { name: '火', col: '#94281a' },
      { name: '土', col: '#704c24' }
    ];
    this.el.baziBackDom.innerHTML = `
      <div class="bd-header">
        <div class="bd-title">生辰八字 · 白话详解</div>
        <div class="bd-subtitle">${mr.subtitle}</div>
      </div>
      <div class="bd-pillars">
        ${mr.pillarsBadge.map((p) => `
          <div class="bd-pillar-card${p.highlight ? ' is-day' : ''}">
            <div class="bd-pillar-label">${p.label}</div>
            <div class="bd-pillar-gz">${p.gz}</div>
          </div>
        `).join('')}
      </div>
      <div class="bd-section" style="--sec-accent: #8f2318;">
        <div class="bd-sec-head"><div class="bd-sec-title">一、本命性格（${mr.personalityTitle}）</div></div>
        <p class="bd-sec-body">${mr.personalityDesc}</p>
      </div>
      <div class="bd-section" style="--sec-accent: #a16a20;">
        <div class="bd-sec-head"><div class="bd-sec-title">二、五行分布与强弱</div></div>
        <div class="bd-elements-row">
          ${els.map((e) => {
            const v = analysis.counts[e.name] ?? 0;
            return `<div class="bd-el-pill${v === 0 ? ' is-zero' : ''}" style="--el-col: ${e.col};">${e.name} ${v}</div>`;
          }).join('')}
        </div>
        <p class="bd-sec-body">${mr.elementsDesc}</p>
      </div>
      <div class="bd-section" style="--sec-accent: #485c3f;">
        <div class="bd-sec-head"><div class="bd-sec-title">三、出生时节与运势节奏</div></div>
        <p class="bd-sec-body">${mr.seasonDesc}</p>
      </div>
      <div class="bd-section" style="--sec-accent: #8f2318;">
        <div class="bd-sec-head has-seal">
          <div class="bd-sec-title">四、开运建议 · ${mr.adviceLabel}</div>
          <div class="bd-color-tag">${mr.adviceColor}</div>
        </div>
        <p class="bd-sec-body has-seal">${mr.adviceTips}</p>
        ${sealDataUrl ? `<img class="bd-seal-img" src="${sealDataUrl}" alt="知命顺遂" />` : ''}
      </div>
    `;
  }

  syncBaZiOverlay(layout, isVisible) {
    if (!this.el.baziOverlay) return;
    if (!isVisible || !layout) {
      this.closeBaZiNumpad();
      this.el.baziOverlay.classList.add('hidden');
      return;
    }
    this.el.baziOverlay.classList.remove('hidden');

    if (layout.paper) {
      this.el.baziOverlay.style.setProperty('--pu', `${(layout.paper.w / 1000).toFixed(4)}px`);
    }

    const uiScale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ui-scale')) || 1;
    const place = (el, rect) => {
      if (!el || !rect) return;
      el.style.left = `${rect.x.toFixed(1)}px`;
      el.style.top = `${rect.y.toFixed(1)}px`;
      el.style.width = `${rect.w.toFixed(1)}px`;
      el.style.height = `${rect.h.toFixed(1)}px`;
    };

    const showForm = layout.state === 'prompt' && !layout.flipped && (layout.flipT || 0) < 0.05;
    if (!showForm && this.baziNumpadOpen) {
      this.closeBaZiNumpad();
    }
    if (this.el.baziForm) {
      this.el.baziForm.classList.toggle('hidden', !showForm);
    }
    if (showForm) {
      place(this.el.baziSlotYear, layout.year);
      place(this.el.baziSlotMonth, layout.month);
      place(this.el.baziSlotDay, layout.day);
      place(this.el.baziSlotHour, layout.hour);
      place(this.el.baziGenderBtn, layout.gender);
      place(this.el.baziSubmitBtn, layout.submit);
    }

    if (this.el.baziError && layout.paper) {
      this.el.baziError.style.left = `${(layout.paper.x + layout.paper.w * 0.5).toFixed(1)}px`;
      this.el.baziError.style.top = `${(layout.paper.y + layout.paper.h * 0.5).toFixed(1)}px`;
    }

    // Float antique wooden numpad cleanly over the center-left blank parchment area of the BaZi letter,
    // clearing the top-left Bagua paperweight, top title, right-side inputs, and bottom buttons.
    const showNumpad = Boolean(this.baziNumpadOpen && showForm && layout.paper);
    if (this.el.baziNumpad) {
      this.el.baziNumpad.classList.toggle('hidden', !showNumpad);
      if (showNumpad) {
        const padW = 274 * uiScale;
        const padH = 350 * uiScale;
        const minPadX = layout.paper.x + layout.paper.w * 0.16;
        const maxPadX = Math.max(minPadX, layout.paper.x + layout.paper.w * 0.62 - padW);
        const targetPadX = layout.paper.x + layout.paper.w * 0.36 - padW * 0.5;
        const padX = Math.max(minPadX, Math.min(maxPadX, targetPadX));
        const minPadY = layout.paper.y + layout.paper.h * 0.17;
        const maxPadY = Math.max(minPadY, layout.paper.y + layout.paper.h - padH - 16 * uiScale);
        const targetPadY = layout.paper.y + layout.paper.h * 0.48 - padH * 0.5;
        const padY = Math.max(minPadY, Math.min(maxPadY, targetPadY));
        this.el.baziNumpad.style.left = `${padX.toFixed(1)}px`;
        this.el.baziNumpad.style.top = `${padY.toFixed(1)}px`;
      }
    }

    // Always keep the antique lore card visible to the RIGHT of the letter paper when space permits.
    if (this.el.baziLoreTip && layout.paper) {
      this.el.baziLoreTip.classList.remove('hidden');
      const tipW = 268 * uiScale;
      const rightEdge = layout.paper.x + layout.paper.w;
      const roomRight = window.innerWidth - rightEdge;
      const fitsRight = roomRight >= tipW + 24 * uiScale;
      this.el.baziLoreTip.classList.toggle('is-compact-top', !fitsRight);
      if (fitsRight) {
        const tipX = rightEdge + 22 * uiScale;
        const tipY = Math.max(96 * uiScale, layout.paper.y + 18 * uiScale);
        this.el.baziLoreTip.style.left = `${tipX.toFixed(1)}px`;
        this.el.baziLoreTip.style.top = `${tipY.toFixed(1)}px`;
      } else {
        this.el.baziLoreTip.style.left = `${(layout.paper.x + layout.paper.w * 0.5).toFixed(1)}px`;
        this.el.baziLoreTip.style.top = `${Math.max(12, layout.paper.y * 0.14).toFixed(1)}px`;
      }
    }

    // Unified bottom-left action bar matching bottom-right #action-bar scale & baseline
    if (this.el.baziActionBar && layout.paper) {
      const barLeft = Math.max(20, Math.min(layout.paper.x, window.innerWidth * 0.25));
      this.el.baziActionBar.style.left = `${barLeft.toFixed(1)}px`;
    }
    if (this.el.btnBaziSkip) {
      const showSkip = layout.state === 'converting' || layout.state === 'writing';
      this.el.btnBaziSkip.classList.toggle('hidden', !showSkip);
    }
    if (this.el.btnBaziFlip) {
      this.el.btnBaziFlip.textContent = layout.flipped ? '翻回古笺' : '解读生辰';
    }
    const showFlipGuide = layout.state === 'done' && !layout.flipped && !this.baziFlipGuideDismissed;
    if (this.el.baziFlipGuide) {
      this.el.baziFlipGuide.classList.toggle('hidden', !showFlipGuide);
    }
    if (this.el.btnBaziFlip) {
      this.el.btnBaziFlip.classList.toggle('is-guided', showFlipGuide);
    }

    if (this.el.baziBackDom) {
      const showBackDom = Boolean(layout.flipped && (layout.flipT || 0) >= 0.74 && layout.paper);
      this.el.baziBackDom.classList.toggle('hidden', !showBackDom);
      this.el.baziBackDom.classList.toggle('is-visible', Boolean(showBackDom && (layout.flipT || 0) >= 0.78));
      if (showBackDom) {
        this.el.baziBackDom.style.left = `${layout.paper.x.toFixed(1)}px`;
        this.el.baziBackDom.style.top = `${layout.paper.y.toFixed(1)}px`;
        this.el.baziBackDom.style.width = `${layout.paper.w.toFixed(1)}px`;
        this.el.baziBackDom.style.height = `${layout.paper.h.toFixed(1)}px`;
        this.el.baziBackDom.style.setProperty('--pu', `${(layout.paper.w / 1000).toFixed(4)}px`);
      }
    }
  }

  setJiaobeiUI(enabled) {
    const on = Boolean(enabled);
    this.el.btnJiaobeiToggle.classList.toggle('is-jiaobei-on', on);
    this.el.jiaobeiToggleLabel.textContent = on ? '掷筊：开' : '掷筊：关';
  }

  showTemporaryHint(msg, ms = 4200) {
    this._tempHintUntil = performance.now() + ms;
    this.el.statusText.textContent = msg;
    if (this._tempHintTimer) clearTimeout(this._tempHintTimer);
    this._tempHintTimer = setTimeout(() => {
      this._tempHintUntil = 0;
      if (this._lastRoundHint) {
        this.el.statusText.textContent = this._lastRoundHint;
      }
    }, ms);
  }

  showStickTooltip(stickData, x, y) {
    if (!stickData) {
      this.hideStickTooltip();
      return;
    }
    this.el.ttLabel.textContent = stickData.label;
    this.el.ttSymbol.textContent = stickData.trigramSymbol;
    this.el.ttGanzhi.textContent = stickData.ganzhi;
    this.el.ttHex.textContent = stickData.hexagram;
    this.el.ttEl.textContent = `${stickData.nayin} · ${stickData.element}`;
    this.el.tooltip.style.left = `${x}px`;
    this.el.tooltip.style.top = `${y}px`;
    this.el.tooltip.classList.remove('hidden');
  }

  hideStickTooltip() {
    this.el.tooltip.classList.add('hidden');
  }

  showJiaobeiToast(res) {
    this.el.jbTitle.textContent = res.result;
    if (this.el.jbFaces) {
      this.el.jbFaces.textContent = res.faceText || '';
    }
    this.el.jbDesc.textContent = res.decision || res.desc || '';

    const isTriple = res.holyStreak >= 3;
    this.el.jbToast.classList.toggle('is-triple', isTriple);

    if (this.el.jbStreak) {
      if (isTriple) {
        this.el.jbStreak.textContent = '✦ 三连圣杯 · 极吉加持';
      } else if (res.holyStreak === 2) {
        this.el.jbStreak.textContent = '✦ 二连圣杯 · 再冲三连';
      } else {
        const hint = res.isHoly ? '允准可行' : (res.key === 'xiao' ? '可再细问' : '宜先暂缓');
        this.el.jbStreak.textContent = `第 ${res.tossCount || 1} 掷 · ${hint}`;
      }
    }

    if (this.el.jbLegend) {
      for (const chip of this.el.jbLegend.querySelectorAll('.jb-chip')) {
        chip.classList.toggle('active', chip.dataset.jb === res.key);
      }
    }

    this.el.btnJbRetry.textContent = res.holyStreak === 2 ? '冲三连圣杯' : '再掷一次';
    this.el.btnJbOpen.textContent = res.isHoly ? '启阅签诗' : '仍启签诗';
    this.syncJiaobeiWidth();
    this.el.jbToast.classList.remove('hidden');
    requestAnimationFrame(() => this.syncJiaobeiWidth());
  }

  hideJiaobeiToast() {
    this.el.jbToast.classList.add('hidden');
  }

  getSelectedTopic() {
    return this.selectedTopic;
  }

  _renderAdvice(reading, topic) {
    const data = reading.byTopicStructured(topic);
    this.el.scrollAdvice.innerHTML = `
      <div class="advice-summary"><span class="summary-topic">【${data.topicTitle}】</span>${data.summary}</div>
      <div class="advice-stages">
        ${data.stages.map((st) => `
          <div class="advice-stage">
            <span class="stage-tag">${st.label}</span><span class="stage-stick">（${st.stick}）</span>${st.text}
          </div>
        `).join('')}
      </div>`;
  }

  showScroll(reading, saveToLog = true, initialTopic = null) {
    this.currentReading = reading;
    const startTopic = initialTopic || this.selectedTopic || 'overall';
    this.currentTopic = startTopic;
    for (const t of this.el.topicTabs.querySelectorAll('.topic-tab')) {
      t.classList.toggle('active', t.dataset.topic === startTopic);
    }

    this.el.scrollTitleSeal.textContent = reading.overallBadge;
    this.el.scrollPillars.textContent = `起卦时间：${reading.pillars.formatted}`;
    this.el.scrollOverallGrade.textContent = `${reading.overallGrade}`;
    this.el.scrollElementAnalysis.textContent = reading.elementAnalysis;
    this._renderAdvice(reading, startTopic);

    this.el.scrollCards.innerHTML = reading.sticks
      .map(
        (s) => `
      <article class="oracle-card">
        <div class="card-role">${s.role.name}</div>
        <div class="card-hero-row">
          <span class="card-symbol">${s.trigramSymbol}</span>
          <span class="card-ganzhi">${s.ganzhi}</span>
          <span class="card-grade">${s.grade}</span>
        </div>
        <div class="card-meta"><span class="card-num-badge" title="${s.label}">${s.id}</span><span>${s.hexagram} · ${s.nayin}（${s.element}）</span></div>
        <div class="card-poem">${s.poem.map((line) => `<div class="poem-line">${line}</div>`).join('')}</div>
      </article>`
      )
      .join('');

    this.el.scrollOverlay.classList.remove('hidden');
    if (saveToLog) {
      saveReadingToHistory(reading, startTopic);
      this.renderHistory();
    }
  }

  hideScroll() {
    this.el.scrollOverlay.classList.add('hidden');
    if (this.cb.onCloseScroll) this.cb.onCloseScroll();
  }

  isScrollOpen() {
    return !this.el.scrollOverlay.classList.contains('hidden');
  }

  toggleHistory() {
    if (this.el.historyDrawer.classList.contains('hidden')) {
      this.renderHistory();
      this.el.historyDrawer.classList.remove('hidden');
    } else {
      this.closeHistory();
    }
  }

  closeHistory() {
    this.el.historyDrawer.classList.add('hidden');
  }

  renderHistory() {
    const list = loadHistory();
    if (list.length === 0) {
      this.el.historyList.innerHTML = '<div class="history-empty">签簿尚空，诚心摇筒以记首录</div>';
      return;
    }
    this.el.historyList.innerHTML = list
      .map(
        (rec) => `
      <div class="history-item">
        <div class="history-item-top">
          <span>${rec.shortDate || ''}</span>
          <span class="history-item-grade">${rec.overallGrade}</span>
        </div>
        <div class="history-item-sticks">
          ${rec.sticks.map((s) => `${s.ganzhi}·${s.hexagram}`).join(' ／ ')}
        </div>
        <div class="history-item-pillars">${rec.pillars}</div>
      </div>`
      )
      .join('');
  }
}
