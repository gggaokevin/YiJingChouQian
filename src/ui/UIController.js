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
      loading: document.getElementById('loading-screen')
    };

    this._bindEvents();
  }

  _bindEvents() {
    this.el.btnJiaobeiToggle.addEventListener('click', () => this.cb.onToggleJiaobei());
    this.el.btnViewToggle.addEventListener('click', () => this.cb.onToggleCameraView());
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
    if (preset === 'pick') {
      this.el.viewToggleLabel.textContent = '回摇签视角';
      this.el.btnViewToggle.title = '切回 10° 摇签视角继续摇签';
      this.el.btnViewToggle.classList.add('is-pick-view');
    } else {
      this.el.viewToggleLabel.textContent = '俯视看签';
      this.el.btnViewToggle.title = '切换至 60° 俯视看签视角';
      this.el.btnViewToggle.classList.remove('is-pick-view');
    }
    requestAnimationFrame(() => this.syncJiaobeiWidth());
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
