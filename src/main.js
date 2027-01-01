import './ui/styles.css';
import * as THREE from 'three';
import { createWallpaperBridge } from './wallpaper/weBridge.js';
import { JIAZI_STICKS } from './data/jiazi60.js';
import { getGanzhiPillars } from './data/ganzhiClock.js';
import { validateBirthInput, analyzeBaZi } from './data/baziEngine.js';
import { synthesizeReading } from './data/fortuneEngine.js';
import { SceneManager } from './scene/SceneManager.js';
import { FortunePhysics } from './physics/FortunePhysics.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { UIController } from './ui/UIController.js';
import { loadPrefs, savePrefs } from './ui/Storage.js';

async function bootstrap() {
  const prefs = loadPrefs();
  const bridge = createWallpaperBridge({
    lightingMode: prefs.lightingMode || 'auto',
    enableJiaobei: Boolean(prefs.enableJiaobei),
    safeLeftPct: 25
  });

  const sound = new SoundEngine();
  sound.setVolume(bridge.config.masterVolume);
  if (prefs.muted) sound.setMuted(true);

  let isLocked = Boolean(prefs.locked);
  let lastState = {
    phase: 'idle',
    droppedCount: 0,
    selectedIds: [],
    needsManualPick: false,
    needsMoreShake: false,
    canConfirm: false
  };
  let lastActiveTime = performance.now();
  let lastFrameTime = performance.now();
  let inspectingStickId = null;
  let activeCameraView = 'idle';

  const canvas = document.getElementById('scene-canvas');
  const sceneManager = new SceneManager(canvas, bridge.config);
  const physics = new FortunePhysics(sceneManager, sound, JIAZI_STICKS, bridge.config);

  const applyCameraView = (preset) => {
    activeCameraView = preset === 'pick' ? 'pick' : (preset === 'bazi' ? 'bazi' : 'idle');
    sceneManager.setCameraPreset(activeCameraView);
    ui.setCameraViewUI(activeCameraView);
    if (activeCameraView === 'bazi') {
      ui.hideStickTooltip();
      ui.hideJiaobeiToast();
    } else {
      sceneManager.baZiLetter.setHovered(false);
      sceneManager.baZiLetter.setFlipped(false);
      ui.closeBaZiNumpad();
      ui.clearBaZiError();
    }
  };

  const openOracleScroll = () => {
    const chosen = physics.getSelectedSticksData();
    if (chosen.length !== 3) return;
    const pillars = getGanzhiPillars(new Date());
    const reading = synthesizeReading(chosen, pillars);
    sound.playScrollOpen();
    ui.showScroll(reading, true, ui.getSelectedTopic());
  };

  const triggerJiaobeiOrOpen = () => {
    if (bridge.config.enableJiaobei) {
      physics.tossJiaobei((res) => {
        ui.showJiaobeiToast(res);
      });
    } else {
      openOracleScroll();
    }
  };

  const ui = new UIController({
    onSelectTopic() {
      sound.ensureContext();
      sound.playPick(0.15, 0.32);
      markActive();
    },
    onToggleJiaobei() {
      sound.ensureContext();
      const next = !bridge.config.enableJiaobei;
      bridge.updateLocal({ enableJiaobei: next });
      savePrefs({ enableJiaobei: next });
      sound.playPick(0.25, 0.35);
      if (!next) {
        ui.hideJiaobeiToast();
        physics.hideJiaobei();
      }
      markActive();
    },
    onCycleCameraView() {
      sound.ensureContext();
      inspectingStickId = null;
      const order = ['idle', 'pick', 'bazi'];
      const next = order[(order.indexOf(activeCameraView) + 1) % order.length];
      if (next === 'bazi') {
        sound.playPaperFlip();
      } else {
        sound.playPick(0.25, 0.30);
      }
      applyCameraView(next);
      markActive();
    },
    onSelectCameraView(view) {
      sound.ensureContext();
      inspectingStickId = null;
      if (view === 'bazi') {
        sound.playPaperFlip();
      } else {
        sound.playPick(0.25, 0.30);
      }
      applyCameraView(view);
      markActive();
    },
    onBaZiInputTick() {
      sound.ensureContext();
      sound.playPick(0.22, 0.25);
      markActive();
    },
    onViewportSettled() {
      sceneManager.resize();
      ui.updateViewportScale();
      if (activeCameraView === 'bazi') {
        sceneManager.setCameraPreset('bazi');
      }
      markActive();
    },
    onSubmitBaZi(input) {
      sound.ensureContext();
      const check = validateBirthInput(input);
      if (!check.valid) {
        ui.showBaZiError(check.error);
        sound.playPick(0.18, 0.32);
        return;
      }
      ui.clearBaZiError();
      ui.resetBaZiFlipGuide();
      const analysis = analyzeBaZi({
        ...check.normalized,
        gender: input.gender
      });
      sceneManager.baZiLetter.startReading(analysis, check.normalized, sound);
      ui.renderBaZiBackContent(analysis, sceneManager.baZiLetter.getSealDataUrl());
      markActive();
    },
    onFastForwardBaZi() {
      sound.ensureContext();
      sceneManager.baZiLetter.fastForward();
      markActive();
    },
    onResetBaZi() {
      sound.ensureContext();
      sound.playPaperFlip();
      ui.resetBaZiFlipGuide();
      sceneManager.baZiLetter.reset();
      markActive();
    },
    onToggleBaZiFlip() {
      sound.ensureContext();
      const res = sceneManager.baZiLetter.toggleFlip(sound);
      if (!res.ok && res.reason === 'empty') {
        sound.playPick(0.2, 0.35);
        ui.showBaZiNotice('请缘主先填写生辰八字');
        ui.focusBaZiYear();
      } else {
        if (res.ok) ui.dismissBaZiFlipGuide();
        ui.clearBaZiError();
      }
      markActive();
    },
    onRedraw() {
      sound.ensureContext();
      sound.stopScrollChime();
      ui.hideScroll();
      ui.hideJiaobeiToast();
      ui.hideStickTooltip();
      lastHoveredStickId = null;
      physics.hideJiaobei();
      applyCameraView('idle');
      physics.resetRound();
      markActive();
    },
    onCloseScroll() {
      sound.stopScrollChime();
    },
    onCommitFortune() {
      sound.ensureContext();
      const chosen = physics.getSelectedSticksData();
      if (chosen.length !== 3) return;
      const startPositions = chosen.map((d) => physics.getStickWorldPosition(d.id));
      sound.stopScrollChime();
      ui.hideScroll();
      ui.hideJiaobeiToast();
      physics.hideJiaobei();
      applyCameraView('idle');
      physics.resetRound();
      sceneManager.incenseRitual.startRitual(chosen, startPositions, sound);
      ui.showTemporaryHint('三签入炉引燃，香火续燃两小时，佑今日顺遂', 5200);
      markActive();
    },
    onConfirm() {
      sound.ensureContext();
      if (physics.selectedIds.length !== 3) return;
      triggerJiaobeiOrOpen();
      markActive();
    },
    onRetryJiaobei() {
      physics.tossJiaobei((res) => {
        ui.showJiaobeiToast(res);
      });
      markActive();
    },
    onForceOpenScroll() {
      openOracleScroll();
      markActive();
    },
    onToggleMute() {
      sound.ensureContext();
      const next = !sound.muted;
      sound.setMuted(next);
      ui.setMutedUI(next);
      savePrefs({ muted: next });
      markActive();
    },
    onCycleLighting() {
      const order = ['auto', 'day', 'night'];
      const idx = order.indexOf(bridge.config.lightingMode);
      const next = order[(idx + 1) % order.length];
      bridge.updateLocal({ lightingMode: next });
      savePrefs({ lightingMode: next });
      markActive();
    },
    onToggleLock() {
      isLocked = !isLocked;
      ui.setLockedUI(isLocked);
      ui.updateRoundState(lastState, isLocked);
      savePrefs({ locked: isLocked });
      if (isLocked && physics.dragging) physics.endDrag();
      markActive();
    }
  });

  ui.setSafeLeftPct(bridge.config.safeLeftPct);
  ui.setMutedUI(sound.muted);
  ui.setLightingUI(bridge.config.lightingMode);
  ui.setLockedUI(isLocked);
  ui.setCameraViewUI('idle');
  ui.setJiaobeiUI(bridge.config.enableJiaobei);

  function markActive() {
    lastActiveTime = performance.now();
  }

  bridge.onChange((cfg, changed) => {
    if (changed.includes('safeLeftPct')) {
      sceneManager.setSafeLeftPct(cfg.safeLeftPct);
      ui.setSafeLeftPct(cfg.safeLeftPct);
    }
    if (changed.includes('lightingMode')) {
      sceneManager.applyLightingMode(cfg.lightingMode);
      ui.setLightingUI(cfg.lightingMode);
    }
    if (changed.includes('masterVolume')) {
      sound.setVolume(cfg.masterVolume);
    }
    if (changed.includes('enableSmoke')) {
      sceneManager.setSmokeEnabled(cfg.enableSmoke);
    }
    if (changed.includes('enableJiaobei')) {
      ui.setJiaobeiUI(cfg.enableJiaobei);
      if (!cfg.enableJiaobei) {
        ui.hideJiaobeiToast();
        physics.hideJiaobei();
      }
    }
    if (changed.includes('isPaused')) {
      sound.setPaused(cfg.isPaused);
    }
    markActive();
  });

  physics.onStateChange = (st) => {
    const prevFullReview = lastState.phase === 'review' && lastState.droppedCount >= 3;
    const isFullReview = st.phase === 'review' && st.droppedCount >= 3;
    lastState = st;
    ui.updateRoundState(st, isLocked);
    if (!inspectingStickId) {
      // ONLY auto-transition to the 60° overhead reading view when a round finishes reaching >= 3 sticks!
      if (isFullReview && !prevFullReview) {
        applyCameraView('pick');
      } else if (st.phase === 'idle' || st.phase === 'returning' || st.phase === 'shaking') {
        applyCameraView('idle');
      } else if (st.phase === 'review' && st.droppedCount < 3) {
        applyCameraView('idle');
      }
    }
    markActive();
  };

  // Load all critical 3D assets + preload audio in parallel so nothing decodes during first shake
  sound.preload().catch(() => {});
  await sceneManager.loadAssets((pct) => {
    ui.setLoadingText(`正在陈设案头器物…… ${pct}%`);
  });
  ui.setLoadingText('正在陈设灵签与物理案台……');
  await physics.init();
  sceneManager.incenseRitual.restoreIfActive(JIAZI_STICKS);
  ui.setLoadingText('正在预热光影与灵签……');
  await new Promise((r) => setTimeout(r, 16));
  sceneManager.warmupGpu(JIAZI_STICKS[0]);
  ui.hideLoading();

  // Periodically refresh auto day/night lighting every minute
  setInterval(() => {
    if (bridge.config.lightingMode === 'auto') {
      sceneManager.applyLightingMode('auto');
    }
  }, 60000);

  // Raycasting for tube drag, stick hover/select, and right-click macro inspect
  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let lastPtrX = 0;
  let lastPtrY = 0;
  let downPtrX = 0;
  let downPtrY = 0;
  let lastPtrTime = performance.now();
  let pointerDownOnStick = null;
  let pointerDownOnBaZi = false;
  let lastHoveredStickId = null;
  let lastHoveredBaZi = false;
  let dragMovedDist = 0;

  function updateNdc(e) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  function hitTestLandedStick() {
    raycaster.setFromCamera(pointerNdc, sceneManager.camera);
    const landedMeshes = [];
    for (const s of physics.sticks) {
      if (s.state !== 'landed' || !s.mesh || !s.mesh.visible) continue;
      for (const child of s.mesh.children) {
        if (child.isMesh) landedMeshes.push(child);
      }
    }
    if (landedMeshes.length === 0) return null;
    const hits = raycaster.intersectObjects(landedMeshes, false);
    if (hits.length === 0) return null;
    const hitObj = hits[0].object;
    return hitObj.userData && hitObj.userData.stickId ? hitObj.userData.stickId : null;
  }

  function hitTestTube() {
    raycaster.setFromCamera(pointerNdc, sceneManager.camera);
    return sceneManager.isPointerOverTube(raycaster);
  }

  function hitTestBaZi() {
    raycaster.setFromCamera(pointerNdc, sceneManager.camera);
    return sceneManager.isPointerOverBaZiLetter(raycaster);
  }

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    markActive();
    sound.ensureContext();
    if (isLocked || ui.isScrollOpen()) return;

    updateNdc(e);
    lastPtrX = e.clientX;
    lastPtrY = e.clientY;
    downPtrX = e.clientX;
    downPtrY = e.clientY;
    lastPtrTime = performance.now();
    dragMovedDist = 0;

    // Right-click hold on a landed stick triggers macro close-up inspection
    if (e.button === 2) {
      const sid = hitTestLandedStick();
      if (sid) {
        const pos = physics.getStickWorldPosition(sid);
        if (pos) {
          inspectingStickId = sid;
          sceneManager.setCameraPreset('inspect', pos);
        }
      }
      return;
    }

    if (e.button !== 0) return;

    if (activeCameraView === 'bazi') {
      if (ui.isBaZiNumpadOpen()) {
        ui.closeBaZiNumpad();
      }
      const activeEl = document.activeElement;
      if (activeEl && activeEl.classList && activeEl.classList.contains('bazi-input')) {
        ui.blurBaZiInputs();
        ui.resetViewportAfterInput();
        return;
      }
      const baziState = sceneManager.baZiLetter.getState();
      if (baziState === 'converting' || baziState === 'writing') {
        sceneManager.baZiLetter.fastForward();
      }
      return;
    }

    const hitStickId = hitTestLandedStick();
    if (hitStickId) {
      pointerDownOnStick = hitStickId;
      return;
    }

    if (hitTestBaZi()) {
      pointerDownOnBaZi = true;
      return;
    }

    // Ignore drags starting strictly inside the left desktop icon safe area
    const safePx = (bridge.config.safeLeftPct / 100) * window.innerWidth;
    if (e.clientX < safePx) return;

    if (hitTestTube() || lastState.droppedCount < 3) {
      if (physics.startDrag()) {
        applyCameraView('idle');
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    markActive();
    if (ui.isScrollOpen()) {
      ui.hideStickTooltip();
      return;
    }
    updateNdc(e);

    if (physics.dragging) {
      markActive();
      const now = performance.now();
      const moveDt = Math.max(0.008, Math.min(0.06, (now - lastPtrTime) / 1000));
      const dx = (e.clientX - lastPtrX) / window.innerWidth;
      const dy = (e.clientY - lastPtrY) / window.innerHeight;
      dragMovedDist += Math.hypot(e.clientX - lastPtrX, e.clientY - lastPtrY);
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      lastPtrTime = now;
      physics.moveDrag(dx, dy, moveDt);
      ui.hideStickTooltip();
      return;
    }

    if (isLocked) {
      canvas.style.cursor = 'default';
      ui.hideStickTooltip();
      sceneManager.baZiLetter.setHovered(false);
      return;
    }

    if (activeCameraView === 'bazi') {
      sceneManager.baZiLetter.setHovered(false);
      ui.hideStickTooltip();
      canvas.style.cursor = 'default';
      return;
    }

    const sid = hitTestLandedStick();
    if (sid && sid !== lastHoveredStickId) {
      sound.playPick(0.22, 0.28);
    }
    lastHoveredStickId = sid;
    physics.setHoveredStick(sid);
    if (sid) {
      sceneManager.baZiLetter.setHovered(false);
      lastHoveredBaZi = false;
      const data = JIAZI_STICKS.find((d) => d.id === sid);
      ui.showStickTooltip(data, e.clientX, e.clientY);
      canvas.style.cursor = lastState.needsManualPick ? 'pointer' : 'default';
    } else if (hitTestBaZi()) {
      if (!lastHoveredBaZi) sound.playPick(0.35, 0.24);
      lastHoveredBaZi = true;
      sceneManager.baZiLetter.setHovered(true);
      ui.showBaZiTooltip(e.clientX, e.clientY);
      canvas.style.cursor = 'pointer';
    } else {
      lastHoveredBaZi = false;
      sceneManager.baZiLetter.setHovered(false);
      ui.hideStickTooltip();
      canvas.style.cursor = hitTestTube() ? 'grab' : 'default';
    }
  });

  function onPointerUp(e) {
    updateNdc(e);
    if (inspectingStickId) {
      inspectingStickId = null;
      sceneManager.setCameraPreset(activeCameraView);
    }

    const clickDist = Math.hypot(e.clientX - downPtrX, e.clientY - downPtrY);
    if (pointerDownOnStick && clickDist < 12 && hitTestLandedStick() === pointerDownOnStick) {
      physics.toggleSelectStick(pointerDownOnStick);
    }
    pointerDownOnStick = null;

    if (pointerDownOnBaZi && clickDist < 12 && hitTestBaZi()) {
      sound.playPaperFlip();
      applyCameraView('bazi');
    }
    pointerDownOnBaZi = false;

    if (physics.dragging) {
      physics.endDrag();
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      canvas.style.cursor = 'default';
    }
  }

  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', () => ui.hideStickTooltip());

  window.addEventListener('resize', () => {
    sceneManager.resize();
    ui.updateViewportScale();
    markActive();
  });

  if (window.visualViewport) {
    const syncVisualViewport = () => {
      const activeEl = document.activeElement;
      if (activeEl && activeEl.classList && activeEl.classList.contains('bazi-input')) return;
      window.scrollTo(0, 0);
      sceneManager.resize();
      ui.updateViewportScale();
      markActive();
    };
    window.visualViewport.addEventListener('resize', syncVisualViewport);
    window.visualViewport.addEventListener('scroll', syncVisualViewport);
  }

  // Main render loop honoring Wallpaper Engine FPS limit, pause state, and gentle idle power-save
  function animate(now) {
    requestAnimationFrame(animate);
    if (bridge.config.isPaused) return;

    const idleMs = now - lastActiveTime;
    const isIdle = bridge.config.idlePowerSave && !physics.dragging && lastState.phase !== 'shaking' && lastState.phase !== 'dropping' && lastState.phase !== 'returning' && idleMs > 15000;
    const targetFps = isIdle ? Math.min(bridge.config.targetFps, 30) : bridge.config.targetFps;
    const minInterval = 1000 / Math.max(10, targetFps);
    const elapsed = now - lastFrameTime;

    if (elapsed < minInterval) return;
    lastFrameTime = now - (elapsed % minInterval);
    const dt = Math.min(0.05, elapsed / 1000);

    physics.step(dt);
    sceneManager.update(dt);
    sceneManager.render();

    if (activeCameraView === 'bazi') {
      const framing = sceneManager.baZiLetter.getCameraFraming();
      const settled = sceneManager.curCamPos.distanceTo(framing.pos) < 0.032;
      ui.syncBaZiOverlay(
        sceneManager.baZiLetter.getOverlayLayout(sceneManager.camera, canvas),
        settled && !ui.isScrollOpen()
      );
    } else {
      ui.syncBaZiOverlay(null, false);
    }
  }

  requestAnimationFrame(animate);
}

bootstrap().catch((err) => {
  console.error('[QianTong init error]', err && err.name, err && err.message, err && err.stack);
  const el = document.getElementById('loading-screen');
  if (el) {
    el.innerHTML = `<div class="loading-inner"><div class="loading-seal">误</div><div class="loading-text">场景加载失败：${err && err.name ? err.name + ' - ' + (err.message || '') : '请通过本地服务打开预览网页。'}</div></div>`;
  }
});
