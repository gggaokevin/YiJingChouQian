/**
 * Live 3D canvas displays inside the Ancient Chinese Study scene:
 *   1. WindowSkyPlane: flat painterly exterior sun/moon sky synced to real time (or lightingMode).
 *   2. Censer_LEDScreen: recessed warm amber-gold digital clock HH:MM:SS embedded in the bronze censer.
 *   3. Paperweight_DateScreen: front rosewood paperweight showing Solar + Ganzhi Lunar dates.
 */

import { getLunarDateParts } from '../data/ganzhiClock.js';

function lerpColor(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k)
  ];
}

function rgb(c) {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export class StudyDisplays {
  constructor(THREE) {
    this.THREE = THREE;
    this.lightingMode = 'auto';

    // Sky canvas
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.width = 512;
    this.skyCanvas.height = 256;
    this.skyCtx = this.skyCanvas.getContext('2d');
    this.skyTex = new THREE.CanvasTexture(this.skyCanvas);
    this.skyTex.colorSpace = THREE.SRGBColorSpace;
    this.skyTex.flipY = false;

    // LED clock canvas (sharper 384x152 for crisp enlarged amber digits)
    this.ledCanvas = document.createElement('canvas');
    this.ledCanvas.width = 384;
    this.ledCanvas.height = 152;
    this.ledCtx = this.ledCanvas.getContext('2d');
    this.ledTex = new THREE.CanvasTexture(this.ledCanvas);
    this.ledTex.colorSpace = THREE.SRGBColorSpace;
    this.ledTex.flipY = false;

    // Paperweight date canvas
    this.dateCanvas = document.createElement('canvas');
    this.dateCanvas.width = 640;
    this.dateCanvas.height = 160;
    this.dateCtx = this.dateCanvas.getContext('2d');
    this.dateTex = new THREE.CanvasTexture(this.dateCanvas);
    this.dateTex.colorSpace = THREE.SRGBColorSpace;
    this.dateTex.flipY = false;

    this.lastSec = -1;
    this.lastMin = -1;
    this.lastSkyAt = -999;
    this.elapsed = 0;
  }

  bindToEnvironment(envScene) {
    const { THREE } = this;
    envScene.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.name === 'WindowSkyPlane') {
        obj.material = new THREE.MeshBasicMaterial({
          map: this.skyTex,
          toneMapped: false
        });
        obj.castShadow = false;
        obj.receiveShadow = false;
      } else if (obj.name === 'Censer_LEDScreen') {
        obj.material = new THREE.MeshStandardMaterial({
          map: this.ledTex,
          emissive: new THREE.Color('#ffbe5c'),
          emissiveMap: this.ledTex,
          emissiveIntensity: 1.45,
          roughness: 0.22,
          metalness: 0.1
        });
        obj.castShadow = false;
        obj.receiveShadow = false;
      } else if (obj.name === 'Paperweight_DateScreen') {
        // Lift & tilt slightly steeper toward the 10° camera so BOTH solar & Ganzhi lunar lines stay 100% unclipped
        obj.position.y += 0.0085;
        obj.position.z += 0.0085;
        obj.rotation.x += 0.24;
        obj.material = new THREE.MeshStandardMaterial({
          map: this.dateTex,
          emissive: new THREE.Color('#7a5b32'),
          emissiveMap: this.dateTex,
          emissiveIntensity: 0.26,
          roughness: 0.50,
          metalness: 0.08
        });
        obj.castShadow = false;
        obj.receiveShadow = true;
      }
    });

    this._renderSky(true);
    this._renderLED(new Date());
    this._renderDate(new Date());
  }

  setLightingMode(mode) {
    this.lightingMode = mode || 'auto';
    this._renderSky(true);
  }

  _getEffectiveHour(now) {
    if (this.lightingMode === 'day') return 10.5;
    if (this.lightingMode === 'night') return 22.5;
    return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
  }

  _renderSky(force = false) {
    if (!force && this.elapsed - this.lastSkyAt < 15) return;
    this.lastSkyAt = this.elapsed;

    const now = new Date();
    const hour = this._getEffectiveHour(now);
    const ctx = this.skyCtx;
    const w = this.skyCanvas.width;
    const h = this.skyCanvas.height;

    // Smooth day/dawn/dusk/night sky gradient
    const isDay = hour >= 6 && hour < 18.5;
    let topCol, botCol;
    if (hour >= 5.5 && hour < 8.0) {
      const t = (hour - 5.5) / 2.5;
      topCol = lerpColor([28, 38, 68], [108, 152, 206], t);
      botCol = lerpColor([228, 154, 108], [242, 224, 194], t);
    } else if (hour >= 8.0 && hour < 16.5) {
      topCol = [104, 148, 204];
      botCol = [232, 224, 206];
    } else if (hour >= 16.5 && hour < 19.2) {
      const t = (hour - 16.5) / 2.7;
      topCol = lerpColor([104, 148, 204], [24, 32, 62], t);
      botCol = lerpColor([236, 152, 92], [58, 52, 74], t);
    } else {
      topCol = [16, 22, 46];
      botCol = [40, 48, 76];
    }

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, rgb(topCol));
    grad.addColorStop(0.75, rgb(botCol));
    grad.addColorStop(1, rgb(lerpColor(botCol, [30, 26, 24], 0.25)));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Stars at night / twilight
    if (!isDay || hour < 6.8 || hour > 17.8) {
      const starAlpha = isDay ? 0.28 : 0.85;
      ctx.fillStyle = `rgba(255, 248, 222, ${starAlpha})`;
      for (let i = 0; i < 34; i++) {
        const sx = ((i * 137 + 41) % (w - 40)) + 20;
        const sy = ((i * 73 + 19) % 130) + 12;
        const sr = (i % 5 === 0) ? 2.0 : 1.1;
        ctx.beginPath();
        ctx.arc(sx, sy, sr, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Moving Sun (6:00 -> 18:30) or Moon (18:30 -> 6:00)
    if (isDay) {
      const p = (hour - 6) / 12.5;
      const sx = 68 + p * (w - 136);
      const sy = 152 - Math.sin(p * Math.PI) * 108;
      const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 62);
      halo.addColorStop(0, 'rgba(255, 248, 210, 0.95)');
      halo.addColorStop(0.35, 'rgba(255, 214, 134, 0.45)');
      halo.addColorStop(1, 'rgba(255, 198, 110, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, 62, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#fff5cf';
      ctx.beginPath();
      ctx.arc(sx, sy, 22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const p = hour >= 18.5 ? (hour - 18.5) / 11.5 : (hour + 5.5) / 11.5;
      const mx = 74 + p * (w - 148);
      const my = 148 - Math.sin(p * Math.PI) * 98;
      const mhalo = ctx.createRadialGradient(mx, my, 6, mx, my, 50);
      mhalo.addColorStop(0, 'rgba(244, 238, 208, 0.85)');
      mhalo.addColorStop(0.45, 'rgba(196, 210, 238, 0.25)');
      mhalo.addColorStop(1, 'rgba(196, 210, 238, 0)');
      ctx.fillStyle = mhalo;
      ctx.beginPath();
      ctx.arc(mx, my, 50, 0, Math.PI * 2);
      ctx.fill();

      // Crescent moon
      ctx.fillStyle = '#f6efd2';
      ctx.beginPath();
      ctx.arc(mx, my, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rgb(lerpColor(topCol, botCol, 0.35));
      ctx.beginPath();
      ctx.arc(mx + 7, my - 4, 15, 0, Math.PI * 2);
      ctx.fill();
    }

    // Soft drifting painterly clouds
    const drift = (this.elapsed * 2.2) % (w + 180);
    ctx.fillStyle = isDay ? 'rgba(255, 250, 238, 0.38)' : 'rgba(165, 178, 208, 0.14)';
    for (const [bx, by, rw, rh] of [[90, 96, 56, 14], [320, 74, 68, 16], [460, 128, 48, 12]]) {
      const cx = ((bx + drift) % (w + 160)) - 80;
      ctx.beginPath();
      ctx.ellipse(cx, by, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Layered distant Chinese ink-wash hills
    ctx.fillStyle = isDay ? 'rgba(116, 128, 134, 0.55)' : 'rgba(22, 28, 42, 0.72)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, 186);
    ctx.quadraticCurveTo(96, 148, 186, 178);
    ctx.quadraticCurveTo(286, 134, 376, 174);
    ctx.quadraticCurveTo(448, 146, w, 172);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = isDay ? 'rgba(72, 82, 80, 0.78)' : 'rgba(12, 16, 26, 0.90)';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, 210);
    ctx.quadraticCurveTo(120, 176, 240, 206);
    ctx.quadraticCurveTo(360, 172, w, 202);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();

    this.skyTex.needsUpdate = true;
  }

  _renderLED(now) {
    const ctx = this.ledCtx;
    const w = this.ledCanvas.width;
    const h = this.ledCanvas.height;

    ctx.fillStyle = '#080604';
    ctx.fillRect(0, 0, w, h);

    // Subtle dark amber glass inset frame
    ctx.strokeStyle = 'rgba(226, 166, 78, 0.34)';
    ctx.lineWidth = 4;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    const ss = String(now.getSeconds()).padStart(2, '0');
    const colon = now.getSeconds() % 2 === 0 ? ':' : ' ';

    ctx.save();
    ctx.font = '700 96px "Consolas", "Courier New", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 174, 58, 0.92)';
    ctx.shadowBlur = 16;
    ctx.fillStyle = '#ffd988';
    ctx.fillText(`${hh}${colon}${mm}`, w * 0.40, h * 0.52);

    ctx.font = '700 56px "Consolas", "Courier New", monospace';
    ctx.fillStyle = '#ebb258';
    ctx.fillText(ss, w * 0.85, h * 0.58);
    ctx.restore();

    // Subtle vintage LED horizontal scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    this.ledTex.needsUpdate = true;
  }

  _renderDate(now) {
    const ctx = this.dateCtx;
    const w = this.dateCanvas.width;
    const h = this.dateCanvas.height;
    const info = getLunarDateParts(now);

    // Deep antique rosewood background
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#2e1b11');
    g.addColorStop(0.5, '#24140c');
    g.addColorStop(1, '#1a0e08');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Fine brushed-gold inset frame
    ctx.strokeStyle = 'rgba(210, 172, 102, 0.72)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = 'rgba(210, 172, 102, 0.30)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Line 1: Solar date + weekday
    ctx.font = '600 40px "Microsoft YaHei", "PingFang SC", sans-serif';
    ctx.fillStyle = '#f3dfae';
    ctx.fillText(info.solar, w * 0.5, h * 0.34);

    // Line 2: Ganzhi Lunar date + classic lunar month/day
    const lunarLine = info.lunarDayLabel
      ? `${info.lunarGanzhi} · ${info.lunarDayLabel}`
      : info.lunarGanzhi;
    ctx.font = '600 32px "STKaiti", "KaiTi", "SimSun", serif';
    ctx.fillStyle = '#e0be78';
    ctx.fillText(lunarLine, w * 0.5, h * 0.71);

    this.dateTex.needsUpdate = true;
  }

  update(dt) {
    this.elapsed += dt;
    const now = new Date();
    const sec = now.getSeconds();
    const min = now.getMinutes();

    if (sec !== this.lastSec) {
      this.lastSec = sec;
      this._renderLED(now);
    }
    if (min !== this.lastMin) {
      this.lastMin = min;
      this._renderDate(now);
    }
    this._renderSky(false);
  }

  dispose() {
    this.skyTex.dispose();
    this.ledTex.dispose();
    this.dateTex.dispose();
  }
}
