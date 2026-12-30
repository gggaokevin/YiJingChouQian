/**
 * 3D Aged Antique Xuan Letter Paper for「生辰八字」divination (V2).
 *   - Placed cleanly on the right side of the scholar desk, clear of LinenMat/Censer/Paperweight.
 *   - Traditional vertical writing (top-to-bottom, right-to-left) with 朱丝栏 rulings & aged patina.
 *   - Golden-ink dashed particle aura invites user click; hides cleanly inside close-up `bazi` view.
 *   - 4-stage interactive state machine:
 *       'prompt' -> 'converting' (Arabic digits morph to Chinese) -> 'writing' (char-by-char brush)
 *       -> 'stamping' (vermilion seal「知命顺遂」drops) -> 'done'.
 */

const PAPER_W = 0.196;
const PAPER_H = 0.150;
const PAPER_POS = { x: 0.405, y: 0.0022, z: -0.165 };

const CW = 2048;
const CH = 1568;

// Layout grid inside the 2048x1568 canvas (10 spacious vertical columns, indexed right -> left: 0..9)
const MARGIN_X = 86;
const FRAME_TOP = 184;
const FRAME_BOT = 1488;
const COL_COUNT = 10;
const FRAME_W = CW - MARGIN_X * 2;
const COL_W = FRAME_W / COL_COUNT;
const TEXT_TOP = FRAME_TOP + 52;
const TEXT_BOT = FRAME_BOT - 42;

function colCenterX(colIdxFromRight) {
  return CW - MARGIN_X - COL_W * (colIdxFromRight + 0.5);
}

// Blank slot geometry in canvas pixels (used for BOTH canvas drawing AND 3D->screen overlay projection!)
const BLANK_RECTS_PX = {
  year:  { cx: colCenterX(1), y0: TEXT_TOP + 150, y1: TEXT_TOP + 432, w: 112 },
  month: { cx: colCenterX(1), y0: TEXT_TOP + 526, y1: TEXT_TOP + 706, w: 112 },
  day:   { cx: colCenterX(2), y0: TEXT_TOP + 42,  y1: TEXT_TOP + 222, w: 112 },
  hour:  { cx: colCenterX(2), y0: TEXT_TOP + 318, y1: TEXT_TOP + 498, w: 112 }
};

const GENDER_SLOT_PX = { cx: colCenterX(2), y0: TEXT_TOP + 610, y1: TEXT_TOP + 820, w: 112 };
const SUBMIT_SLOT_PX = { cx: colCenterX(0), y0: TEXT_BOT - 360, y1: TEXT_BOT - 12,  w: 118 };

