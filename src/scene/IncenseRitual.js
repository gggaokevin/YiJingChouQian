/**
 * Two-hour Fortune Stick Incense Burning Ritual (v4: Photorealistic Smoldering Incense).
 *   1. Starts guaranteed EMPTY & SMOKELESS (cleans legacy v1/v2 keys; supports ?ephemeral=1 for tests).
 *   2. Flies the 3 committed fortune sticks gracefully into the bronze censer's ash mound.
 *   3. Animates a burning wooden matchstick lighting each stick with a brief transient flame (~2.0s)
 *      that smoothly dies down into realistic smoldering incense:
 *        - Craggy porous pale-grey/white ash crust (酥松香灰)
 *        - Breathing cracked red-orange smoldering coal (炭火裂纹呼吸)
 *        - Organic jagged wavy charred scorch line (锯齿焦黑过渡边)
 *        - Subtle warm red-orange ember bloom halo + drifting tiny amber motes
 *        - Thin continuous laminar-to-turbulent blue-grey silk smoke thread
 */

const BURN_DURATION_MS = 2 * 60 * 60 * 1000; // 2 hours (in-memory live session only)
const LEGACY_STORAGE_KEYS = ['qiantong_burning_v1', 'qiantong_burning_v2', 'qiantong_burning_v3'];
const CENSER_ASH_POS = { x: 0.225, y: 0.074, z: -0.145 };

const SLOT_CONFIGS = [
  { dx: -0.018, dz: -0.004, tiltZ: 0.11, tiltX: -0.03 },
  { dx: 0.0,    dz: 0.005,  tiltZ: 0.0,  tiltX: 0.02 },
  { dx: 0.018,  dz: -0.004, tiltZ: -0.11, tiltX: -0.03 }
];

const STICK_FULL_HEIGHT = 0.255;
const PLANTED_VISIBLE_START = 0.145; // height visible above ash right after planting
const PLANTED_VISIBLE_END = 0.022;   // charred stub remaining after 2 hours
const TRANSIENT_FLAME_DUR = 2.0;     // seconds the brief ignition flame lasts before smoldering

export class IncenseRitual {
  constructor(THREE, sceneManager, smokeEffect) {
    this.THREE = THREE;
    this.sm = sceneManager;
    this.smoke = smokeEffect;

    this.group = new THREE.Group();
    this.sm.scene.add(this.group);

    this.burnData = null;
    this.stickSlots = [];
    this.phase = 'idle'; // 'idle' | 'flying' | 'lighting' | 'burning'
    this.ritualTime = 0;
    this.sound = null;
    this.flickerTime = 0;

    this.glowTex = this._createGlowTexture();
    this.matchFlameMats = [];
    this.slotFlameMats = [];
    this.emberMats = [];
    this.charMats = [];
    this._warmupSlot = null;
    this._sharedCharGeo = null;
    this._sharedSlotFlameGeo = null;
    this._sharedBurnTipGeos = [];

    // Permanent shared ember light so NUM_POINT_LIGHTS never changes at runtime (prevents full-scene shader recompile!)
    this.emberLight = new THREE.PointLight('#ff5e18', 0.0, 0.52, 2.0);
    this.emberLight.position.set(
      CENSER_ASH_POS.x,
      CENSER_ASH_POS.y + PLANTED_VISIBLE_START + 0.014,
      CENSER_ASH_POS.z + 0.012
    );
    this.group.add(this.emberLight);

    this._buildMatchstick();
    this._buildSparks();
  }

