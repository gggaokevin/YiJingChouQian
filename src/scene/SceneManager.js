/**
 * Three.js Scene Manager (v5: Ancient Chinese Cottage Interior + Precise 10° ⇄ 60° Camera Switch).
 *   - Idle / Shaking view (`idle`): strict 10° elevation revealing the antique fortune cylinder
 *     AND the full Chinese ancient wooden study cottage behind it.
 *   - Reading view (`pick`): smoothly transitions to strict 60° high-angle overhead shot so the
 *     3 drawn light-wood sticks (bold red square tail + triangle tip) are crystal clear to read.
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { StickTextureFactory } from './StickTextureAtlas.js';
import { SmokeEffect } from './SmokeEffect.js';
import { StudyDisplays } from './StudyDisplays.js';
import { IncenseRitual } from './IncenseRitual.js';
import { BaZiLetter } from './BaZiLetter.js';

function createStudyEnvironment(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#21170f');

  const addEmitter = (w, h, color, intensity, pos) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity) })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
  };

  // Warm rice-paper window key
  addEmitter(4.6, 3.4, '#ffecd0', 2.8, [3.2, 2.8, 2.6]);
  // Soft cool upper skylight rim
  addEmitter(5.5, 3.0, '#b9cce8', 0.95, [-2.8, 3.4, -2.0]);
  // Warm antique lantern accent
  addEmitter(2.2, 2.2, '#ffbe6e', 2.1, [2.2, 2.2, -3.2]);
  // Warm rosewood desk & wall bounce
  addEmitter(6.0, 4.0, '#6e4222', 0.65, [0.0, -3.2, 0.5]);
  addEmitter(6.0, 3.5, '#583820', 0.55, [-3.6, 1.0, 1.8]);

  const rt = pmrem.fromScene(envScene, 0.045);
  pmrem.dispose();
  return rt.texture;
}

export class SceneManager {
  constructor(canvas, initialConfig) {
    this.canvas = canvas;
    this.config = { ...initialConfig };
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#1d150e');
    // Very light atmospheric fog so the ancient wooden cottage interior (2m back) stays crisp & inviting!
    this.scene.fog = new THREE.FogExp2('#1d150e', 0.11);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance'
    });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.localClippingEnabled = true;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.envMap = createStudyEnvironment(this.renderer);
    this.scene.environment = this.envMap;

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 16);
    this.camPreset = 'idle';
    this.inspectTarget = new THREE.Vector3();
    this.inspectPos = new THREE.Vector3();

    this.lastCssW = 0;
    this.lastCssH = 0;
    this.lastDpr = 0;

    // Exact 10° elevation (idle / shaking: showcases the ancient Chinese wooden cottage!)
    // and exact 60° elevation (pick / reading: crisp overhead view of dropped sticks!)
    const deg10 = THREE.MathUtils.degToRad(10);
    const d10 = 0.74;
    this.idleLookY = 0.140;
    this.idleLookZ = 0.0;
    this.idleDistY = d10 * Math.sin(deg10);
    this.idleDistZ = d10 * Math.cos(deg10);

    const deg60 = THREE.MathUtils.degToRad(60);
    const d60 = 0.56;
    this.pickLookY = 0.015;
    this.pickLookZ = 0.228;
    this.pickDistY = d60 * Math.sin(deg60);
    this.pickDistZ = d60 * Math.cos(deg60);

    this.curCamPos = this._getPresetPos('idle');
    this.curCamTarget = this._getPresetTarget('idle');

    this.stickTextures = new StickTextureFactory(THREE);
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath('./draco/');
    this.dracoLoader.setDecoderConfig({ type: 'wasm' });
    this.loader = new GLTFLoader();
    this.loader.setDRACOLoader(this.dracoLoader);
    this.lights = {};
    this.isNightActive = false;
    this.flickerTime = 0;

    this.tubeGroup = new THREE.Group();
    this.scene.add(this.tubeGroup);

    this.tubeInstancedMeshes = [];
    this.stickPartDefs = [];

    this.stickGroup = new THREE.Group();
    this.scene.add(this.stickGroup);
    this.detailedStickCache = new Map();

    this.jiaobeiGroup = new THREE.Group();
    this.scene.add(this.jiaobeiGroup);

    // Aligned with bronze tripod censer ash center
    this.smoke = new SmokeEffect(THREE, { x: 0.225, y: 0.086, z: -0.145 });
    this.smoke.setEnabled(this.config.enableSmoke);
    this.scene.add(this.smoke.group);

    this.studyDisplays = new StudyDisplays(THREE);
    this.incenseRitual = new IncenseRitual(THREE, this, this.smoke);
    this.baZiLetter = new BaZiLetter(THREE, this.renderer);
    this.scene.add(this.baZiLetter.group);

    this._setupLights();
    this.applyLightingMode(this.config.lightingMode);
    this.syncViewportSize(true);

    if (typeof ResizeObserver === 'function') {
      this._ro = new ResizeObserver(() => this.syncViewportSize(false));
      this._ro.observe(this.canvas);
    }
  }

  _getSafeShiftX() {
    const pct = Math.max(0, Math.min(40, this.config.safeLeftPct || 0));
    if (pct <= 25) return 0;
    return -((pct - 25) / 100) * 0.65;
  }

  _getPresetPos(preset) {
    const sx = this._getSafeShiftX();
    if (preset === 'pick') {
      return new THREE.Vector3(sx * 0.85, this.pickLookY + this.pickDistY, this.pickLookZ + this.pickDistZ);
    }
    if (preset === 'bazi') {
      return this.baZiLetter.getCameraFraming().pos;
    }
    if (preset === 'inspect') {
      return this.inspectPos.clone();
    }
    return new THREE.Vector3(sx, this.idleLookY + this.idleDistY, this.idleLookZ + this.idleDistZ);
  }

  _getPresetTarget(preset) {
    const sx = this._getSafeShiftX();
    if (preset === 'pick') {
      return new THREE.Vector3(sx * 0.85, this.pickLookY, this.pickLookZ);
    }
    if (preset === 'bazi') {
      return this.baZiLetter.getCameraFraming().target;
    }
    if (preset === 'inspect') {
      return this.inspectTarget.clone();
    }
    return new THREE.Vector3(sx, this.idleLookY, this.idleLookZ);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight('#f5e5c8', '#332216', 0.62);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight('#ffdfb0', 2.25);
    key.position.set(0.85, 1.15, 0.95);
    key.castShadow = true;
    const isMobileGpu = Math.min(window.innerWidth || 1280, window.innerHeight || 720) < 600;
    key.shadow.mapSize.set(isMobileGpu ? 512 : 1024, isMobileGpu ? 512 : 1024);
    key.shadow.camera.near = 0.2;
    key.shadow.camera.far = 3.6;
    key.shadow.camera.left = -0.52;
    key.shadow.camera.right = 0.52;
    key.shadow.camera.top = 0.52;
    key.shadow.camera.bottom = -0.52;
    key.shadow.bias = -0.0005;
    key.shadow.normalBias = 0.012;
    this.scene.add(key);

    const rim = new THREE.DirectionalLight('#a9bfe2', 0.82);
    rim.position.set(-0.72, 0.62, -0.56);
    this.scene.add(rim);

    // Warm study cottage interior light illuminating window lattice, scroll painting & display shelf
    const roomLight = new THREE.PointLight('#ffcf8e', 2.2, 6.0, 1.4);
    roomLight.position.set(0.35, 0.68, -1.15);
    this.scene.add(roomLight);

    // Subtle hanging lantern warm glow (right upper back)
    const lantern = new THREE.PointLight('#ffad52', 1.4, 4.5, 1.5);
    lantern.position.set(0.68, 0.88, -1.35);
    this.scene.add(lantern);

    const candle = new THREE.PointLight('#ffbc70', 0.0, 2.8, 1.6);
    candle.position.set(0.32, 0.28, 0.14);
    this.scene.add(candle);

    const readFill = new THREE.PointLight('#ffefd6', 0.35, 2.0, 1.5);
    readFill.position.set(0.02, 0.42, 0.28);
    this.scene.add(readFill);

    this.lights = { hemi, key, rim, roomLight, lantern, candle, readFill };
  }

  _computeNight(mode) {
    if (mode === 'night') return true;
    if (mode === 'day') return false;
    const h = new Date().getHours() + new Date().getMinutes() / 60;
    return h < 6 || h >= 18.5;
  }

  applyLightingMode(mode) {
    this.config.lightingMode = mode;
    const night = this._computeNight(mode);
    this.isNightActive = night;

    if (night) {
      this.scene.background.set('#110d09');
      this.scene.fog.color.set('#110d09');
      this.scene.fog.density = 0.16;
      this.scene.environmentIntensity = 0.48;
      this.lights.hemi.intensity = 0.28;
      this.lights.hemi.color.set('#8997b4');
      this.lights.key.intensity = 0.88;
      this.lights.key.color.set('#ffc480');
      this.lights.rim.intensity = 0.56;
      this.lights.roomLight.intensity = 1.70;
      this.lights.lantern.intensity = 2.65;
      this.lights.candle.intensity = 1.35;
      this.lights.readFill.intensity = 0.26;
      this.renderer.toneMappingExposure = 1.06;
    } else {
      this.scene.background.set('#221912');
      this.scene.fog.color.set('#221912');
      this.scene.fog.density = 0.11;
      this.scene.environmentIntensity = 0.88;
      this.lights.hemi.intensity = 0.68;
      this.lights.hemi.color.set('#f8ecd4');
      this.lights.key.intensity = 2.35;
      this.lights.key.color.set('#ffebd0');
      this.lights.rim.intensity = 0.85;
      this.lights.roomLight.intensity = 2.60;
      this.lights.lantern.intensity = 1.15;
      this.lights.candle.intensity = 0.0;
      this.lights.readFill.intensity = 0.22;
      this.renderer.toneMappingExposure = 1.12;
    }
    this.smoke.setNightMode(night);
    if (this.studyDisplays) this.studyDisplays.setLightingMode(mode);
  }

  setSafeLeftPct(pct) {
    this.config.safeLeftPct = Math.max(0, Math.min(40, pct));
    this.syncViewportSize(false);
  }

  setSmokeEnabled(enabled) {
    this.config.enableSmoke = Boolean(enabled);
    this.smoke.setEnabled(this.config.enableSmoke);
  }

  syncViewportSize(force = false) {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width || window.innerWidth));
    const h = Math.max(1, Math.round(rect.height || window.innerHeight));
    const isMobileGpu = Math.min(w, h) < 600;
    const dpr = Math.min(window.devicePixelRatio || 1, isMobileGpu ? 1.5 : 2);

    if (!force && w === this.lastCssW && h === this.lastCssH && dpr === this.lastDpr) {
      return;
    }
    this.lastCssW = w;
    this.lastCssH = h;
    this.lastDpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.clearViewOffset();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  resize() {
    this.syncViewportSize(false);
  }

  _boostMaterialTextures(mat) {
    if (!mat) return;
    const maxAniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy() || 1);
    const maps = [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap];
    for (const tex of maps) {
      if (tex) {
        tex.anisotropy = maxAniso;
        tex.needsUpdate = true;
      }
    }
  }

  async _loadStudioHDRI() {
    try {
      const rgbeLoader = new RGBELoader();
      const hdrTex = await rgbeLoader.loadAsync('./env/studio.hdr');
      hdrTex.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      pmrem.compileEquirectangularShader();
      const envRT = pmrem.fromEquirectangular(hdrTex);
      hdrTex.dispose();
      pmrem.dispose();
      if (this.envMap) this.envMap.dispose();
      this.envMap = envRT.texture;
      this.scene.environment = this.envMap;
      this.applyLightingMode(this.config.lightingMode);
    } catch {
      // Keep fallback environment
    }
  }

  async loadAssets(onProgress = null) {
    const progressMap = new Map();
    const reportProgress = (url, ev) => {
      if (!onProgress || !ev) return;
      if (ev.lengthComputable && ev.total > 0) {
        progressMap.set(url, { loaded: ev.loaded, total: ev.total });
      }
      let loadedSum = 0;
      let totalSum = 0;
      for (const item of progressMap.values()) {
        loadedSum += item.loaded;
        totalSum += item.total;
      }
      if (totalSum > 0) {
        onProgress(Math.min(99, Math.round((loadedSum / totalSum) * 100)));
      }
    };

    const loadGLB = (url, track = false) =>
      new Promise((resolve, reject) => {
        this.loader.load(
          url,
          (gltf) => {
            if (track && progressMap.has(url)) {
              const item = progressMap.get(url);
              progressMap.set(url, { loaded: item.total, total: item.total });
            }
            resolve(gltf);
          },
          track ? (ev) => reportProgress(url, ev) : undefined,
          reject
        );
      });

    // Critical first-paint assets (all 5 lightweight Draco+WebP GLBs ~1.25 MB total so nothing decodes during first shake)
    const [envGltf, qtGltf, stickGltf, jbGltf, weightGltf] = await Promise.all([
      loadGLB('./models/table_env.glb', true),
      loadGLB('./models/qiantong.glb', true),
      loadGLB('./models/stick.glb', true),
      loadGLB('./models/jiaobei.glb', true),
      loadGLB('./models/bagua_weight.glb', true),
      this.stickTextures.loadBaseBambooImage('./textures/bamboo_stick_diff.webp')
    ]);
    if (onProgress) onProgress(100);

    envGltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.receiveShadow = true;
        obj.castShadow = obj.name.includes('Censer') || obj.name.includes('Paperweight');
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => this._boostMaterialTextures(m));
        obj.updateMatrix();
        obj.matrixAutoUpdate = false;
      }
    });
    this.studyDisplays.bindToEnvironment(envGltf.scene);
    this.scene.add(envGltf.scene);

    qtGltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => this._boostMaterialTextures(m));
      }
    });
    this.tubeGroup.add(qtGltf.scene);

    const parts = [];
    stickGltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        parts.push({
          geometry: obj.geometry,
          material: obj.material,
          name: obj.material && obj.material.name ? obj.material.name : obj.name
        });
      }
    });
    this.stickPartDefs = parts;

    jbGltf.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => this._boostMaterialTextures(m));
      }
    });
    this.jiaobeiProtoScene = jbGltf.scene;

    if (weightGltf && weightGltf.scene) {
      weightGltf.scene.traverse((obj) => {
        if (obj.isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => this._boostMaterialTextures(m));
        }
      });
      this.baZiLetter.setWeightModel(weightGltf.scene);
    }

    return { stickPartCount: parts.length };
  }

  async loadSecondaryAssets() {
    // All secondary GLBs (jiaobei.glb, bagua_weight.glb) are now loaded upfront in loadAssets()
    // to prevent Draco/WebP decoding and shader compiles during the first shake.
  }

  initTubeInstancedSticks(count) {
    for (const im of this.tubeInstancedMeshes) {
      this.tubeGroup.remove(im);
      im.dispose();
    }
    this.tubeInstancedMeshes = [];

    const plainTex = this.stickTextures.getPlainBambooTexture();
    const { normalMap, roughnessMap, redTailMap } = this.stickTextures.getSharedPBRMaps();
    const color = new THREE.Color();

    for (const part of this.stickPartDefs) {
      const isFront = part.name && part.name.includes('StickFront');
      const isRedTail = part.name && part.name.includes('RedTail');
      let mat;
      if (isFront) {
        mat = new THREE.MeshStandardMaterial({
          map: plainTex,
          normalMap: normalMap || null,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: roughnessMap || null,
          roughness: roughnessMap ? 0.96 : 0.48,
          metalness: 0.02
        });
      } else if (isRedTail) {
        mat = new THREE.MeshPhysicalMaterial({
          map: redTailMap || null,
          color: new THREE.Color(redTailMap ? '#ffffff' : '#7b1911'),
          normalMap: normalMap || null,
          normalScale: new THREE.Vector2(0.85, 0.85),
          roughnessMap: roughnessMap || null,
          roughness: roughnessMap ? 0.62 : 0.38,
          metalness: 0.04,
          clearcoat: 0.52,
          clearcoatRoughness: 0.24
        });
      } else {
        const srcMat = Array.isArray(part.material) ? part.material[0] : part.material;
        mat = srcMat.clone();
        this._boostMaterialTextures(mat);
      }

      const im = new THREE.InstancedMesh(part.geometry, mat, count);
      im.castShadow = false;
      im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

      for (let i = 0; i < count; i++) {
        const s = 0.92 + ((i * 37) % 17) * 0.008;
        color.setRGB(isRedTail ? Math.min(1, s * 1.02) : s, s * 0.97, s * 0.95);
        im.setColorAt(i, color);
      }
      if (im.instanceColor) im.instanceColor.needsUpdate = true;

      this.tubeGroup.add(im);
      this.tubeInstancedMeshes.push(im);
    }
    return this.tubeInstancedMeshes;
  }

  updateInstancedStickMatrix(index, matrix) {
    for (const im of this.tubeInstancedMeshes) {
      im.setMatrixAt(index, matrix);
    }
  }

  commitInstancedSticks() {
    for (const im of this.tubeInstancedMeshes) {
      im.instanceMatrix.needsUpdate = true;
    }
  }

  _ensureDetailedStickSharedResources() {
    const { normalMap, roughnessMap, redTailMap } = this.stickTextures.getSharedPBRMaps();
    if (!this._sharedDetailedRedTailMat) {
      this._sharedDetailedRedTailMat = new THREE.MeshPhysicalMaterial({
        map: redTailMap || null,
        color: new THREE.Color(redTailMap ? '#ffffff' : '#7b1911'),
        normalMap: normalMap || null,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: roughnessMap || null,
        roughness: roughnessMap ? 0.62 : 0.38,
        metalness: 0.04,
        clearcoat: 0.52,
        clearcoatRoughness: 0.24
      });
    }
    if (!this._sharedDetailedBackMat) {
      const backPart = this.stickPartDefs.find(
        (p) => !(p.name && p.name.includes('StickFront')) && !(p.name && p.name.includes('RedTail'))
      );
      const srcMat = backPart ? (Array.isArray(backPart.material) ? backPart.material[0] : backPart.material) : null;
      this._sharedDetailedBackMat = srcMat
        ? srcMat.clone()
        : new THREE.MeshStandardMaterial({
            color: new THREE.Color('#cbb288'),
            roughness: 0.48,
            metalness: 0.02
          });
      this._boostMaterialTextures(this._sharedDetailedBackMat);
    }
    if (!this._sharedOutlineGeo) {
      // Ultra-fine dense flowing golden dashed dust outline strictly OUTSIDE the stick silhouette
      const margin = 0.0028;
      const hw = 0.0076 + margin;
      const yTop = 0.1275 + margin;
      const yShoulder = -0.1275 + 0.036;
      const yTip = -0.1275 - margin - 0.0010;

      const outlineVerts = [
        [-hw, yShoulder],
        [-hw, yTop],
        [hw, yTop],
        [hw, yShoulder],
        [0.0, yTip],
        [-hw, yShoulder]
      ];

      const segLengths = [];
      let totalLen = 0;
      for (let i = 0; i < outlineVerts.length - 1; i++) {
        const dx = outlineVerts[i + 1][0] - outlineVerts[i][0];
        const dy = outlineVerts[i + 1][1] - outlineVerts[i][1];
        const l = Math.hypot(dx, dy);
        segLengths.push(l);
        totalLen += l;
      }

      const pCount = 240;
      const pPos = new Float32Array(pCount * 3);
      const pNormal = new Float32Array(pCount * 2);
      const pOrder = new Float32Array(pCount);
      const pSize = new Float32Array(pCount);

      for (let i = 0; i < pCount; i++) {
        const u = i / pCount;
        let dist = u * totalLen;
        let segIdx = 0;
        while (segIdx < segLengths.length - 1 && dist > segLengths[segIdx]) {
          dist -= segLengths[segIdx];
          segIdx++;
        }
        const a = outlineVerts[segIdx];
        const b = outlineVerts[segIdx + 1];
        const t = segLengths[segIdx] > 0 ? dist / segLengths[segIdx] : 0;
        const px = a[0] + (b[0] - a[0]) * t;
        const py = a[1] + (b[1] - a[1]) * t;
        const edx = b[0] - a[0];
        const edy = b[1] - a[1];
        const elen = Math.hypot(edx, edy) || 1;
        const nx = -edy / elen;
        const ny = edx / elen;

        pPos[i * 3 + 0] = px;
        pPos[i * 3 + 1] = py;
        pPos[i * 3 + 2] = 0.0022;
        pNormal[i * 2 + 0] = nx;
        pNormal[i * 2 + 1] = ny;
        pOrder[i] = u;
        pSize[i] = 3.2 + (i % 3) * 0.9; // ultra-fine delicate dust points
      }

      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('aNormal', new THREE.BufferAttribute(pNormal, 2));
      pGeo.setAttribute('aOrder', new THREE.BufferAttribute(pOrder, 1));
      pGeo.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
      this._sharedOutlineGeo = pGeo;
    }
  }

  getOrCreateDetailedStick(stickData) {
    if (this.detailedStickCache.has(stickData.id)) {
      const g = this.detailedStickCache.get(stickData.id);
      g.visible = true;
      return g;
    }

    this._ensureDetailedStickSharedResources();
    const group = new THREE.Group();
    const { map, bumpMap } = this.stickTextures.getTextures(stickData);
    const { normalMap, roughnessMap } = this.stickTextures.getSharedPBRMaps();
    const frontMats = [];

    for (const part of this.stickPartDefs) {
      const isFront = part.name && part.name.includes('StickFront');
      const isRedTail = part.name && part.name.includes('RedTail');
      let mat;
      if (isFront) {
        mat = new THREE.MeshStandardMaterial({
          map,
          bumpMap,
          bumpScale: 0.0046,
          normalMap: normalMap || null,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: roughnessMap || null,
          roughness: roughnessMap ? 0.96 : 0.46,
          metalness: 0.02,
          emissive: new THREE.Color('#000000'),
          emissiveIntensity: 0
        });
        frontMats.push(mat);
      } else if (isRedTail) {
        mat = this._sharedDetailedRedTailMat;
      } else {
        mat = this._sharedDetailedBackMat;
      }
      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.stickId = stickData.id;
      group.add(mesh);
    }

    const pGeo = this._sharedOutlineGeo;

    const particleMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColorInner: { value: new THREE.Color('#fff2c4') },
        uColorOuter: { value: new THREE.Color('#d8a040') }
      },
      vertexShader: `
        attribute vec2 aNormal;
        attribute float aOrder;
        attribute float aSize;
        uniform float uTime;
        varying float vDash;
        void main() {
          vec3 p = position;
          float breathe = sin(aOrder * 25.1327 - uTime * 3.2) * 0.00035;
          p.xy += aNormal * breathe;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          // Elegant flowing dashed outline pattern
          float dash = smoothstep(0.20, 0.55, sin(aOrder * 62.8318 - uTime * 4.2));
          gl_PointSize = aSize * (0.75 + 0.35 * dash) * (0.62 / max(0.28, -mv.z));
          vDash = 0.25 + 0.75 * dash;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        uniform vec3 uColorInner;
        uniform vec3 uColorOuter;
        varying float vDash;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float core = smoothstep(0.45, 0.06, d);
          vec3 col = mix(uColorOuter, uColorInner, core);
          float alpha = core * vDash * uOpacity;
          if (alpha < 0.02) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
    const particles = new THREE.Points(pGeo, particleMat);
    particles.visible = false;
    particles.raycast = () => {};
    group.add(particles);

    group.userData = {
      stickId: stickData.id,
      frontMats,
      particles,
      particleMat
    };
    this.stickGroup.add(group);
    this.detailedStickCache.set(stickData.id, group);
    return group;
  }

  hideDetailedStick(stickId) {
    const g = this.detailedStickCache.get(stickId);
    if (g) g.visible = false;
  }

  prewarmDetailedStick(stickData) {
    if (!stickData) return null;
    const g = this.getOrCreateDetailedStick(stickData);
    g.visible = false;
    if (typeof this.renderer.initTexture === 'function' && g.userData && g.userData.frontMats) {
      for (const fm of g.userData.frontMats) {
        if (fm.map) this.renderer.initTexture(fm.map);
        if (fm.bumpMap) this.renderer.initTexture(fm.bumpMap);
      }
    }
    return g;
  }

  warmupGpu(sampleStickData = null) {
    // Position camera FIRST so warmup meshes are inside the actual view & shadow frustums (not culled behind 0,0,0 -> -Z!)
    this.camera.position.copy(this.curCamPos);
    this.camera.lookAt(this.curCamTarget);
    this.camera.updateMatrixWorld(true);

    let sampleStick = null;
    let prevStickVis = false;
    let prevStickPos = null;
    let prevStickScale = null;
    let prevParticlesVis = false;
    let prevParticlesOp = 0;

    if (sampleStickData && this.stickPartDefs.length > 0) {
      sampleStick = this.getOrCreateDetailedStick(sampleStickData);
      prevStickVis = sampleStick.visible;
      prevStickPos = sampleStick.position.clone();
      prevStickScale = sampleStick.scale.clone();
      sampleStick.visible = true;
      sampleStick.position.set(0, 0.08, 0.12);
      sampleStick.scale.set(1, 1, 1);
      if (sampleStick.userData && sampleStick.userData.particles) {
        prevParticlesVis = sampleStick.userData.particles.visible;
        prevParticlesOp = sampleStick.userData.particleMat.uniforms.uOpacity.value;
        sampleStick.userData.particles.visible = true;
        sampleStick.userData.particleMat.uniforms.uOpacity.value = 0.5;
      }
    }

    const jbSample = this.jiaobeiGroup.children[0] || null;
    let prevJbVis = false;
    let prevJbPos = null;
    let prevJbScale = null;
    if (jbSample) {
      prevJbVis = jbSample.visible;
      prevJbPos = jbSample.position.clone();
      prevJbScale = jbSample.scale.clone();
      jbSample.visible = true;
      jbSample.position.set(0.18, 0.04, 0.15);
      jbSample.scale.set(1, 1, 1);
    }

    if (sampleStickData && this.incenseRitual) {
      this.incenseRitual.prepareWarmup(sampleStickData);
    }

    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
    const gl = this.renderer.getContext();
    if (gl && typeof gl.finish === 'function') gl.finish();

    if (this.incenseRitual) {
      this.incenseRitual.cleanupWarmup();
    }

    if (sampleStick) {
      sampleStick.visible = false;
      sampleStick.position.copy(prevStickPos);
      sampleStick.scale.copy(prevStickScale);
      if (sampleStick.userData && sampleStick.userData.particles) {
        sampleStick.userData.particles.visible = prevParticlesVis;
        sampleStick.userData.particleMat.uniforms.uOpacity.value = prevParticlesOp;
      }
    }
    if (jbSample) {
      jbSample.visible = prevJbVis;
      jbSample.position.copy(prevJbPos);
      jbSample.scale.copy(prevJbScale);
    }

    this.update(0.016);
    this.render();
  }

  _ensureBurningStickSharedResources() {
    const { normalMap, roughnessMap, redTailMap } = this.stickTextures.getSharedPBRMaps();
    if (!this._ashClipPlane) {
      // Clip the stick cleanly at the censer ash surface so it never pokes through the bottom of the bronze tripod
      this._ashClipPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.068);
    }
    if (!this._sharedBurningRedTailMat) {
      this._sharedBurningRedTailMat = new THREE.MeshPhysicalMaterial({
        map: redTailMap || null,
        color: new THREE.Color(redTailMap ? '#ffffff' : '#7b1911'),
        normalMap: normalMap || null,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: roughnessMap || null,
        roughness: roughnessMap ? 0.62 : 0.38,
        metalness: 0.04,
        clearcoat: 0.52,
        clearcoatRoughness: 0.24,
        clippingPlanes: [this._ashClipPlane]
      });
    }
    if (!this._sharedBurningBackMat) {
      const backPart = this.stickPartDefs.find(
        (p) => !(p.name && p.name.includes('StickFront')) && !(p.name && p.name.includes('RedTail'))
      );
      const srcMat = backPart ? (Array.isArray(backPart.material) ? backPart.material[0] : backPart.material) : null;
      this._sharedBurningBackMat = srcMat
        ? srcMat.clone()
        : new THREE.MeshStandardMaterial({
            color: new THREE.Color('#cbb288'),
            roughness: 0.48,
            metalness: 0.02
          });
      this._sharedBurningBackMat.clippingPlanes = [this._ashClipPlane];
    }
  }

  createBurningStickVisual(stickData) {
    this._ensureBurningStickSharedResources();
    const group = new THREE.Group();
    const { map, bumpMap } = this.stickTextures.getTextures(stickData);
    const { normalMap, roughnessMap } = this.stickTextures.getSharedPBRMaps();
    for (const part of this.stickPartDefs) {
      const isFront = part.name && part.name.includes('StickFront');
      const isRedTail = part.name && part.name.includes('RedTail');
      let mat;
      if (isFront) {
        mat = new THREE.MeshStandardMaterial({
          map,
          bumpMap,
          bumpScale: 0.0042,
          normalMap: normalMap || null,
          normalScale: new THREE.Vector2(1.15, 1.15),
          roughnessMap: roughnessMap || null,
          roughness: roughnessMap ? 0.96 : 0.48,
          metalness: 0.02,
          clippingPlanes: [this._ashClipPlane]
        });
      } else if (isRedTail) {
        mat = this._sharedBurningRedTailMat;
      } else {
        mat = this._sharedBurningBackMat;
      }
      const mesh = new THREE.Mesh(part.geometry, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  createJiaobeiPair() {
    if (!this.jiaobeiProtoScene) return [];
    const pair = [];
    for (let i = 0; i < 2; i++) {
      const obj = this.jiaobeiProtoScene.clone(true);
      obj.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      obj.visible = false;
      this.jiaobeiGroup.add(obj);
      pair.push(obj);
    }
    return pair;
  }

  isPointerOverTube(raycaster) {
    const p = this.tubeGroup.position;
    const min = new THREE.Vector3(p.x - 0.088, p.y, p.z - 0.088);
    const max = new THREE.Vector3(p.x + 0.088, p.y + 0.32, p.z + 0.088);
    return raycaster.ray.intersectsBox(new THREE.Box3(min, max));
  }

  isPointerOverBaZiLetter(raycaster) {
    return this.baZiLetter.isPointerOver(raycaster);
  }

  setCameraPreset(preset, focusPos = null) {
    this.camPreset = preset;
    if (preset === 'inspect' && focusPos) {
      this.inspectTarget.copy(focusPos);
      this.inspectPos.copy(focusPos).add(new THREE.Vector3(0.0, 0.24, 0.14));
    }
  }

  update(dt) {
    if (this.isNightActive) {
      this.flickerTime += dt;
      const flick = 1.0 + 0.07 * Math.sin(this.flickerTime * 7.3) + 0.04 * Math.sin(this.flickerTime * 17.1);
      this.lights.candle.intensity = 1.55 * flick;
      this.lights.lantern.intensity = 2.65 * (0.94 + 0.06 * Math.sin(this.flickerTime * 4.1));
    }

    const targetPos = this._getPresetPos(this.camPreset);
    const targetLook = this._getPresetTarget(this.camPreset);

    // Smooth cinematic glide between 10° study view and 60° reading view
    const alpha = 1.0 - Math.exp(-dt * 3.8);
    this.curCamPos.lerp(targetPos, alpha);
    this.curCamTarget.lerp(targetLook, alpha);
    this.camera.position.copy(this.curCamPos);
    this.camera.lookAt(this.curCamTarget);

    this.incenseRitual.update(dt);
    this.baZiLetter.update(dt, this.camPreset === 'bazi');
    this.studyDisplays.update(dt);
    this.smoke.update(dt);
  }

  render() {
    this.syncViewportSize(false);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this._ro) this._ro.disconnect();
    if (this.dracoLoader) this.dracoLoader.dispose();
    this.baZiLetter.dispose();
    this.studyDisplays.dispose();
    this.stickTextures.dispose();
    if (this.envMap) this.envMap.dispose();
    this.renderer.dispose();
  }
}
