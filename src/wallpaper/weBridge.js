/**
 * Wallpaper Engine Web Wallpaper bridge.
 * Follows official Wallpaper Engine docs for window.wallpaperPropertyListener:
 *   - applyUserProperties(properties)
 *   - applyGeneralProperties(properties) -> fps
 *   - setPaused(isPaused)
 * Gracefully falls back to defaults in regular browsers.
 */

export const DEFAULT_CONFIG = {
  safeLeftPct: 25,
  lightingMode: 'auto', // 'auto' | 'day' | 'night'
  masterVolume: 78,
  enableSmoke: true,
  idlePowerSave: true,
  abnormalRate: 20, // % chance of drawing too few (1-2) or too many (4-5)
  enableJiaobei: false,
  targetFps: 60,
  isPaused: false
};

export function createWallpaperBridge(initialOverrides = {}) {
  const config = { ...DEFAULT_CONFIG, ...initialOverrides };
  const listeners = new Set();
  const isWallpaperEngine = typeof window.wallpaperPropertyListener !== 'undefined' ||
    navigator.userAgent.includes('WallpaperEngine') ||
    typeof window.wallpaperRequestRandomFileForProperty === 'function';

  function emit(changedKeys) {
    listeners.forEach((fn) => {
      try {
        fn(config, changedKeys);
      } catch (err) {
        console.error('[WE Bridge listener error]', err);
      }
    });
  }

  function applyUserProperties(properties) {
    if (!properties) return;
    const changed = [];

    if (properties.safe_left_pct && typeof properties.safe_left_pct.value === 'number') {
      config.safeLeftPct = Math.max(0, Math.min(40, properties.safe_left_pct.value));
      changed.push('safeLeftPct');
    }
    if (properties.lighting_mode && typeof properties.lighting_mode.value === 'string') {
      config.lightingMode = properties.lighting_mode.value;
      changed.push('lightingMode');
    }
    if (properties.master_volume && typeof properties.master_volume.value === 'number') {
      config.masterVolume = Math.max(0, Math.min(100, properties.master_volume.value));
      changed.push('masterVolume');
    }
    if (properties.enable_smoke && typeof properties.enable_smoke.value === 'boolean') {
      config.enableSmoke = properties.enable_smoke.value;
      changed.push('enableSmoke');
    }
    if (properties.idle_power_save && typeof properties.idle_power_save.value === 'boolean') {
      config.idlePowerSave = properties.idle_power_save.value;
      changed.push('idlePowerSave');
    }
    if (properties.abnormal_rate && typeof properties.abnormal_rate.value === 'number') {
      config.abnormalRate = Math.max(0, Math.min(40, properties.abnormal_rate.value));
      changed.push('abnormalRate');
    }
    if (properties.enable_jiaobei && typeof properties.enable_jiaobei.value === 'boolean') {
      config.enableJiaobei = properties.enable_jiaobei.value;
      changed.push('enableJiaobei');
    }

    if (changed.length > 0) {
      emit(changed);
    }
  }

  function applyGeneralProperties(properties) {
    if (!properties) return;
    const changed = [];
    if (typeof properties.fps === 'number' && properties.fps > 0) {
      config.targetFps = Math.max(10, Math.min(240, properties.fps));
      changed.push('targetFps');
    }
    if (changed.length > 0) {
      emit(changed);
    }
  }

  function setPaused(paused) {
    const next = Boolean(paused);
    if (config.isPaused !== next) {
      config.isPaused = next;
      emit(['isPaused']);
    }
  }

  // Register global listener immediately per official WE documentation
  window.wallpaperPropertyListener = {
    applyUserProperties,
    applyGeneralProperties,
    setPaused
  };

  return {
    config,
    isWallpaperEngine,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    updateLocal(partial) {
      const changed = [];
      for (const [k, v] of Object.entries(partial)) {
        if (k in config && config[k] !== v) {
          config[k] = v;
          changed.push(k);
        }
      }
      if (changed.length > 0) emit(changed);
    }
  };
}
