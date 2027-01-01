/**
 * Photorealistic Light-Wood Bamboo Stick Texture Factory (v5).
 * Features:
 *   - Real scanned Poly Haven `bamboo_veneer` photo strip (./textures/bamboo_stick_diff.jpg)
 *   - Bold, classic cinnabar RED TAIL BAR across the top 13% square flat tail
 *     (subtle wood grain bleed-through + delicate antique gold divider hairline)
 *   - Clean pale-wood triangle tip at bottom (v=1 -> bottom 15%)
 *   - flipY=false for exact glTF UV alignment.
 */

function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export class StickTextureFactory {
  constructor(THREE) {
    this.THREE = THREE;
    this.cache = new Map();
    this.plainTex = null;
    this.baseImg = null;
    this.sharedNormalMap = null;
    this.sharedRoughnessMap = null;
    this.sharedRedTailMap = null;
  }

  async loadBaseBambooImage(url = './textures/bamboo_stick_diff.webp') {
    const texLoader = new this.THREE.TextureLoader();
    const loadTex = (path, isColor = false) =>
      new Promise((resolve) => {
        texLoader.load(
          path,
          (t) => {
            t.flipY = false;
            t.anisotropy = 8;
            t.colorSpace = isColor ? this.THREE.SRGBColorSpace : this.THREE.NoColorSpace;
            t.wrapS = this.THREE.RepeatWrapping;
            t.wrapT = this.THREE.RepeatWrapping;
            t.needsUpdate = true;
            resolve(t);
          },
          undefined,
          () => resolve(null)
        );
      });

    const imgPromise = this.baseImg
      ? Promise.resolve(this.baseImg)
      : new Promise((resolve) => {
          const img = new Image();
          img.onload = () => {
            this.baseImg = img;
            resolve(img);
          };
          img.onerror = () => resolve(null);
          img.src = url;
        });

    const [img, nMap, rMap, rtMap] = await Promise.all([
      imgPromise,
      this.sharedNormalMap ? Promise.resolve(this.sharedNormalMap) : loadTex('./textures/bamboo_stick_normal.webp', false),
      this.sharedRoughnessMap ? Promise.resolve(this.sharedRoughnessMap) : loadTex('./textures/bamboo_stick_rough.webp', false),
      this.sharedRedTailMap ? Promise.resolve(this.sharedRedTailMap) : loadTex('./textures/bamboo_redtail_diff.webp', true)
    ]);
    this.sharedNormalMap = nMap;
    this.sharedRoughnessMap = rMap;
    this.sharedRedTailMap = rtMap;
    return img;
  }

  getSharedPBRMaps() {
    return {
      normalMap: this.sharedNormalMap,
      roughnessMap: this.sharedRoughnessMap,
      redTailMap: this.sharedRedTailMap
    };
  }

  _drawLightBambooBase(ctx, w, h, rng) {
    if (this.baseImg && this.baseImg.naturalWidth > 0) {
      const iw = this.baseImg.naturalWidth;
      const ih = this.baseImg.naturalHeight;
      const cropW = Math.min(iw, Math.round(iw * 0.42));
      const sx = Math.floor(rng() * Math.max(1, iw - cropW));
      ctx.drawImage(this.baseImg, sx, 0, cropW, ih, 0, 0, w, h);

      const shade = (rng() - 0.5) * 0.08;
      if (shade > 0) {
        ctx.fillStyle = `rgba(255, 245, 224, ${shade})`;
      } else {
        ctx.fillStyle = `rgba(92, 68, 42, ${-shade})`;
      }
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0.0, '#cdb388');
      grad.addColorStop(0.5, '#e0cb9f');
      grad.addColorStop(1.0, '#c6aa7d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // Natural bold longitudinal bamboo vascular fibers (竹丝) & micro age speckles
    ctx.save();
    const fiberCount = Math.max(36, Math.round(w * 0.34));
    for (let i = 0; i < fiberCount; i++) {
      const fx = rng() * w;
      const alpha = 0.08 + rng() * 0.10;
      ctx.fillStyle = rng() > 0.32 ? `rgba(82, 52, 24, ${alpha})` : `rgba(238, 220, 182, ${alpha * 0.75})`;
      ctx.fillRect(fx, 0, rng() > 0.7 ? 1.8 : 1.0, h);
    }
    // 1-2 subtle horizontal natural bamboo internode shadow rings (竹节痕)
    for (let ni = 0; ni < 2; ni++) {
      const ny = Math.round(h * (0.28 + ni * 0.36 + (rng() - 0.5) * 0.06));
      const ng = ctx.createLinearGradient(0, ny - 12, 0, ny + 12);
      ng.addColorStop(0.0, 'rgba(78, 48, 20, 0)');
      ng.addColorStop(0.45, 'rgba(68, 40, 16, 0.22)');
      ng.addColorStop(0.55, 'rgba(225, 198, 148, 0.10)');
      ng.addColorStop(1.0, 'rgba(78, 48, 20, 0)');
      ctx.fillStyle = ng;
      ctx.fillRect(0, ny - 12, w, 24);
    }
    ctx.restore();

    // Hand-rubbed beveled edge vignette for dimensional roundness
    const edgeL = ctx.createLinearGradient(0, 0, w * 0.18, 0);
    edgeL.addColorStop(0, 'rgba(56,34,16,0.34)');
    edgeL.addColorStop(1, 'rgba(56,34,16,0)');
    ctx.fillStyle = edgeL;
    ctx.fillRect(0, 0, w * 0.18, h);

    const edgeR = ctx.createLinearGradient(w * 0.82, 0, w, 0);
    edgeR.addColorStop(0, 'rgba(56,34,16,0)');
    edgeR.addColorStop(1, 'rgba(56,34,16,0.34)');
    ctx.fillStyle = edgeR;
    ctx.fillRect(w * 0.82, 0, w * 0.18, h);

    // Rich hand-dipped mineral cinnabar LACQUER TAIL BAR across top 13% square tail
    // Translucent blend lets genuine bamboo wood grain show underneath!
    const tailH = Math.round(h * 0.13);
    ctx.save();
    ctx.globalAlpha = 0.88;
    const redGrad = ctx.createLinearGradient(0, 0, 0, tailH);
    redGrad.addColorStop(0.0, '#5a1009');
    redGrad.addColorStop(0.45, '#841b12');
    redGrad.addColorStop(0.92, '#6d150e');
    redGrad.addColorStop(1.0, '#4c0d08');
    ctx.fillStyle = redGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(w, 0);
    ctx.lineTo(w, tailH);
    // Subtle organic brush-dipped lower contour
    ctx.quadraticCurveTo(w * 0.5, tailH + (rng() > 0.5 ? 4 : -2), 0, tailH);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Subtle brushed-gold dividing trim line right beneath the cinnabar tail
    const goldH = Math.max(4, Math.round(h * 0.004));
    const darkH = Math.max(2, Math.round(h * 0.002));
    ctx.fillStyle = 'rgba(208, 174, 110, 0.88)';
    ctx.fillRect(0, tailH, w, goldH);
    ctx.fillStyle = 'rgba(42, 18, 10, 0.52)';
    ctx.fillRect(0, tailH + goldH, w, darkH);

    return tailH;
  }

  getPlainBambooTexture() {
    if (this.plainTex) return this.plainTex;
    const w = 256;
    const h = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    this._drawLightBambooBase(ctx, w, h, seededRandom(777));

    const tex = new this.THREE.CanvasTexture(canvas);
    tex.colorSpace = this.THREE.SRGBColorSpace;
    tex.flipY = false;
    tex.needsUpdate = true;
    this.plainTex = tex;
    return tex;
  }

  getTextures(stickData) {
    if (this.cache.has(stickData.id)) {
      return this.cache.get(stickData.id);
    }

    const w = 256;
    const h = 2048;
    const rng = seededRandom(stickData.id * 97 + 13);

    // Physical UV ratio (0.255 / 0.0152 = 16.7763) * sin(60deg) foreshortening (0.8660) = 14.529
    // Scale Y accurately for undistorted carved glyphs in the 60° overhead reading view
    const textScaleY = (h / w) / ((0.255 / 0.0152) * Math.sin(Math.PI / 3));

    const colCanvas = document.createElement('canvas');
    colCanvas.width = w;
    colCanvas.height = h;
    const ctx = colCanvas.getContext('2d');
    const tailH = this._drawLightBambooBase(ctx, w, h, rng);

    // Clean engraved border strictly between thick red tail bar (13%) and bottom triangle shoulder (85.9%)
    const frameTop = tailH + 46;
    const frameH = Math.round(h * 0.665);
    const marginX = 20;
    ctx.fillStyle = 'rgba(84, 56, 30, 0.34)';
    ctx.fillRect(marginX, frameTop, 2, frameH);
    ctx.fillRect(w - marginX - 2, frameTop, 2, frameH);
    ctx.fillRect(marginX, frameTop, w - marginX * 2, 3);
    ctx.fillRect(marginX, frameTop + frameH - 3, w - marginX * 2, 3);

    // Bump canvas at half-resolution (128x1024 -> 4x faster paint/upload/mipmap) scaled cleanly to logical (256, 2048)
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w / 2;
    bumpCanvas.height = h / 2;
    const bctx = bumpCanvas.getContext('2d');
    bctx.scale(0.5, 0.5);
    bctx.fillStyle = '#cfcfcf';
    bctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 64; i++) {
      const gx = rng() * w;
      bctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(90,90,90,0.18)';
      bctx.fillRect(gx, 0, 1.4, h);
    }

    const drawCarvedText = (text, x, y, font, fill = '#22150e') => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1, textScaleY);
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = fill;
      ctx.fillText(text, 0, 0);
      ctx.restore();

      bctx.save();
      bctx.translate(x, y);
      bctx.scale(1, textScaleY);
      bctx.font = font;
      bctx.textAlign = 'center';
      bctx.textBaseline = 'middle';
      bctx.fillStyle = '#383838';
      bctx.fillText(text, 0, 0);
      bctx.restore();
    };

    const serifFont = '"STKaiti","KaiTi","BiauKai","FangSong","STSong","SimSun",serif';

    const labelStep = 54;
    const trigramH = 92;
    const ganzhiStep = 112;
    const hexStep = 72;
    const elementY = frameTop + frameH - 54;

    // Distribute vertical spacing smoothly inside [frameTop + 56, elementY - 56]
    const totalBodyH =
      stickData.label.length * labelStep +
      trigramH +
      ganzhiStep * 2 +
      stickData.hexagram.length * hexStep +
      180;
    const availH = (elementY - 56) - (frameTop + 56);
    const extraGap = Math.max(0, (availH - totalBodyH) / 5);

    let cy = frameTop + 60 + extraGap * 0.6;
    for (const ch of stickData.label) {
      drawCarvedText(ch, w / 2, cy, `600 62px ${serifFont}`, '#6e1710');
      cy += labelStep;
    }

    cy += 24 + extraGap;
    drawCarvedText(stickData.trigramSymbol, w / 2, cy + trigramH * 0.35, `400 104px "Segoe UI Symbol","SimSun",serif`, '#1e1209');
    cy += trigramH + 14;

    ctx.fillStyle = 'rgba(118, 34, 24, 0.48)';
    ctx.fillRect(46, cy, w - 92, 3);
    cy += 64 + extraGap * 0.8;

    for (const ch of stickData.ganzhi) {
      drawCarvedText(ch, w / 2, cy, `700 128px ${serifFont}`, '#160b05');
      cy += ganzhiStep;
    }

    cy += 10 + extraGap * 0.5;
    ctx.fillStyle = 'rgba(118, 34, 24, 0.48)';
    ctx.fillRect(46, cy, w - 92, 3);
    cy += 58 + extraGap * 0.8;

    for (const ch of stickData.hexagram) {
      drawCarvedText(ch, w / 2, cy, `600 84px ${serifFont}`, '#1e1209');
      cy += hexStep;
    }

    drawCarvedText(`${stickData.element}`, w / 2, elementY, `600 62px ${serifFont}`, '#6e1710');

    const map = new this.THREE.CanvasTexture(colCanvas);
    map.colorSpace = this.THREE.SRGBColorSpace;
    map.flipY = false;
    map.anisotropy = 8;
    map.needsUpdate = true;

    const bumpMap = new this.THREE.CanvasTexture(bumpCanvas);
    bumpMap.flipY = false;
    bumpMap.anisotropy = 4;
    bumpMap.needsUpdate = true;

    const res = { map, bumpMap };
    this.cache.set(stickData.id, res);
    return res;
  }

  dispose() {
    if (this.plainTex) this.plainTex.dispose();
    if (this.sharedNormalMap) this.sharedNormalMap.dispose();
    if (this.sharedRoughnessMap) this.sharedRoughnessMap.dispose();
    if (this.sharedRedTailMap) this.sharedRedTailMap.dispose();
    for (const { map, bumpMap } of this.cache.values()) {
      map.dispose();
      bumpMap.dispose();
    }
    this.cache.clear();
  }
}
