/**
 * Multi-emitter delicate rising incense smoke wisps + faint warm floating dust motes.
 * Supports up to 3 dynamic ember positions (e.g., 3 burning fortune sticks inside the bronze censer).
 */

export class SmokeEffect {
  constructor(THREE, origin = { x: 0.225, y: 0.088, z: -0.145 }) {
    this.THREE = THREE;
    this.group = new THREE.Group();
    this.origin = origin;
    this.enabled = true;
    this.time = 0;

    // 1. Laminar-to-turbulent curling temple incense smoke thread (168 fine silk particles)
    this.smokeCount = 168;
    const smokeGeo = new THREE.BufferGeometry();
    const smokePos = new Float32Array(this.smokeCount * 3);
    const smokeLife = new Float32Array(this.smokeCount);
    const smokeSeed = new Float32Array(this.smokeCount);
    const smokeEmitter = new Float32Array(this.smokeCount);

    for (let i = 0; i < this.smokeCount; i++) {
      smokeLife[i] = i / this.smokeCount;
      smokeSeed[i] = Math.random() * 100.0;
      smokeEmitter[i] = i % 3;
      smokePos[i * 3 + 0] = origin.x;
      smokePos[i * 3 + 1] = origin.y;
      smokePos[i * 3 + 2] = origin.z;
    }

    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePos, 3));
    smokeGeo.setAttribute('aLife', new THREE.BufferAttribute(smokeLife, 1));
    smokeGeo.setAttribute('aSeed', new THREE.BufferAttribute(smokeSeed, 1));
    smokeGeo.setAttribute('aEmitter', new THREE.BufferAttribute(smokeEmitter, 1));

    const defaultOrigins = [
      new THREE.Vector3(origin.x, origin.y, origin.z),
      new THREE.Vector3(origin.x, origin.y, origin.z),
      new THREE.Vector3(origin.x, origin.y, origin.z)
    ];

    this.smokeMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#cfd4dc') },
        uOpacity: { value: 0.0 },
        uOrigins: { value: defaultOrigins },
        uActives: { value: [0.0, 0.0, 0.0] }
      },
      vertexShader: `
        attribute float aLife;
        attribute float aSeed;
        attribute float aEmitter;
        uniform float uTime;
        uniform vec3 uOrigins[3];
        uniform float uActives[3];
        varying float vAlpha;
        varying float vLife;
        varying float vRot;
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
          float life = fract(aLife + uTime * 0.14);
          vLife = life;
          vRot = aSeed + uTime * 0.36 + life * 2.4;

          // Laminar tight straight thread near coal (0..0.24) -> graceful turbulent curls higher up
          float turb = smoothstep(0.18, 0.55, life);
          vec3 p = orig;
          p.y += 0.004 + life * 0.46;
          p.x += sin(life * 7.2 + uTime * 0.85 + aSeed * 0.25) * (0.0018 + 0.022 * turb) + sin(uTime * 0.32 + aSeed * 0.12) * 0.014 * turb;
          p.z += cos(life * 5.8 + uTime * 0.72 + aSeed * 0.20) * (0.0014 + 0.016 * turb);

          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          float sz = mix(5.5, 62.0, pow(life, 1.35));
          gl_PointSize = sz * (1.0 / max(0.35, -mv.z)) * isOn;
          float fadeIn = smoothstep(0.0, 0.07, life);
          float fadeOut = 1.0 - smoothstep(0.40, 1.0, life);
          vAlpha = isOn * fadeIn * fadeOut * mix(1.0, 0.65, turb);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;
        varying float vLife;
        varying float vRot;
        void main() {
          if (vAlpha < 0.01) discard;
          vec2 uv = gl_PointCoord - vec2(0.5);
          float c = cos(vRot);
          float s = sin(vRot);
          vec2 r = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
          float wisp =
            smoothstep(0.44, 0.06, length(r * vec2(1.50, 0.86) + vec2(0.05, 0.0))) * 0.64 +
            smoothstep(0.38, 0.05, length(r * vec2(1.05, 1.38) - vec2(0.08, 0.05))) * 0.46;
          vec3 emberGlow = vec3(1.0, 0.46, 0.16);
          vec3 col = mix(emberGlow, uColor, smoothstep(0.0, 0.12, vLife));
          float alpha = clamp(wisp, 0.0, 1.0) * vAlpha * uOpacity;
          if (alpha < 0.008) discard;
          gl_FragColor = vec4(col, alpha);
        }
      `
    });
    this.smokePoints = new THREE.Points(smokeGeo, this.smokeMat);
    this.smokePoints.frustumCulled = false;
    this.smokePoints.raycast = () => {};
    this.group.add(this.smokePoints);

    // 2. Subtle floating warm dust motes across the desk
    this.dustCount = 55;
    const dustGeo = new THREE.BufferGeometry();
    const dustPos = new Float32Array(this.dustCount * 3);
    const dustPhase = new Float32Array(this.dustCount);
    for (let i = 0; i < this.dustCount; i++) {
      dustPos[i * 3 + 0] = -0.35 + Math.random() * 0.95;
      dustPos[i * 3 + 1] = 0.06 + Math.random() * 0.45;
      dustPos[i * 3 + 2] = -0.45 + Math.random() * 0.85;
      dustPhase[i] = Math.random() * Math.PI * 2;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhase, 1));

    this.dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: new THREE.Color('#f4d8a8') },
        uOpacity: { value: 0.22 }
      },
      vertexShader: `
        attribute float aPhase;
        uniform float uTime;
        varying float vTwinkle;
        void main() {
          vec3 p = position;
          p.y += sin(uTime * 0.28 + aPhase) * 0.018;
          p.x += cos(uTime * 0.21 + aPhase * 1.3) * 0.015;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = (2.8 + 1.8 * sin(uTime * 0.7 + aPhase)) * (1.0 / max(0.4, -mv.z));
          vTwinkle = 0.4 + 0.6 * (0.5 + 0.5 * sin(uTime * 0.9 + aPhase));
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vTwinkle;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          float soft = smoothstep(0.5, 0.0, d);
          gl_FragColor = vec4(uColor, soft * vTwinkle * uOpacity);
        }
      `
    });
    this.dustPoints = new THREE.Points(dustGeo, this.dustMat);
    this.dustPoints.raycast = () => {};
    this.group.add(this.dustPoints);
  }

  setEmitters(origins, actives) {
    const arr = this.smokeMat.uniforms.uOrigins.value;
    const act = this.smokeMat.uniforms.uActives.value;
    let activeCount = 0;
    for (let i = 0; i < 3; i++) {
      if (origins[i]) arr[i].copy(origins[i]);
      act[i] = actives[i] ? 1.0 : 0.0;
      if (actives[i]) activeCount += 1;
    }
    this.smokeMat.uniforms.uOpacity.value = activeCount > 0 ? 0.24 : 0.0;
  }

  resetDefaultEmitter() {
    const arr = this.smokeMat.uniforms.uOrigins.value;
    for (let i = 0; i < 3; i++) {
      arr[i].set(this.origin.x, this.origin.y, this.origin.z);
    }
    this.smokeMat.uniforms.uActives.value = [0.0, 0.0, 0.0];
    this.smokeMat.uniforms.uOpacity.value = 0.0;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.group.visible = this.enabled;
  }

  setNightMode(isNight) {
    this.smokeMat.uniforms.uColor.value.set(isNight ? '#b4a99a' : '#d6cfc2');
    this.dustMat.uniforms.uColor.value.set(isNight ? '#ffca82' : '#f7e5c2');
    this.dustMat.uniforms.uOpacity.value = isNight ? 0.28 : 0.20;
  }

  update(dt) {
    if (!this.enabled) return;
    this.time += dt;
    this.smokeMat.uniforms.uTime.value = this.time;
    this.dustMat.uniforms.uTime.value = this.time;
  }
}