function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createPaperFiberMaps(THREE) {
  const size = 512;
  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc'; // matte ~0.86 roughness
  rCtx.fillRect(0, 0, size, size);

  const rand = seededRandom(88421);
  // Subtle laid-paper horizontal ribs (竹帘纹)
  for (let y = 0; y < size; y += 6) {
    const shade = 118 + Math.floor(rand() * 20);
    bCtx.fillStyle = `rgb(${shade},${shade},${shade})`;
    bCtx.fillRect(0, y, size, 2);
  }
  // Organic mulberry cellulose fibers
  for (let i = 0; i < 620; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 8 + rand() * 34;
    const ang = rand() * Math.PI * 2;
    const bright = rand() > 0.5 ? 168 : 96;
    bCtx.strokeStyle = `rgba(${bright},${bright},${bright},0.28)`;
    bCtx.lineWidth = 0.8 + rand() * 1.1;
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    bCtx.stroke();

    const rv = 205 + Math.floor(rand() * 40);
    rCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.22)`;
    rCtx.lineWidth = 1;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    rCtx.stroke();
  }

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(2, 1.5);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 1.5);

  return { bumpMap, roughnessMap };
}

export class BaZiLetter {
  constructor(THREE, renderer) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.group.position.set(PAPER_POS.x, PAPER_POS.y, PAPER_POS.z);

    this.state = 'prompt'; // 'prompt' | 'converting' | 'writing' | 'stamping' | 'done'
    this.stateTime = 0;
    this.hovered = false;
    this.inFocus = false;
    this.flipped = false;
    this.flipT = 0;
    this.sound = null;
    this.onStateChange = () => {};

    this.sheetPivot = new THREE.Group();
    this.group.add(this.sheetPivot);

    this.analysis = null;
    this.draftInput = { year: '', month: '', day: '', hour: '', gender: 'qian' };
    this.flatChars = [];
    this.revealedCount = 0;
    this.lastSlotSounded = -1;
    this.lastBrushSoundAt = -1;
    this.stampPlayed = false;
    this.dirty = true;
    this.lastAnimRedrawAt = 0;

    // Offscreen pre-rendered aged Xuan paper background
    this.bgCanvas = document.createElement('canvas');
    this.bgCanvas.width = CW;
    this.bgCanvas.height = CH;
    this._renderAgedBackground(this.bgCanvas.getContext('2d'));

    // Pre-rendered carved vermilion seal sprite (知命顺遂, enlarged 240x240)
    this.sealCanvas = document.createElement('canvas');
    this.sealCanvas.width = 240;
    this.sealCanvas.height = 240;
    this._renderSealSprite(this.sealCanvas.getContext('2d'));

    // Active composited canvas texture (FRONT: antique vertical calligraphy)
    this.canvas = document.createElement('canvas');
    this.canvas.width = CW;
    this.canvas.height = CH;
    this.ctx = this.canvas.getContext('2d');

    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    // Back-face aged parchment canvas texture (BACK: plain-language modern Chinese reading)
    this.backBgCanvas = document.createElement('canvas');
    this.backBgCanvas.width = CW;
    this.backBgCanvas.height = CH;
    this._renderBackBackground(this.backBgCanvas.getContext('2d'));

    this.backCanvas = document.createElement('canvas');
    this.backCanvas.width = CW;
    this.backCanvas.height = CH;
    this.backCtx = this.backCanvas.getContext('2d');

    this.backTexture = new THREE.CanvasTexture(this.backCanvas);
    this.backTexture.colorSpace = THREE.SRGBColorSpace;
    this.backTexture.generateMipmaps = false;
    this.backTexture.minFilter = THREE.LinearFilter;
    this.backTexture.magFilter = THREE.LinearFilter;
    this.backTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    this.fiberMaps = createPaperFiberMaps(THREE);
    this._buildPaperMesh();
    this._buildWeightAnchor();
    this._buildGuidanceAura();
    this._redraw();
    this._redrawBack();
  }

  _buildPaperMesh() {
    const { THREE } = this;
    const geo = new THREE.PlaneGeometry(PAPER_W, PAPER_H, 48, 36);
    geo.rotateX(-Math.PI / 2);

    // Subtle organic mulberry-paper undulation + delicate curled corners
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const nx = x / (PAPER_W * 0.5);
      const nz = z / (PAPER_H * 0.5);
      const wave =
        Math.sin(nx * 2.4 + 0.5) * 0.00028 +
        Math.cos(nz * 2.1 - 0.3) * 0.00022;
      const cornerLift =
        Math.pow(Math.max(0, Math.abs(nx) - 0.55) / 0.45, 2.0) *
        Math.pow(Math.max(0, Math.abs(nz) - 0.55) / 0.45, 2.0) *
        0.0017;
      // Slight gentle crease lift along vertical fold center
      const crease = Math.exp(-Math.pow(nx * 9.0, 2.0)) * 0.00022;
      pos.setY(i, wave + cornerLift + crease);
    }
    geo.computeVertexNormals();

    this.paperMat = new THREE.MeshStandardMaterial({
      map: this.texture,
      bumpMap: this.fiberMaps.bumpMap,
      bumpScale: 0.00055,
      roughnessMap: this.fiberMaps.roughnessMap,
      roughness: 0.95,
      metalness: 0.01,
      side: THREE.FrontSide,
      emissive: new THREE.Color('#c89d54'),
      emissiveIntensity: 0.0
    });

    this.paperMesh = new THREE.Mesh(geo, this.paperMat);
    this.paperMesh.castShadow = true;
    this.paperMesh.receiveShadow = true;
    this.paperMesh.name = 'BaZiLetterPaper';
    this.sheetPivot.add(this.paperMesh);

    // Back face geometry oriented so rotating sheetPivot.rotation.z = Math.PI renders upright & un-mirrored
    const backGeo = new THREE.PlaneGeometry(PAPER_W, PAPER_H, 48, 36);
    backGeo.rotateX(Math.PI / 2);
    backGeo.rotateY(Math.PI);
    const bPos = backGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const z = bPos.getZ(i);
      const nx = x / (PAPER_W * 0.5);
      const nz = z / (PAPER_H * 0.5);
      const wave =
        Math.sin(nx * 2.4 + 0.5) * 0.00028 +
        Math.cos(nz * 2.1 - 0.3) * 0.00022;
      const cornerLift =
        Math.pow(Math.max(0, Math.abs(nx) - 0.55) / 0.45, 2.0) *
        Math.pow(Math.max(0, Math.abs(nz) - 0.55) / 0.45, 2.0) *
        0.0017;
      bPos.setY(i, wave + cornerLift - 0.0006);
    }
    backGeo.computeVertexNormals();

    this.paperBackMat = new THREE.MeshStandardMaterial({
      map: this.backTexture,
      bumpMap: this.fiberMaps.bumpMap,
      bumpScale: 0.00090,
      roughnessMap: this.fiberMaps.roughnessMap,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.FrontSide
    });
    this.paperBackMesh = new THREE.Mesh(backGeo, this.paperBackMat);
    this.paperBackMesh.castShadow = true;
    this.paperBackMesh.receiveShadow = true;
    this.paperBackMesh.name = 'BaZiLetterPaperBack';
    this.sheetPivot.add(this.paperBackMesh);
  }

  _buildWeightAnchor() {
    const { THREE } = this;
    this.weightRestPos = { x: -PAPER_W * 0.455, y: 0.0005, z: -PAPER_H * 0.468 };
    this.weightAnchor = new THREE.Group();
    this.weightAnchor.position.set(this.weightRestPos.x, this.weightRestPos.y, this.weightRestPos.z);
    this.weightAnchor.scale.setScalar(0.72);
    this.weightAnchor.rotation.y = 0;
    this.weightAnchor.name = 'BaZiBaguaWeightAnchor';
    this.group.add(this.weightAnchor);
  }

  setWeightModel(modelScene) {
    if (!this.weightAnchor || !modelScene) return;
    while (this.weightAnchor.children.length > 0) {
      this.weightAnchor.remove(this.weightAnchor.children[0]);
    }
    this.weightAnchor.add(modelScene);
  }

  getSealDataUrl() {
    if (!this._sealDataUrl) {
      this._sealDataUrl = this.sealCanvas.toDataURL('image/png');
    }
    return this._sealDataUrl;
  }

  _buildGuidanceAura() {
    const { THREE } = this;
    const m = 0.0042;
    const hw = PAPER_W * 0.5 + m;
    const hh = PAPER_H * 0.5 + m;
    const corners = [
      [-hw, -hh],
      [hw, -hh],
      [hw, hh],
      [-hw, hh],
      [-hw, -hh]
    ];
    const segLens = [];
    let total = 0;
    for (let i = 0; i < 4; i++) {
      const l = Math.hypot(corners[i + 1][0] - corners[i][0], corners[i + 1][1] - corners[i][1]);
      segLens.push(l);
      total += l;
    }

    const pCount = 220;
    const pPos = new Float32Array(pCount * 3);
    const pOrder = new Float32Array(pCount);
    const pSize = new Float32Array(pCount);
    for (let i = 0; i < pCount; i++) {
      const u = i / pCount;
      let d = u * total;
      let seg = 0;
      while (seg < 3 && d > segLens[seg]) {
        d -= segLens[seg];
        seg++;
      }
      const a = corners[seg];
      const b = corners[seg + 1];
      const t = segLens[seg] > 0 ? d / segLens[seg] : 0;
      pPos[i * 3 + 0] = a[0] + (b[0] - a[0]) * t;
      pPos[i * 3 + 1] = 0.0028;
      pPos[i * 3 + 2] = a[1] + (b[1] - a[1]) * t;
      pOrder[i] = u;
      pSize[i] = 3.6 + (i % 3) * 0.9;
    }

    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
    pGeo.setAttribute('aOrder', new THREE.BufferAttribute(pOrder, 1));
    pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));

    this.auraMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0.50 },
        uColorInner: { value: new THREE.Color('#fff0bd') },
        uColorOuter: { value: new THREE.Color('#d29a3b') }
      },
      vertexShader: `
        attribute float aOrder;
        attribute float aSize;
        uniform float uTime;
        varying float vDash;
        void main() {
          vec3 p = position;
          p.y += sin(aOrder * 25.1327 - uTime * 2.6) * 0.0005;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float dash = smoothstep(0.18, 0.58, sin(aOrder * 50.2654 - uTime * 3.1));
          gl_PointSize = aSize * (0.78 + 0.34 * dash) * (0.75 / max(0.30, -mv.z));
          vDash = 0.30 + 0.70 * dash;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        varying float vDash;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float core = smoothstep(0.46, 0.06, d);
          vec3 col = mix(uColorOuter, uColorInner, core);
          float alpha = core * vDash * uOpacity;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });

    this.auraPoints = new THREE.Points(pGeo, this.auraMat);
    this.auraPoints.raycast = () => {};
    this.group.add(this.auraPoints);
  }

  _renderAgedBackground(ctx) {
    const rand = seededRandom(20261231);

    // Base warm antique Xuan parchment radial gradient
    const rg = ctx.createRadialGradient(CW * 0.5, CH * 0.48, CH * 0.12, CW * 0.5, CH * 0.5, CW * 0.68);
    rg.addColorStop(0.0, '#ead9b8');
    rg.addColorStop(0.55, '#dec69b');
    rg.addColorStop(0.86, '#cbb082');
    rg.addColorStop(1.0, '#b39567');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, CW, CH);

    // Subtle tea-wash clouds (岁月水渍旧感)
    for (let i = 0; i < 18; i++) {
      const cx = rand() * CW;
      const cy = rand() * CH;
      const r = 120 + rand() * 340;
      const tg = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
      const warm = rand() > 0.45 ? '148, 114, 68' : '244, 232, 206';
      tg.addColorStop(0, `rgba(${warm}, ${0.06 + rand() * 0.05})`);
      tg.addColorStop(1, `rgba(${warm}, 0)`);
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle laid-paper horizontal screen lines
    ctx.fillStyle = 'rgba(130, 98, 56, 0.055)';
    for (let y = 0; y < CH; y += 14) {
      ctx.fillRect(0, y, CW, 2);
    }

    // Mulberry fibers
    for (let i = 0; i < 1100; i++) {
      const x = rand() * CW;
      const y = rand() * CH;
      const len = 14 + rand() * 52;
      const ang = rand() * Math.PI * 2;
      ctx.strokeStyle = rand() > 0.5
        ? `rgba(255, 248, 228, ${0.14 + rand() * 0.16})`
        : `rgba(128, 92, 50, ${0.08 + rand() * 0.10})`;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Aged foxing speckles (陈年斑点)
    for (let i = 0; i < 240; i++) {
      const x = rand() * CW;
      const y = rand() * CH;
      const edgeBias = Math.max(Math.abs(x / CW - 0.5), Math.abs(y / CH - 0.5)) * 2.0;
      const r = 1.2 + rand() * (3.2 + edgeBias * 3.8);
      ctx.fillStyle = `rgba(116, 80, 42, ${(0.07 + rand() * 0.14) * (0.45 + edgeBias * 0.7)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Faint vertical crease fold down center
    const crease = ctx.createLinearGradient(CW * 0.5 - 26, 0, CW * 0.5 + 26, 0);
    crease.addColorStop(0, 'rgba(90, 62, 32, 0)');
    crease.addColorStop(0.45, 'rgba(90, 62, 32, 0.08)');
    crease.addColorStop(0.52, 'rgba(255, 246, 224, 0.09)');
    crease.addColorStop(1, 'rgba(90, 62, 32, 0)');
    ctx.fillStyle = crease;
    ctx.fillRect(CW * 0.5 - 26, 0, 52, CH);

    // Subtle ink-wash bamboo silhouette watermark in bottom-left region
    ctx.save();
    ctx.strokeStyle = 'rgba(92, 68, 42, 0.065)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(260, CH - 120);
    ctx.quadraticCurveTo(320, CH - 340, 410, CH - 520);
    ctx.stroke();
    for (const [lx, ly, ang] of [[318, CH - 290, -0.4], [358, CH - 390, 0.35], [402, CH - 480, -0.25]]) {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      ctx.fillStyle = 'rgba(92, 68, 42, 0.055)';
      ctx.beginPath();
      ctx.ellipse(38, 0, 46, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Dark weathered deckle edge vignette
    const edgeV = ctx.createLinearGradient(0, 0, 0, CH);
    edgeV.addColorStop(0, 'rgba(92, 62, 30, 0.24)');
    edgeV.addColorStop(0.05, 'rgba(92, 62, 30, 0)');
    edgeV.addColorStop(0.95, 'rgba(92, 62, 30, 0)');
    edgeV.addColorStop(1, 'rgba(92, 62, 30, 0.28)');
    ctx.fillStyle = edgeV;
    ctx.fillRect(0, 0, CW, CH);

    // Traditional 朱丝栏 (aged vermilion-ochre double outer border + inner vertical column rules)
    const ruleMain = 'rgba(136, 56, 40, 0.62)';
    const ruleSub = 'rgba(136, 56, 40, 0.34)';
    ctx.strokeStyle = ruleMain;
    ctx.lineWidth = 6;
    ctx.strokeRect(MARGIN_X - 18, 56, FRAME_W + 36, FRAME_BOT - 38);

    ctx.lineWidth = 2.6;
    ctx.strokeRect(MARGIN_X, FRAME_TOP, FRAME_W, FRAME_BOT - FRAME_TOP);

    // Subtle corner key-fret accents (回纹角饰)
    const corners = [
      [MARGIN_X - 18, 56, 1, 1],
      [CW - MARGIN_X + 18, 56, -1, 1],
      [MARGIN_X - 18, FRAME_BOT + 18, 1, -1],
      [CW - MARGIN_X + 18, FRAME_BOT + 18, -1, -1]
    ];
    ctx.lineWidth = 3;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 8, cy + sy * 42);
      ctx.lineTo(cx + sx * 8, cy + sy * 8);
      ctx.lineTo(cx + sx * 42, cy + sy * 8);
      ctx.stroke();
    }

    // 11 vertical column dividers (bold double divider separating Col 2 prompt from Col 3 reading!)
    ctx.strokeStyle = ruleSub;
    ctx.lineWidth = 2;
    for (let i = 1; i < COL_COUNT; i++) {
      const x = CW - MARGIN_X - COL_W * i;
      if (i === 3) {
        ctx.save();
        ctx.strokeStyle = ruleMain;
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(x + 4, FRAME_TOP);
        ctx.lineTo(x + 4, FRAME_BOT);
        ctx.moveTo(x - 4, FRAME_TOP);
        ctx.lineTo(x - 4, FRAME_BOT);
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.beginPath();
        ctx.moveTo(x, FRAME_TOP);
        ctx.lineTo(x, FRAME_BOT);
        ctx.stroke();
      }
    }

    // Top-center artifact title cartouche: 生 辰 八 字 (prominently legible from BOTH 10° desk view & overhead!)
    const titleW = 590;
    const titleH = 104;
    const titleX = (CW - titleW) * 0.5;
    const titleY = 64;

    ctx.fillStyle = 'rgba(232, 212, 174, 0.85)';
    ctx.fillRect(titleX, titleY, titleW, titleH);
    ctx.strokeStyle = ruleMain;
    ctx.lineWidth = 3.4;
    ctx.strokeRect(titleX, titleY, titleW, titleH);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(titleX + 8, titleY + 8, titleW - 16, titleH - 16);

    ctx.save();
    ctx.font = '700 78px "STKaiti", "KaiTi", "FangSong", "SimSun", serif';
    ctx.fillStyle = '#241710';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('生 辰 八 字', CW * 0.5, titleY + titleH * 0.54);
    ctx.restore();

    // Subtle right/left top motto annotations inside the header band
    ctx.save();
    ctx.font = '500 32px "STKaiti", "KaiTi", "SimSun", serif';
    ctx.fillStyle = 'rgba(116, 48, 34, 0.72)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('问 命 笺', CW - MARGIN_X - 180, titleY + titleH * 0.52);
    ctx.fillText('易 经 静 室', MARGIN_X + 180, titleY + titleH * 0.52);
    ctx.restore();

    // Small decorative footer note along bottom border (pure Chinese, zero punctuation)
    ctx.save();
    ctx.font = '500 26px "STKaiti", "KaiTi", "SimSun", serif';
    ctx.fillStyle = 'rgba(112, 74, 42, 0.56)';
    ctx.textAlign = 'center';
    ctx.fillText('自 右 而 左　竖 书 批 注', CW * 0.5, FRAME_BOT + 48);
    ctx.restore();
  }

  _renderSealSprite(ctx) {
    const s = 240;
    const rand = seededRandom(42771);
    ctx.clearRect(0, 0, s, s);

    // Classic weathered vermilion ink square stamp (白文/朱文混风朱砂印)
    ctx.fillStyle = '#a82218';
    ctx.beginPath();
    ctx.roundRect(12, 12, s - 24, s - 24, 12);
    ctx.fill();

    // Inner carved white border
    ctx.strokeStyle = 'rgba(236, 218, 184, 0.90)';
    ctx.lineWidth = 5;
    ctx.strokeRect(26, 26, s - 52, s - 52);

    // 2x2 vertical right-to-left carved seal characters: 知 命 (right), 顺 遂 (left)
    ctx.fillStyle = '#f1e1c0';
    ctx.font = '700 78px "STKaiti", "KaiTi", "FangSong", "SimSun", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('知', s * 0.69, s * 0.34);
    ctx.fillText('命', s * 0.69, s * 0.68);
    ctx.fillText('顺', s * 0.31, s * 0.34);
    ctx.fillText('遂', s * 0.31, s * 0.68);

    // Subtle stone-carving ink-skip speckles for realistic印泥 texture
    for (let i = 0; i < 200; i++) {
      const px = 14 + rand() * (s - 28);
      const py = 14 + rand() * (s - 28);
      const r = 1.0 + rand() * 2.6;
      ctx.fillStyle = `rgba(224, 198, 152, ${0.18 + rand() * 0.32})`;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _drawVerticalChars(ctx, chars, cx, startY, stepY, opts = {}) {
    const {
      font = '600 50px "STKaiti", "KaiTi", "FangSong", "SimSun", serif',
      color = '#20160f',
      alpha = 1.0
    } = opts;
    ctx.save();
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.globalAlpha = alpha;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < chars.length; i++) {
      ctx.fillText(chars[i], cx, startY + i * stepY);
    }
    ctx.restore();
  }

  _drawBlankFrame(ctx, rect, labelHint = '') {
    const x = rect.cx - rect.w * 0.5;
    const h = rect.y1 - rect.y0;
    ctx.save();
    ctx.fillStyle = 'rgba(248, 236, 206, 0.42)';
    ctx.fillRect(x, rect.y0, rect.w, h);
    ctx.strokeStyle = 'rgba(138, 56, 38, 0.55)';
    ctx.lineWidth = 2.6;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(x, rect.y0, rect.w, h);
    ctx.setLineDash([]);

    if (labelHint && !this.inFocus) {
      ctx.font = '500 32px "STKaiti", "KaiTi", "SimSun", serif';
      ctx.fillStyle = 'rgba(128, 76, 44, 0.46)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelHint, rect.cx, (rect.y0 + rect.y1) * 0.5);
    }
    ctx.restore();
  }

  _drawAnimatedSlot(ctx, rect, rawStr, cnStr, slotProgress, finalColor = '#1e140e', finalSize = 62) {
    const cyMid = (rect.y0 + rect.y1) * 0.5;
    const h = rect.y1 - rect.y0;

    if (slotProgress <= 0) {
      // Still showing raw input (digits or 男/女) vertically before this slot's turn
      const chars = rawStr.split('');
      const step = Math.min(60, (h - 14) / Math.max(1, chars.length));
      const startY = cyMid - ((chars.length - 1) * step) * 0.5;
      this._drawVerticalChars(ctx, chars, rect.cx, startY, step, {
        font: `600 54px "STKaiti", "KaiTi", "Microsoft YaHei", sans-serif`,
        color: '#4a3520',
        alpha: 0.92
      });
      return;
    }

    if (slotProgress < 0.48) {
      // Dissolve raw input upward with warm golden ink shimmer
      const t = slotProgress / 0.48;
      const chars = rawStr.split('');
      const step = Math.min(60, (h - 14) / Math.max(1, chars.length));
      const startY = cyMid - ((chars.length - 1) * step) * 0.5 - t * 24;
      ctx.save();
      ctx.shadowColor = 'rgba(218, 152, 46, 0.85)';
      ctx.shadowBlur = 20 * t;
      this._drawVerticalChars(ctx, chars, rect.cx, startY, step, {
        font: `600 54px "STKaiti", "KaiTi", "Microsoft YaHei", sans-serif`,
        color: '#9c681c',
        alpha: Math.max(0, 1 - t)
      });
      ctx.restore();
    } else {
      // Materialize traditional Chinese characters settling from gold bloom into final ink
      const t = Math.min(1, (slotProgress - 0.48) / 0.52);
      const ease = 1 - Math.pow(1 - t, 3);
      const chars = cnStr.split('');
      const step = Math.min(68, (h - 12) / Math.max(1, chars.length));
      const startY = cyMid - ((chars.length - 1) * step) * 0.5 + (1 - ease) * 14;
      ctx.save();
      ctx.shadowColor = `rgba(214, 152, 42, ${(1 - ease) * 0.9})`;
      ctx.shadowBlur = (1 - ease) * 22;
      const col = ease < 0.5 ? '#8f5e16' : finalColor;
      this._drawVerticalChars(ctx, chars, rect.cx, startY, step, {
        font: `700 ${finalSize}px "STKaiti", "KaiTi", "FangSong", "SimSun", serif`,
        color: col,
        alpha: 0.2 + ease * 0.8
      });
      ctx.restore();
    }
  }

  _redraw() {
    const ctx = this.ctx;
    ctx.drawImage(this.bgCanvas, 0, 0);

    // ─── Rightmost 3 Columns: Classical Inquiry & Birth Date Blanks (zero punctuation, spaces only) ───
    const col0Text = '缘主既至案前　敢问生辰';
    this._drawVerticalChars(ctx, col0Text.split(''), colCenterX(0), TEXT_TOP + 28, 70, {
      font: '600 62px "STKaiti", "KaiTi", "FangSong", "SimSun", serif',
      color: '#251a12'
    });

    // Column 1: 公历 [year] 年 [month] 月
    this._drawVerticalChars(ctx, ['公', '历'], colCenterX(1), TEXT_TOP + 28, 66, {
      font: '600 60px "STKaiti", "KaiTi", "SimSun", serif',
      color: '#251a12'
    });
    this._drawVerticalChars(ctx, ['年'], colCenterX(1), BLANK_RECTS_PX.year.y1 + 46, 56, {
      font: '600 60px "STKaiti", "KaiTi", "SimSun", serif',
      color: '#251a12'
    });
    this._drawVerticalChars(ctx, ['月'], colCenterX(1), BLANK_RECTS_PX.month.y1 + 46, 56, {
      font: '600 60px "STKaiti", "KaiTi", "SimSun", serif',
      color: '#251a12'
    });

    // Column 2: [day] 日 [hour] 时 [男/女 -> 乾造/坤造]
    this._drawVerticalChars(ctx, ['日'], colCenterX(2), BLANK_RECTS_PX.day.y1 + 46, 56, {
      font: '600 60px "STKaiti", "KaiTi", "SimSun", serif',
      color: '#251a12'
    });
    this._drawVerticalChars(ctx, ['时'], colCenterX(2), BLANK_RECTS_PX.hour.y1 + 46, 56, {
      font: '600 60px "STKaiti", "KaiTi", "SimSun", serif',
      color: '#251a12'
    });

    if (this.state === 'prompt') {
      this._drawBlankFrame(ctx, BLANK_RECTS_PX.year, '年');
      this._drawBlankFrame(ctx, BLANK_RECTS_PX.month, '月');
      this._drawBlankFrame(ctx, BLANK_RECTS_PX.day, '日');
      this._drawBlankFrame(ctx, BLANK_RECTS_PX.hour, '时');

      // Subtle invitation prompt in Col 4..5 when viewed from desk angle (zero punctuation)
      if (!this.inFocus) {
        this._drawVerticalChars(ctx, '轻点展笺　填入生辰'.split(''), colCenterX(4), TEXT_TOP + 68, 74, {
          font: '500 56px "STKaiti", "KaiTi", "SimSun", serif',
          color: 'rgba(116, 62, 36, 0.56)'
        });
        this._drawVerticalChars(ctx, '批注四柱　钤印启运'.split(''), colCenterX(5), TEXT_TOP + 132, 74, {
          font: '500 56px "STKaiti", "KaiTi", "SimSun", serif',
          color: 'rgba(116, 62, 36, 0.44)'
        });
      }
    } else if (this.analysis) {
      // 5-slot Morphing / Converted Chinese birth date + 男/女 -> 乾造/坤造 in Columns 1 & 2
      const cn = this.analysis.cnDate;
      const slots = [
        [BLANK_RECTS_PX.year, cn.yearRaw, cn.yearCn, '#1e140e', 62],
        [BLANK_RECTS_PX.month, cn.monthRaw, cn.monthCn, '#1e140e', 62],
        [BLANK_RECTS_PX.day, cn.dayRaw, cn.dayCn, '#1e140e', 62],
        [BLANK_RECTS_PX.hour, cn.hourRaw, cn.hourCn, '#1e140e', 62],
        [GENDER_SLOT_PX, cn.genderRaw, cn.genderCn, '#8e241b', 64]
      ];
      for (let i = 0; i < slots.length; i++) {
        const [rect, rawStr, cnStr, finalCol, finalSize] = slots[i];
        const p = this.state === 'converting'
          ? Math.max(0, Math.min(1, (this.stateTime - i * 0.28) / 0.42))
          : 1.0;
        this._drawAnimatedSlot(ctx, rect, rawStr, cnStr, p, finalCol, finalSize);
      }

      // ─── Reading Columns (Col 3..9, 另起一行, 逐字书写, 64-68px large KaiTi, zero punctuation) ───
      if (this.state === 'writing' || this.state === 'stamping' || this.state === 'done') {
        const showCount = this.state === 'writing' ? this.revealedCount : this.flatChars.length;
        ctx.save();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        let lastItem = null;
        for (let i = 0; i < showCount && i < this.flatChars.length; i++) {
          const item = this.flatChars[i];
          const age = this.state === 'writing'
            ? Math.max(0, (showCount - i) * 0.085)
            : 1.0;
          const fade = Math.min(1, age * 4.5);
          const isFresh = age < 0.22 && this.state === 'writing';

          ctx.save();
          ctx.translate(item.x, item.y);
          const sc = isFresh ? 1.14 - (age / 0.22) * 0.14 : 1.0;
          ctx.scale(sc, sc);
          ctx.font = item.isAccent
            ? '700 68px "STKaiti", "KaiTi", "FangSong", "SimSun", serif'
            : '600 64px "STKaiti", "KaiTi", "FangSong", "SimSun", serif';
          ctx.fillStyle = item.isAccent ? '#6f1d14' : '#1d140e';
          ctx.globalAlpha = 0.25 + fade * 0.75;
          if (isFresh) {
            ctx.shadowColor = 'rgba(202, 140, 42, 0.75)';
            ctx.shadowBlur = 14;
          }
          ctx.fillText(item.ch, 0, 0);
          ctx.restore();
          lastItem = item;
        }

        // Subtle glowing gold brush tip below active character while writing
        if (this.state === 'writing' && lastItem) {
          const pulse = 0.55 + 0.45 * Math.sin(this.stateTime * 12);
          ctx.fillStyle = `rgba(204, 134, 34, ${pulse})`;
          ctx.beginPath();
          ctx.arc(lastItem.x, lastItem.y + 42, 7 + pulse * 3, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // ─── Enlarged Vermilion Carved Seal「知命顺遂」at Bottom-Left of Colophon ───
      if (this.state === 'stamping' || this.state === 'done') {
        const p = this.state === 'stamping' ? Math.min(1, this.stateTime / 0.36) : 1.0;
        const ease = 1 - Math.pow(1 - p, 3);
        const scale = 1.85 - ease * 0.85;
        const alpha = Math.min(0.94, ease * 1.15);
        const sealCol = Math.min(COL_COUNT - 1, 3 + this.analysis.readingColumns.length - 1);
        const sx = colCenterX(sealCol);
        const sy = TEXT_BOT - 135;

        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(-0.055);
        ctx.scale(scale, scale);
        ctx.globalAlpha = alpha;
        ctx.drawImage(this.sealCanvas, -108, -108, 216, 216);
        ctx.restore();
      }
    }

    this.texture.needsUpdate = true;
    this.dirty = false;
  }

  _buildFlatCharList(analysis) {
    const items = [];
    const cols = analysis.readingColumns || [];
    for (let c = 0; c < cols.length; c++) {
      const colIdx = 3 + c;
      if (colIdx >= COL_COUNT) break;
      const text = cols[c];
      const cx = colCenterX(colIdx);
      const isPillarsCol = c === 0;
      const isColophon = c === cols.length - 1;
      const availH = isColophon ? (TEXT_BOT - TEXT_TOP - 320) : (TEXT_BOT - TEXT_TOP);
      const maxChars = Math.max(1, text.length);
      const stepY = Math.min(78, availH / maxChars);
      const startY = TEXT_TOP + 28;

      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch === '　' || ch === ' ') continue;
        const isAccent =
          (isPillarsCol && i >= 2) ||
          (c === 1 && ch === analysis.dayMaster);
        items.push({
          ch,
          x: cx,
          y: startY + i * stepY,
          isAccent
        });
      }
    }
    return items;
  }

  _renderBackBackground(ctx) {
    const rand = seededRandom(77331);
    const rg = ctx.createRadialGradient(CW * 0.5, CH * 0.48, CH * 0.12, CW * 0.5, CH * 0.5, CW * 0.68);
    rg.addColorStop(0.0, '#ebd9b7');
    rg.addColorStop(0.55, '#dec69b');
    rg.addColorStop(0.86, '#cbb082');
    rg.addColorStop(1.0, '#b39567');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, CW, CH);

    // Subtle tea-wash clouds (岁月水渍旧感)
    for (let i = 0; i < 18; i++) {
      const cx = rand() * CW;
      const cy = rand() * CH;
      const r = 120 + rand() * 340;
      const tg = ctx.createRadialGradient(cx, cy, 12, cx, cy, r);
      const warm = rand() > 0.45 ? '146, 112, 66' : '248, 236, 210';
      tg.addColorStop(0, `rgba(${warm}, ${0.06 + rand() * 0.05})`);
      tg.addColorStop(1, `rgba(${warm}, 0)`);
      ctx.fillStyle = tg;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle laid-paper horizontal screen ribs (竹帘纹)
    ctx.fillStyle = 'rgba(128, 96, 54, 0.055)';
    for (let y = 0; y < CH; y += 14) {
      ctx.fillRect(0, y, CW, 2);
    }

    // Rich mulberry cellulose fibers
    for (let i = 0; i < 1050; i++) {
      const x = rand() * CW;
      const y = rand() * CH;
      const len = 14 + rand() * 52;
      const ang = rand() * Math.PI * 2;
      ctx.strokeStyle = rand() > 0.5
        ? `rgba(255, 248, 228, ${0.14 + rand() * 0.14})`
        : `rgba(126, 90, 48, ${0.08 + rand() * 0.10})`;
      ctx.lineWidth = 0.8 + rand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
      ctx.stroke();
    }

    // Aged foxing speckles (陈年斑点)
    for (let i = 0; i < 200; i++) {
      const x = rand() * CW;
      const y = rand() * CH;
      const edgeBias = Math.max(Math.abs(x / CW - 0.5), Math.abs(y / CH - 0.5)) * 2.0;
      const r = 1.2 + rand() * (3.0 + edgeBias * 3.6);
      ctx.fillStyle = `rgba(114, 78, 40, ${(0.07 + rand() * 0.13) * (0.45 + edgeBias * 0.7)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Faint vertical center fold crease (折痕)
    const crease = ctx.createLinearGradient(CW * 0.5 - 24, 0, CW * 0.5 + 24, 0);
    crease.addColorStop(0, 'rgba(90, 62, 32, 0)');
    crease.addColorStop(0.45, 'rgba(90, 62, 32, 0.075)');
    crease.addColorStop(0.52, 'rgba(255, 246, 224, 0.085)');
    crease.addColorStop(1, 'rgba(90, 62, 32, 0)');
    ctx.fillStyle = crease;
    ctx.fillRect(CW * 0.5 - 24, 0, 48, CH);

    // Subtle dark weathered edge vignette
    const edgeTop = ctx.createLinearGradient(0, 0, 0, CH);
    edgeTop.addColorStop(0, 'rgba(92, 62, 30, 0.22)');
    edgeTop.addColorStop(0.05, 'rgba(92, 62, 30, 0)');
    edgeTop.addColorStop(0.95, 'rgba(92, 62, 30, 0)');
    edgeTop.addColorStop(1, 'rgba(92, 62, 30, 0.26)');
    ctx.fillStyle = edgeTop;
    ctx.fillRect(0, 0, CW, CH);

    // Double aged vermilion-ochre outer border + corner key-fret accents (回纹角饰)
    const ruleMain = 'rgba(136, 56, 40, 0.60)';
    ctx.strokeStyle = ruleMain;
    ctx.lineWidth = 5;
    ctx.strokeRect(58, 44, CW - 116, CH - 88);
    ctx.lineWidth = 2.2;
    ctx.strokeRect(72, 58, CW - 144, CH - 116);

    const corners = [
      [58, 44, 1, 1],
      [CW - 58, 44, -1, 1],
      [58, CH - 44, 1, -1],
      [CW - 58, CH - 44, -1, -1]
    ];
    ctx.lineWidth = 3;
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * 10, cy + sy * 44);
      ctx.lineTo(cx + sx * 10, cy + sy * 10);
      ctx.lineTo(cx + sx * 44, cy + sy * 10);
      ctx.stroke();
    }
  }

  _redrawBack() {
    // Clean aged Xuan parchment backing ONLY — crisp modern text renders on pixel-locked native DOM layer!
    const ctx = this.backCtx;
    ctx.drawImage(this.backBgCanvas, 0, 0);
    this.backTexture.needsUpdate = true;
  }

  startReading(analysis, draftInput, soundEngine) {
    this.sound = soundEngine || null;
    this.analysis = analysis;
    this.draftInput = { ...draftInput };
    this.flatChars = this._buildFlatCharList(analysis);
    this.revealedCount = 0;
    this.lastSlotSounded = -1;
    this.lastBrushSoundAt = -1;
    this.stampPlayed = false;
    this.flipped = false;
    this.state = 'converting';
    this.stateTime = 0;
    this.dirty = true;
    this._redraw();
    this._redrawBack();
    this.onStateChange(this.state);
  }

  toggleFlip(soundEngine) {
    if (this.state === 'prompt' || !this.analysis) {
      return { ok: false, reason: 'empty' };
    }
    if (this.state === 'converting' || this.state === 'writing' || this.state === 'stamping') {
      this.revealedCount = this.flatChars.length;
      this.state = 'done';
      this.stateTime = 0;
      this._redraw();
      this._redrawBack();
    }
    this.flipped = !this.flipped;
    if (soundEngine && soundEngine.playPaperFlip) {
      soundEngine.playPaperFlip();
    }
    this.onStateChange(this.state);
    return { ok: true, flipped: this.flipped };
  }

  isFlipped() {
    return this.flipped;
  }

  setFlipped(val) {
    this.flipped = Boolean(val);
  }

  fastForward() {
    if (!this.analysis) return;
    if (this.state === 'converting' || this.state === 'writing') {
      this.revealedCount = this.flatChars.length;
      this.state = 'stamping';
      this.stateTime = 0;
      this.stampPlayed = false;
      this.dirty = true;
      this._redraw();
      this.onStateChange(this.state);
    }
  }

  reset() {
    this.state = 'prompt';
    this.stateTime = 0;
    this.flipped = false;
    this.analysis = null;
    this.flatChars = [];
    this.revealedCount = 0;
    this.dirty = true;
    this._redraw();
    this._redrawBack();
    this.onStateChange(this.state);
  }

  setHovered(hover) {
    this.hovered = Boolean(hover);
  }

  getState() {
    return this.state;
  }

  getCameraFraming() {
    const { THREE } = this;
    return {
      target: new THREE.Vector3(PAPER_POS.x, PAPER_POS.y, PAPER_POS.z + 0.006),
      pos: new THREE.Vector3(PAPER_POS.x, PAPER_POS.y + 0.300, PAPER_POS.z + 0.020)
    };
  }

  isPointerOver(raycaster) {
    const hits = raycaster.intersectObject(this.paperMesh, false);
    return hits.length > 0;
  }

  _projectCanvasRect(camera, rectW, rectH, pxRect) {
    const { THREE } = this;
    const toWorld = (px, py) => {
      const lx = (px / CW - 0.5) * PAPER_W;
      const lz = (py / CH - 0.5) * PAPER_H;
      const v = new THREE.Vector3(lx, 0.001, lz);
      this.group.localToWorld(v);
      v.project(camera);
      return {
        x: (v.x * 0.5 + 0.5) * rectW,
        y: (-v.y * 0.5 + 0.5) * rectH
      };
    };
    const tl = toWorld(pxRect.cx - pxRect.w * 0.5, pxRect.y0);
    const br = toWorld(pxRect.cx + pxRect.w * 0.5, pxRect.y1);
    return {
      x: Math.min(tl.x, br.x),
      y: Math.min(tl.y, br.y),
      w: Math.max(12, Math.abs(br.x - tl.x)),
      h: Math.max(12, Math.abs(br.y - tl.y))
    };
  }

  getOverlayLayout(camera, canvas) {
    const r = canvas.getBoundingClientRect();
    const w = r.width || window.innerWidth;
    const h = r.height || window.innerHeight;
    return {
      state: this.state,
      flipped: this.flipped,
      flipT: this.flipT,
      paper: this._projectCanvasRect(camera, w, h, { cx: CW * 0.5, y0: 0, y1: CH, w: CW }),
      year: this._projectCanvasRect(camera, w, h, BLANK_RECTS_PX.year),
      month: this._projectCanvasRect(camera, w, h, BLANK_RECTS_PX.month),
      day: this._projectCanvasRect(camera, w, h, BLANK_RECTS_PX.day),
      hour: this._projectCanvasRect(camera, w, h, BLANK_RECTS_PX.hour),
      gender: this._projectCanvasRect(camera, w, h, GENDER_SLOT_PX),
      submit: this._projectCanvasRect(camera, w, h, SUBMIT_SLOT_PX)
    };
  }

  update(dt, isInFocus = false) {
    const focusChanged = this.inFocus !== isInFocus;
    this.inFocus = isInFocus;
    if (focusChanged) {
      this.dirty = true;
    }

    // Guidance golden-ink dashed outline: breathes softly on desk, brightens on hover, fades cleanly in close-up view
    this.auraMat.uniforms.uTime.value += dt;
    const pulse = 0.42 + 0.22 * Math.sin(this.auraMat.uniforms.uTime.value * 2.2);
    const targetOp = isInFocus ? 0.0 : (this.hovered ? 0.96 : pulse);
    const curOp = this.auraMat.uniforms.uOpacity.value;
    this.auraMat.uniforms.uOpacity.value = curOp + (targetOp - curOp) * Math.min(1, dt * 8);
    this.auraPoints.visible = this.auraMat.uniforms.uOpacity.value > 0.015;

    const targetEmissive = isInFocus ? 0.0 : (this.hovered ? 0.085 : 0.0);
    this.paperMat.emissiveIntensity += (targetEmissive - this.paperMat.emissiveIntensity) * Math.min(1, dt * 9);

    if (this.state === 'converting') {
      this.stateTime += dt;
      const slotIdx = Math.floor(this.stateTime / 0.28);
      if (slotIdx > this.lastSlotSounded && slotIdx <= 4) {
        this.lastSlotSounded = slotIdx;
        if (this.sound && this.sound.playBrushTick) this.sound.playBrushTick();
      }
      this.dirty = true;
      if (this.stateTime >= 1.78) {
        this.state = 'writing';
        this.stateTime = 0;
        this.revealedCount = 0;
        this.onStateChange(this.state);
      }
    } else if (this.state === 'writing') {
      this.stateTime += dt;
      const charsPerSec = 12.5;
      const nextCount = Math.min(this.flatChars.length, Math.floor(this.stateTime * charsPerSec) + 1);
      if (nextCount > this.revealedCount) {
        this.revealedCount = nextCount;
        if (this.sound && this.sound.playBrushTick && this.revealedCount - this.lastBrushSoundAt >= 3) {
          this.lastBrushSoundAt = this.revealedCount;
          this.sound.playBrushTick();
        }
      }
      this.dirty = true;
      if (this.revealedCount >= this.flatChars.length && this.stateTime > this.flatChars.length / charsPerSec + 0.35) {
        this.state = 'stamping';
        this.stateTime = 0;
        this.stampPlayed = false;
        this.onStateChange(this.state);
      }
    } else if (this.state === 'stamping') {
      this.stateTime += dt;
      if (!this.stampPlayed && this.stateTime >= 0.08) {
        this.stampPlayed = true;
        if (this.sound && this.sound.playSealStamp) this.sound.playSealStamp();
      }
      this.dirty = true;
      if (this.stateTime >= 0.42) {
        this.state = 'done';
        this.stateTime = 0;
        this.onStateChange(this.state);
      }
    }

    // 3-stage symmetric choreography:
    //   0.00..0.24: lift & move Bagua paperweight aside while paper stays flat
    //   0.24..0.76: smooth 180° 3D paper flip with desk-clearing arc
    //   0.76..1.00: lift & return Bagua paperweight onto its exact original corner position
    const targetFlip = this.flipped ? 1 : 0;
    if (Math.abs(this.flipT - targetFlip) > 0.001) {
      const dir = targetFlip > this.flipT ? 1 : -1;
      this.flipT = Math.max(0, Math.min(1, this.flipT + dir * dt * 0.88));
    } else {
      this.flipT = targetFlip;
    }

    const t = this.flipT;
    const smooth = (u) => u * u * (3 - 2 * u);
    const easeInOutCubic = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

    const paperU = Math.max(0, Math.min(1, (t - 0.24) / 0.52));
    const ef = easeInOutCubic(paperU);
    this.sheetPivot.rotation.z = ef * Math.PI;
    this.sheetPivot.position.y = Math.sin(ef * Math.PI) * (PAPER_W * 0.54);

    if (this.weightAnchor && this.weightRestPos) {
      let aside = 0;
      let liftY = 0;
      if (t < 0.24) {
        const u = t / 0.24;
        aside = smooth(u);
        liftY = Math.sin(u * Math.PI) * 0.012;
      } else if (t <= 0.76) {
        aside = 1.0;
        liftY = 0.0;
      } else {
        const u = (t - 0.76) / 0.24;
        aside = smooth(1 - u);
        liftY = Math.sin(u * Math.PI) * 0.012;
      }
      this.weightAnchor.position.set(
        this.weightRestPos.x - aside * 0.036,
        this.weightRestPos.y + liftY,
        this.weightRestPos.z - aside * 0.018
      );
    }

    if (this.dirty) {
      const now = performance.now();
      if (focusChanged || this.state === 'prompt' || this.state === 'done' || now - this.lastAnimRedrawAt > 28) {
        this.lastAnimRedrawAt = now;
        this._redraw();
      }
    }
  }

  dispose() {
    this.texture.dispose();
    this.backTexture.dispose();
    this.fiberMaps.bumpMap.dispose();
    this.fiberMaps.roughnessMap.dispose();
    this.paperMat.dispose();
    this.paperBackMat.dispose();
    this.auraMat.dispose();
    this.paperMesh.geometry.dispose();
    this.paperBackMesh.geometry.dispose();
    this.auraPoints.geometry.dispose();
  }
}