  _createGlowTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0.0, 'rgba(255, 224, 152, 0.96)');
    grad.addColorStop(0.24, 'rgba(255, 118, 34, 0.65)');
    grad.addColorStop(0.58, 'rgba(220, 44, 8, 0.20)');
    grad.addColorStop(1.0, 'rgba(180, 20, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    const tex = new this.THREE.CanvasTexture(canvas);
    tex.colorSpace = this.THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  _createFlameMesh(radius, height, seed = 1.0, isCore = false, targetArray = this.slotFlameMats) {
    const { THREE } = this;
    const isSharedSlotFlame = targetArray === this.slotFlameMats;
    let geo;
    if (isSharedSlotFlame && this._sharedSlotFlameGeo) {
      geo = this._sharedSlotFlameGeo;
    } else {
      const pts = [];
      const steps = 18;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const r = Math.max(0.0001, radius * Math.sin(Math.pow(t, 0.56) * Math.PI) * (1.0 - t * 0.35));
        pts.push(new THREE.Vector2(r, t * height));
      }
      geo = new THREE.LatheGeometry(pts, 24);
      if (isSharedSlotFlame) this._sharedSlotFlameGeo = geo;
    }
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: seed },
        uIntensity: { value: 1.0 },
        uHeight: { value: height },
        uIsCore: { value: isCore ? 1.0 : 0.0 }
      },
      vertexShader: `
        uniform float uTime;
        uniform float uSeed;
        uniform float uHeight;
        varying float vH;
        varying vec3 vNormW;
        varying vec3 vPosW;
        void main() {
          float h = clamp(position.y / max(0.0001, uHeight), 0.0, 1.0);
          vH = h;
          vec3 p = position;
          float swayAmt = h * h * 0.0030;
          float t = uTime * 8.2 + uSeed * 4.3;
          p.x += (sin(t - h * 5.2) * 0.7 + sin(t * 2.1 - h * 9.0) * 0.3) * swayAmt;
          p.z += (cos(t * 0.9 - h * 4.6) * 0.65 + sin(t * 1.7 + h * 7.0) * 0.35) * swayAmt;
          p.y *= 0.94 + 0.14 * sin(t * 1.6 + uSeed);
          vec4 wp = modelMatrix * vec4(p, 1.0);
          vPosW = wp.xyz;
          vNormW = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSeed;
        uniform float uIntensity;
        uniform float uIsCore;
        varying float vH;
        varying vec3 vNormW;
        varying vec3 vPosW;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vPosW);
          float fres = pow(clamp(abs(dot(normalize(vNormW), viewDir)), 0.0, 1.0), 0.72);
          float lick = 0.76 + 0.24 * sin(vH * 14.0 - uTime * 16.0 + uSeed * 5.0);
          vec3 colBlue = vec3(0.24, 0.48, 1.0);
          vec3 colWhite = vec3(1.0, 0.95, 0.72);
          vec3 colGold = vec3(1.0, 0.56, 0.10);
          vec3 colRed = vec3(0.92, 0.16, 0.02);

          vec3 col;
          if (uIsCore > 0.5) {
            col = mix(colWhite, colGold, smoothstep(0.15, 0.85, vH));
          } else if (vH < 0.18) {
            col = mix(colBlue, colWhite, smoothstep(0.0, 0.18, vH));
          } else if (vH < 0.54) {
            col = mix(colWhite, colGold, smoothstep(0.18, 0.54, vH));
          } else {
            col = mix(colGold, colRed, smoothstep(0.54, 1.0, vH));
          }

          float env = smoothstep(0.0, 0.12, vH) * (1.0 - smoothstep(0.68, 1.0, vH));
          float alpha = fres * env * lick * uIntensity * (uIsCore > 0.5 ? 0.90 : 0.84);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(col * (1.15 + 0.22 * (1.0 - vH)), alpha);
        }
      `
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 10;
    targetArray.push(mat);
    return mesh;
  }

  _createBurnTipMesh(slotIndex = 0) {
    const { THREE } = this;
    // Craggy irregular crumbly ash-and-coal tip geometry matching flat bamboo stick cross-section (cached per slot)
    const tipH = 0.019;
    const seed = 2.7 + slotIndex * 4.1;
    let geo = this._sharedBurnTipGeos[slotIndex];
    if (!geo) {
      geo = new THREE.CylinderGeometry(0.0038, 0.0074, tipH, 20, 14, false);
      const pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i) * 0.34; // flatten to bamboo stick thickness
        const h01 = (y + tipH * 0.5) / tipH;
        const n1 = Math.sin(x * 780 + y * 540 + seed) * Math.cos(z * 620 + y * 410 - seed);
        const n2 = Math.sin(x * 1350 - y * 920 + seed * 1.7);
        const crag = (0.10 + 0.16 * h01) * (n1 * 0.65 + n2 * 0.35);
        x *= 1.0 + crag;
        z *= 1.0 + crag * 1.15;
        if (h01 > 0.92) {
          y += 0.0012 * n1;
        }
        pos.setXYZ(i, x, y, z);
      }
      geo.computeVertexNormals();
      this._sharedBurnTipGeos[slotIndex] = geo;
    }

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSeed: { value: seed }
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vPos;
        varying vec3 vNormal;
        void main() {
          vUv = uv;
          vPos = position;
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uSeed;
        varying vec2 vUv;
        varying vec3 vPos;
        varying vec3 vNormal;
        void main() {
          float h = clamp((vPos.y + 0.0095) / 0.019, 0.0, 1.0);
          float f1 = sin(vPos.x * 1100.0 + vPos.y * 850.0 + uSeed) * cos(vPos.z * 900.0 - vPos.y * 620.0);
          float f2 = sin(vPos.x * 2300.0 - vPos.y * 1900.0 + uSeed * 2.1);
          float grain = clamp(0.5 + 0.32 * f1 + 0.22 * f2, 0.0, 1.0);

          // Gentle room air draft breathing pulse across the glowing smoldering coal band
          float draft = 0.72 + 0.28 * sin(uTime * 2.4 + uSeed) + 0.14 * sin(uTime * 6.1 + uSeed * 1.7 + vPos.x * 180.0);

          vec3 sootBlack = vec3(0.055, 0.042, 0.036);
          vec3 coalDark  = vec3(0.36, 0.055, 0.008);
          vec3 coalBright = vec3(1.0, 0.36, 0.035);
          vec3 coalHot   = vec3(1.0, 0.70, 0.18);
          vec3 ashGrey   = vec3(0.56, 0.54, 0.51);
          vec3 ashWhite  = vec3(0.76, 0.74, 0.70);

          // Subtle crackle heat veins
          float crack = smoothstep(0.60, 0.90, grain);
          vec3 coalCol = mix(coalDark, coalBright, clamp(crack * 0.85 + 0.25, 0.0, 1.0) * draft);
          coalCol = mix(coalCol, coalHot, smoothstep(0.84, 0.98, grain) * clamp(draft - 0.15, 0.0, 1.0));

          // Porous pale-grey/white ash crust (酥松香灰) w/ dark micro-pores & faint ember peek-through
          vec3 ashCol = mix(ashGrey, ashWhite, grain);
          float pore = smoothstep(0.18, 0.02, grain);
          ashCol = mix(ashCol, sootBlack * 1.8, pore * 0.65);

          vec3 col;
          if (h < 0.22) {
            float t = smoothstep(0.0, 0.22, h);
            col = mix(sootBlack, coalCol, t);
          } else if (h < 0.62) {
            col = coalCol * (0.95 + 0.35 * draft);
          } else {
            float t = smoothstep(0.62, 0.80, h);
            float peek = smoothstep(0.82, 0.98, grain) * (1.0 - t) * draft;
            col = mix(coalCol, ashCol, t) + coalBright * peek * 0.55;
          }

          // Faint ambient diffuse shading on ash side so the tip reads as true 3D crumbly ash
          float shade = 0.68 + 0.32 * max(0.0, dot(normalize(vNormal), normalize(vec3(0.4, 0.7, 0.6))));
          if (h > 0.62) col *= shade;

          gl_FragColor = vec4(col, 1.0);
        }
      `
    });
    this.emberMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, STICK_FULL_HEIGHT * 0.5 + tipH * 0.36, 0);
    mesh.visible = false;
    return mesh;
  }

  _createWavyCharCollar(slotIndex = 0) {
    const { THREE } = this;
    if (!this._sharedCharGeo) {
      this._sharedCharGeo = new THREE.BoxGeometry(0.0156, 0.024, 0.0039);
    }
    const geo = this._sharedCharGeo;
    const seed = 1.4 + slotIndex * 3.1;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uSeed: { value: seed }
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uSeed;
        varying vec2 vUv;
        void main() {
          // Organic jagged wavy scorch line (zero straight rectangular edge!)
          float wave =
            0.09 * sin(vUv.x * 19.0 + uSeed) +
            0.055 * sin(vUv.x * 43.0 - uSeed * 1.9) +
            0.03 * cos(vUv.x * 89.0 + uSeed * 0.7);
          float h = vUv.y + wave;
          float blackMask = smoothstep(0.42, 0.72, h);
          float scorchMask = smoothstep(0.14, 0.48, h) * (1.0 - blackMask * 0.6);
          vec3 charCol = vec3(0.045, 0.032, 0.026);
          vec3 toastCol = vec3(0.24, 0.11, 0.05);
          vec3 glowRim = vec3(0.88, 0.24, 0.03);
          float emberLine = smoothstep(0.86, 0.99, h);
          vec3 col = mix(toastCol, charCol, blackMask);
          col = mix(col, glowRim, emberLine * 0.75);
          float alpha = clamp(scorchMask * 0.78 + blackMask * 0.96, 0.0, 1.0);
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
    this.charMats.push(mat);

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, STICK_FULL_HEIGHT * 0.5 - 0.0085, 0);
    mesh.visible = false;
    return mesh;
  }

  _createGlowSprite(size, opacity = 0.36) {
    const { THREE } = this;
    const mat = new THREE.SpriteMaterial({
      map: this.glowTex,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(size, size, 1);
    sp.renderOrder = 9;
    return sp;
  }

  _buildMatchstick() {
    const { THREE } = this;
    const g = new THREE.Group();
    g.visible = false;

    const wood = new THREE.Mesh(
      new THREE.BoxGeometry(0.0042, 0.0042, 0.086),
      new THREE.MeshStandardMaterial({ color: '#c49d6a', roughness: 0.82 })
    );
    wood.position.set(0, 0, 0.043);
    g.add(wood);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.0050, 14, 12),
      new THREE.MeshStandardMaterial({
        color: '#6e1912',
        emissive: '#ff5210',
        emissiveIntensity: 1.8,
        roughness: 0.58
      })
    );
    g.add(head);

    const flameOuter = this._createFlameMesh(0.0085, 0.036, 1.3, false, this.matchFlameMats);
    flameOuter.position.set(0, 0.001, 0);
    g.add(flameOuter);

    const flameInner = this._createFlameMesh(0.0042, 0.020, 2.7, true, this.matchFlameMats);
    flameInner.position.set(0, 0.002, 0);
    g.add(flameInner);

    const glow = this._createGlowSprite(0.056, 0.62);
    glow.position.set(0, 0.016, 0);
    g.add(glow);

    // Attached directly to this.group (NOT matchGroup) so toggling matchGroup.visible never changes NUM_POINT_LIGHTS
    const light = new THREE.PointLight('#ff9a38', 0.0, 1.0, 1.8);
    light.position.set(0, 0.022, 0);
    this.group.add(light);

    this.matchGroup = g;
    this.matchFlameOuter = flameOuter;
    this.matchFlameInner = flameInner;
    this.matchGlow = glow;
    this.matchLight = light;
    this.group.add(g);
  }

  _buildSparks() {
    const { THREE } = this;
    this.sparkCount = 24;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(this.sparkCount * 3);
    const seed = new Float32Array(this.sparkCount);
    const emitter = new Float32Array(this.sparkCount);
    const life = new Float32Array(this.sparkCount);

    for (let i = 0; i < this.sparkCount; i++) {
      seed[i] = Math.random() * 100.0;
      emitter[i] = i % 3;
      life[i] = i / this.sparkCount;
      pos[i * 3 + 0] = CENSER_ASH_POS.x;
      pos[i * 3 + 1] = CENSER_ASH_POS.y;
      pos[i * 3 + 2] = CENSER_ASH_POS.z;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
    geo.setAttribute('aEmitter', new THREE.BufferAttribute(emitter, 1));
    geo.setAttribute('aLife', new THREE.BufferAttribute(life, 1));

    const defaultOrigins = [
      new THREE.Vector3(CENSER_ASH_POS.x, CENSER_ASH_POS.y, CENSER_ASH_POS.z),
      new THREE.Vector3(CENSER_ASH_POS.x, CENSER_ASH_POS.y, CENSER_ASH_POS.z),
      new THREE.Vector3(CENSER_ASH_POS.x, CENSER_ASH_POS.y, CENSER_ASH_POS.z)
    ];

    this.sparkMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOrigins: { value: defaultOrigins },
        uActives: { value: [0.0, 0.0, 0.0] }
      },
      vertexShader: `
        attribute float aSeed;
        attribute float aEmitter;
        attribute float aLife;
        uniform float uTime;
        uniform vec3 uOrigins[3];
        uniform float uActives[3];
        varying float vLife;
        varying float vActive;
        void main() {
          int idx = int(aEmitter + 0.5);
          vec3 orig = uOrigins[0];
          float isOn = uActives[0];
          if (idx == 1) {
            orig = uOrigins[1];
            isOn = uActives[1];
          } else if (idx == 2) {
            orig = uOrigins[2];
            isOn = uActives[2];
          }
          float speed = 0.22 + fract(aSeed * 0.13) * 0.20;
          float t = fract(aLife + uTime * speed);
          vLife = t;
          vActive = isOn;
          vec3 p = orig;
          p.y += 0.008 + t * (0.075 + fract(aSeed * 0.27) * 0.065);
          float swirl = t * 7.0 + uTime * 1.9 + aSeed;
          float rad = (0.003 + t * 0.015) * (0.6 + 0.4 * fract(aSeed * 0.41));
          p.x += sin(swirl) * rad;
          p.z += cos(swirl * 1.1) * rad * 0.8;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (3.4 + 2.2 * (1.0 - t)) * (0.65 / max(0.3, -mv.z)) * isOn;
        }
      `,
      fragmentShader: `
        varying float vLife;
        varying float vActive;
        void main() {
          if (vActive < 0.5) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          float core = smoothstep(0.5, 0.06, d);
          vec3 colHot = vec3(1.0, 0.72, 0.30);
          vec3 colCool = vec3(0.95, 0.22, 0.03);
          vec3 col = mix(colHot, colCool, smoothstep(0.0, 0.75, vLife));
          float alpha = core * smoothstep(0.0, 0.12, vLife) * (1.0 - smoothstep(0.40, 1.0, vLife)) * 0.80;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
    this.sparkPoints = new THREE.Points(geo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.sparkPoints.raycast = () => {};
    this.sparkPoints.renderOrder = 11;
    this.group.add(this.sparkPoints);
  }

  _clearVisuals() {
    for (const slot of this.stickSlots) {
      if (slot.root) this.group.remove(slot.root);
    }
    this.stickSlots = [];
    this.slotFlameMats = [];
    this.emberMats = [];
    this.charMats = [];
    this.matchGroup.visible = false;
    this.matchLight.intensity = 0;
    this.emberLight.intensity = 0;
    this.sparkMat.uniforms.uActives.value = [0.0, 0.0, 0.0];
  }

  prepareWarmup(sampleStickData) {
    if (!sampleStickData || this._warmupSlot) return;
    // Full-scale in-frustum placement right at the censer while the loading overlay is opaque so ANGLE/D3D11
    // compiles real fragment PSOs, clipped PBR + clipped shadow-depth shaders, and smoke/spark shaders.
    const slot = this._buildSlotVisual(
      sampleStickData,
      SLOT_CONFIGS[0],
      new this.THREE.Vector3(CENSER_ASH_POS.x, CENSER_ASH_POS.y + 0.02, CENSER_ASH_POS.z),
      new this.THREE.Quaternion(),
      0
    );
    slot.root.scale.set(1, 1, 1);
    slot.ember.visible = true;
    slot.charCollar.visible = true;
    slot.flame.visible = true;
    slot.flame.material.uniforms.uIntensity.value = 0.9;
    slot.glowSprite.visible = true;
    this._warmupSlot = slot;

    this.matchGroup.visible = true;
    this.matchGroup.position.set(CENSER_ASH_POS.x, CENSER_ASH_POS.y + 0.16, CENSER_ASH_POS.z);
    this.matchGroup.scale.set(1, 1, 1);
    this.matchLight.position.set(CENSER_ASH_POS.x, CENSER_ASH_POS.y + 0.18, CENSER_ASH_POS.z);
    this.matchLight.intensity = 1.5;
    this.emberLight.intensity = 0.35;

    const p = new this.THREE.Vector3(CENSER_ASH_POS.x, CENSER_ASH_POS.y + 0.15, CENSER_ASH_POS.z);
    this.smoke.setEmitters([p, p, p], [true, true, true]);
    const spArr = this.sparkMat.uniforms.uOrigins.value;
    for (let i = 0; i < 3; i++) spArr[i].copy(p);
    this.sparkMat.uniforms.uActives.value = [1.0, 1.0, 1.0];
  }

  cleanupWarmup() {
    if (this._warmupSlot) {
      this.group.remove(this._warmupSlot.root);
      this._warmupSlot = null;
    }
    this.slotFlameMats = [];
    this.emberMats = [];
    this.charMats = [];
    this.stickSlots = [];
    this.matchGroup.visible = false;
    this.matchGroup.position.set(0, 0, 0);
    this.matchGroup.scale.set(1, 1, 1);
    this.matchLight.intensity = 0;
    this.emberLight.intensity = 0;
    this.sparkMat.uniforms.uActives.value = [0.0, 0.0, 0.0];
    this.phase = 'idle';
    this.burnData = null;
    this.smoke.resetDefaultEmitter();
  }

  _buildSlotVisual(stickData, slotCfg, startPos, startQuat, slotIndex = 0) {
    const { THREE } = this;
    const root = new THREE.Group();

    const stickVisual = this.sm.createBurningStickVisual(stickData);
    stickVisual.position.set(0, 0, 0);
    root.add(stickVisual);

    const ember = this._createBurnTipMesh(slotIndex);
    root.add(ember);

    const charCollar = this._createWavyCharCollar(slotIndex);
    root.add(charCollar);

    // Transient brief ignition flame (flares for ~2s on match contact, then extinguishes into smoldering coal!)
    const flame = this._createFlameMesh(0.0042, 0.020, 3.1 + slotIndex * 1.9, false, this.slotFlameMats);
    flame.position.set(0, STICK_FULL_HEIGHT * 0.5 + 0.008, 0);
    flame.visible = false;
    root.add(flame);

    // Subtle warm red-orange smoldering ember bloom halo
    const glowSprite = this._createGlowSprite(0.024, 0.36);
    glowSprite.position.set(0, STICK_FULL_HEIGHT * 0.5 + 0.008, 0.003);
    glowSprite.visible = false;
    root.add(glowSprite);

    const endQuat = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(slotCfg.tiltX, 0, slotCfg.tiltZ, 'XYZ')
    );

    const basePos = new THREE.Vector3(
      CENSER_ASH_POS.x + slotCfg.dx,
      CENSER_ASH_POS.y,
      CENSER_ASH_POS.z + slotCfg.dz
    );

    root.position.copy(startPos);
    root.quaternion.copy(startQuat);
    this.group.add(root);

    return {
      stickData,
      root,
      ember,
      charCollar,
      flame,
      glowSprite,
      basePos,
      endQuat,
      startPos: startPos.clone(),
      startQuat: startQuat.clone(),
      lit: false,
      litAt: 0,
      litSfxPlayed: false
    };
  }

  _positionSlotAtProgress(slot, progress) {
    const p = Math.max(0, Math.min(1, progress));
    const visH = PLANTED_VISIBLE_START + (PLANTED_VISIBLE_END - PLANTED_VISIBLE_START) * p;
    const up = new this.THREE.Vector3(0, 1, 0).applyQuaternion(slot.endQuat);
    const tipDistFromCenter = STICK_FULL_HEIGHT * 0.5;
    slot.root.position.copy(slot.basePos).addScaledVector(up, visH - tipDistFromCenter);
    slot.root.quaternion.copy(slot.endQuat);
  }

  _getEmberWorldPos(slot) {
    const p = new this.THREE.Vector3(0, STICK_FULL_HEIGHT * 0.5 + 0.009, 0);
    slot.root.localToWorld(p);
    return p;
  }

  _syncSmokeAndSparkEmitters() {
    const origins = [];
    const actives = [];
    for (let i = 0; i < 3; i++) {
      const slot = this.stickSlots[i];
      if (slot && slot.lit) {
        origins.push(this._getEmberWorldPos(slot));
        actives.push(true);
      } else {
        origins.push(new this.THREE.Vector3(CENSER_ASH_POS.x, CENSER_ASH_POS.y + 0.01, CENSER_ASH_POS.z));
        actives.push(false);
      }
    }
    this.smoke.setEmitters(origins, actives);

    const spArr = this.sparkMat.uniforms.uOrigins.value;
    const spAct = this.sparkMat.uniforms.uActives.value;
    for (let i = 0; i < 3; i++) {
      spArr[i].copy(origins[i]);
      spAct[i] = actives[i] ? 1.0 : 0.0;
    }
  }

  restoreIfActive() {
    // HARD INVARIANT: The censer MUST ALWAYS start 100% empty & smokeless on every load/refresh.
    // Clean any legacy persisted burning keys and never auto-restore burning sticks on startup.
    try {
      for (const k of LEGACY_STORAGE_KEYS) {
        localStorage.removeItem(k);
      }
    } catch {
      // ignore storage access errors
    }
    this._clearVisuals();
    this.smoke.resetDefaultEmitter();
    this.burnData = null;
    this.phase = 'idle';
    return false;
  }

  startRitual(stickDataList, startPositions = [], sound = null) {
    if (!stickDataList || stickDataList.length !== 3) return;
    this._clearVisuals();
    this.sound = sound;

    // In-memory only for the current running wallpaper session (never persisted across reloads).
    this.burnData = {
      stickIds: stickDataList.map((s) => s.id),
      startedAt: Date.now(),
      durationMs: BURN_DURATION_MS
    };

    for (let i = 0; i < 3; i++) {
      const sp = startPositions[i]
        ? startPositions[i].clone()
        : new this.THREE.Vector3((i - 1) * 0.068, 0.02, 0.21);
      const sq = new this.THREE.Quaternion().setFromEuler(new this.THREE.Euler(-Math.PI * 0.5, 0, 0));
      const slot = this._buildSlotVisual(stickDataList[i], SLOT_CONFIGS[i], sp, sq, i);
      this.stickSlots.push(slot);
    }

    this.phase = 'flying';
    this.ritualTime = 0;
    this.smoke.resetDefaultEmitter();
  }

  update(dt) {
    if (this.phase === 'idle') return;
    this.flickerTime += dt;

    for (const fm of this.matchFlameMats) fm.uniforms.uTime.value = this.flickerTime;
    for (const fm of this.slotFlameMats) fm.uniforms.uTime.value = this.flickerTime;
    for (const em of this.emberMats) em.uniforms.uTime.value = this.flickerTime;
    this.sparkMat.uniforms.uTime.value = this.flickerTime;

    if (this.phase === 'flying') {
      this.ritualTime += dt;
      const t = Math.min(1, this.ritualTime / 1.05);
      const ease = 1 - Math.pow(1 - t, 3);
      for (const slot of this.stickSlots) {
        const up = new this.THREE.Vector3(0, 1, 0).applyQuaternion(slot.endQuat);
        const endPos = slot.basePos.clone().addScaledVector(up, PLANTED_VISIBLE_START - STICK_FULL_HEIGHT * 0.5);
        slot.root.position.lerpVectors(slot.startPos, endPos, ease);
        slot.root.position.y += Math.sin(ease * Math.PI) * 0.14;
        slot.root.quaternion.slerpQuaternions(slot.startQuat, slot.endQuat, ease);
      }
      if (t >= 1) {
        this.phase = 'lighting';
        this.ritualTime = 0;
        this.matchGroup.visible = true;
      }
      return;
    }

    if (this.phase === 'lighting') {
      this.ritualTime += dt;
      const rt = this.ritualTime;

      const fPulse = 0.88 + 0.16 * Math.sin(this.flickerTime * 24.0) + 0.09 * Math.cos(this.flickerTime * 39.0);
      this.matchGlow.scale.set(0.056 * fPulse, 0.056 * fPulse, 1);
      this.matchGlow.material.opacity = 0.58 * fPulse;
      this.matchLight.intensity = 2.0 * fPulse;

      const { THREE } = this;
      const tips = this.stickSlots.map((s) => this._getEmberWorldPos(s));
      const entryPos = new THREE.Vector3(0.46, 0.34, 0.02);
      const exitPos = new THREE.Vector3(0.48, 0.36, 0.04);

      if (rt < 0.40) {
        const u = rt / 0.40;
        this.matchGroup.position.lerpVectors(entryPos, tips[0], 1 - Math.pow(1 - u, 3));
      } else if (rt < 1.00) {
        this.matchGroup.position.copy(tips[0]).add(new THREE.Vector3(0.004, 0.003, 0.006));
        if (!this.stickSlots[0].lit) this._igniteSlot(0);
      } else if (rt < 1.60) {
        const u = Math.min(1, (rt - 1.00) / 0.25);
        this.matchGroup.position.lerpVectors(tips[0], tips[1], u).add(new THREE.Vector3(0.003, 0.004, 0.006));
        if (rt > 1.22 && !this.stickSlots[1].lit) this._igniteSlot(1);
      } else if (rt < 2.20) {
        const u = Math.min(1, (rt - 1.60) / 0.25);
        this.matchGroup.position.lerpVectors(tips[1], tips[2], u).add(new THREE.Vector3(0.003, 0.004, 0.006));
        if (rt > 1.82 && !this.stickSlots[2].lit) this._igniteSlot(2);
      } else if (rt < 2.80) {
        const u = (rt - 2.20) / 0.60;
        this.matchGroup.position.lerpVectors(tips[2], exitPos, u * u);
      } else {
        this.matchGroup.visible = false;
        this.matchLight.intensity = 0;
        this.phase = 'burning';
      }
      this.matchLight.position.set(
        this.matchGroup.position.x,
        this.matchGroup.position.y + 0.022,
        this.matchGroup.position.z
      );
      if (!this.matchGroup.visible) this.matchLight.intensity = 0;
      this.matchGroup.rotation.set(0.32, -0.58, 0.14);
      this._pulseEmbers();
      this._syncSmokeAndSparkEmitters();
      return;
    }

    if (this.phase === 'burning' && this.burnData) {
      const elapsed = Date.now() - this.burnData.startedAt;
      const prog = Math.min(1, Math.max(0, elapsed / this.burnData.durationMs));
      for (const slot of this.stickSlots) {
        this._positionSlotAtProgress(slot, prog);
      }
      if (prog >= 1) {
        for (const slot of this.stickSlots) {
          slot.lit = false;
          slot.ember.visible = false;
          slot.flame.visible = false;
          slot.glowSprite.visible = false;
        }
        this.emberLight.intensity = 0;
        this.matchLight.intensity = 0;
        this.sparkMat.uniforms.uActives.value = [0.0, 0.0, 0.0];
        this.smoke.resetDefaultEmitter();
        this.burnData = null;
        this.phase = 'idle';
        return;
      }
      this._pulseEmbers();
      this._syncSmokeAndSparkEmitters();
    }
  }

  _igniteSlot(idx) {
    const slot = this.stickSlots[idx];
    if (!slot) return;
    slot.lit = true;
    slot.litAt = this.flickerTime;
    slot.ember.visible = true;
    slot.charCollar.visible = true;
    slot.flame.visible = true;
    slot.glowSprite.visible = true;
    if (this.sound && !slot.litSfxPlayed) {
      slot.litSfxPlayed = true;
      this.sound.playPick(0.38, 0.45);
    }
  }

  _pulseEmbers() {
    let litCount = 0;
    const avgPos = new this.THREE.Vector3();
    for (let i = 0; i < this.stickSlots.length; i++) {
      const slot = this.stickSlots[i];
      if (!slot.lit) continue;
      litCount += 1;
      avgPos.add(this._getEmberWorldPos(slot));

      const sinceLit = this.flickerTime - slot.litAt;
      // Transient ignition flame flares softly then dies down into pure smoldering coal!
      if (sinceLit < TRANSIENT_FLAME_DUR) {
        const fade = Math.max(0, 1.0 - sinceLit / TRANSIENT_FLAME_DUR);
        const smooth = fade * fade * (3.0 - 2.0 * fade);
        slot.flame.visible = smooth > 0.02;
        slot.flame.material.uniforms.uIntensity.value = smooth * 0.92;
        slot.flame.scale.set(0.75 + 0.25 * smooth, 0.35 + 0.65 * smooth, 0.75 + 0.25 * smooth);
      } else if (slot.flame.visible) {
        slot.flame.visible = false;
      }

      const p = 0.80 + 0.20 * Math.sin(this.flickerTime * 3.1 + i * 2.1) + 0.09 * Math.cos(this.flickerTime * 7.8 + i);
      slot.glowSprite.material.opacity = 0.34 * p;
      slot.glowSprite.scale.set(0.024 * (0.94 + 0.10 * p), 0.024 * (0.94 + 0.10 * p), 1);
    }
    if (litCount > 0) {
      avgPos.multiplyScalar(1 / litCount);
      this.emberLight.position.set(avgPos.x, avgPos.y + 0.004, avgPos.z + 0.012);
      const p = 0.80 + 0.20 * Math.sin(this.flickerTime * 3.1) + 0.09 * Math.cos(this.flickerTime * 7.8);
      this.emberLight.intensity = 0.38 * (litCount / 3) * p;
    } else {
      this.emberLight.intensity = 0;
    }
  }
}
