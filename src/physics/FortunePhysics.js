/**
 * Hybrid Physics + Procedural In-Tube Animation Engine (v3).
 * Intuitive real-world gesture separation:
 *   - Drag LEFT / RIGHT: smoothly sways the cylinder & triggers pseudo-random wave-shuffle animation
 *     of the 60 sticks INSIDE the cylinder with bamboo clack sound — NEVER drops sticks.
 *   - Flick UPWARD (dy < 0): tilts & jerks cylinder slightly, launches internal sticks upward visibly,
 *     and after 1–2 crisp upward flicks naturally spills sticks out of the rim.
 *   - Dropped sticks (1–5) use a lightweight analytical 3D rigid-body integrator (zero WASM),
 *     then cleanly arrange flat, face-UP, red-tip toward -Z, upright readable, with zero overlap.
 */

import * as THREE from 'three';

const STICK_HALF_X = 0.0072;
const STICK_HALF_Y = 0.1275;
const STICK_HALF_Z = 0.0016;
const TUBE_HEIGHT = 0.242;
const TUBE_INNER_R = 0.046;
const TUBE_FLOOR_Y = 0.017;
const GRAVITY = -9.81;
const DESK_REST_Y = 0.0065;
const WALL_MIN_X = -0.23;
const WALL_MAX_X = 0.38;
const WALL_MIN_Z = -0.30;
const WALL_MAX_Z = 0.34;

const ZERO_SCALE_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

class SimpleStickBody {
  constructor(pos, quat, linvel, angvel) {
    this.pos = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.quat = new THREE.Quaternion(quat.x, quat.y, quat.z, quat.w).normalize();
    this.lv = new THREE.Vector3(linvel.x, linvel.y, linvel.z);
    this.av = new THREE.Vector3(angvel.x, angvel.y, angvel.z);
    this._dq = new THREE.Quaternion();
    this._axis = new THREE.Vector3();
    this._upLocal = new THREE.Vector3();
  }

  step(dt) {
    this.lv.y += GRAVITY * dt;
    const linDamp = Math.exp(-0.42 * dt);
    const angDamp = Math.exp(-0.58 * dt);
    this.lv.multiplyScalar(linDamp);
    this.av.multiplyScalar(angDamp);

    this.pos.addScaledVector(this.lv, dt);

    const wLen = this.av.length();
    if (wLen > 1e-4) {
      this._axis.copy(this.av).divideScalar(wLen);
      this._dq.setFromAxisAngle(this._axis, wLen * dt);
      this.quat.premultiply(this._dq).normalize();
    }

    // Desk plane collision + natural bounce, friction, and settling flatten impulse
    if (this.pos.y < DESK_REST_Y) {
      this.pos.y = DESK_REST_Y;
      if (this.lv.y < 0) {
        this.lv.y = -this.lv.y * 0.24;
        if (Math.abs(this.lv.y) < 0.08) this.lv.y = 0;
      }
      this.lv.x *= 0.62;
      this.lv.z *= 0.62;
      this.av.multiplyScalar(0.55);

      // Gentle torque pulling flat face toward desk normal
      this._upLocal.set(0, 0, 1).applyQuaternion(this.quat);
      const tiltSign = this._upLocal.y >= 0 ? 1 : -1;
      const flatErr = Math.abs(this._upLocal.y);
      if (flatErr < 0.99) {
        const corr = new THREE.Vector3().crossVectors(this._upLocal, new THREE.Vector3(0, tiltSign, 0));
        this.av.addScaledVector(corr, 6.5 * dt);
      }
    }

    // Soft containment inside desk walls
    if (this.pos.x < WALL_MIN_X) { this.pos.x = WALL_MIN_X; this.lv.x = Math.abs(this.lv.x) * 0.22; }
    if (this.pos.x > WALL_MAX_X) { this.pos.x = WALL_MAX_X; this.lv.x = -Math.abs(this.lv.x) * 0.22; }
    if (this.pos.z < WALL_MIN_Z) { this.pos.z = WALL_MIN_Z; this.lv.z = Math.abs(this.lv.z) * 0.22; }
    if (this.pos.z > WALL_MAX_Z) { this.pos.z = WALL_MAX_Z; this.lv.z = -Math.abs(this.lv.z) * 0.22; }
  }

  translation() { return this.pos; }
  rotation() { return this.quat; }
  linvel() { return this.lv; }
}

export class FortunePhysics {
  constructor(sceneManager, soundEngine, sticksData, config) {
    this.sm = sceneManager;
    this.sound = soundEngine;
    this.sticksData = sticksData;
    this.config = config;

    this.world = null;
    this.sticks = [];
    this.droppedOrder = [];
    this.selectedIds = [];
    this.hoveredId = null;

    // Cylinder spring-damper kinematics
    this.dragging = false;
    this.tubePos = new THREE.Vector3(0, 0, 0);
    this.tubeTargetPos = new THREE.Vector3(0, 0, 0);
    this.tubeRot = new THREE.Euler(0, 0, 0, 'YXZ');
    this.tubeTargetRot = new THREE.Euler(0, 0, 0, 'YXZ');

    // Separate gesture energies & real vertical velocity/acceleration tracking
    this.swayEnergy = 0;       // horizontal left/right shuffle (never drops)
    this.liftEnergy = 0;       // visual bounce from upward flick
    this.ejectMomentum = 0;    // acceleration-gated inertial eject momentum
    this.ejectThreshold = 1.45;
    this.vy = 0;               // smoothed screen-heights/sec (negative = upward)
    this.prevVy = 0;
    this.prevSignX = 0;        // tracks wrist left/right reversal for natural clatter cluster
    this.peakUpSpeed = 0;      // recent upward speed peak for sudden-stop snap detection
    this.animTime = 0;
    this.instancedDirty = true;

    this.dropQueue = [];
    this.dropTimer = 0;
    this.lastShakeSfx = 0;
    this.stagedCandidates = [];
    this._prewarmTimer = null;

    this.phase = 'idle'; // 'idle' | 'shaking' | 'dropping' | 'review' | 'returning'
    this.onStateChange = () => {};

    this.jiaobeiMeshes = [];
    this.jiaobeiAnim = null;
    this.jiaobeiTossCount = 0;
    this.jiaobeiHolyStreak = 0;

    this._q = new THREE.Quaternion();
    this._q2 = new THREE.Quaternion();
    this._e = new THREE.Euler(0, 0, 0, 'YXZ');
    this._pos = new THREE.Vector3();
    this._scale = new THREE.Vector3(1, 1, 1);
    this._mat = new THREE.Matrix4();
  }

  async init() {
    this.world = true;
    this.sm.initTubeInstancedSticks(this.sticksData.length);

    for (let i = 0; i < this.sticksData.length; i++) {
      const data = this.sticksData[i];
      const slot = this._getRestSlot(i);
      // Deterministic pseudo-random wave parameters for smooth natural in-tube shuffle
      const hash = ((i + 1) * 2654435761) >>> 0;
      const r1 = (hash & 0xffff) / 65535;
      const r2 = ((hash >>> 16) & 0xffff) / 65535;

      this.sticks.push({
        data,
        index: i,
        state: 'in_tube',
        baseSlot: slot,
        phase: r1 * Math.PI * 2,
        freq: 5.5 + r2 * 4.5,
        tiltAmp: 0.045 + r1 * 0.055,
        liftAmp: 0.018 + r2 * 0.028,
        curYOffset: 0,
        curTiltX: slot.tiltX,
        curTiltZ: slot.tiltZ,
        yaw: slot.yaw,
        body: null,
        mesh: null,
        landTime: 0,
        flipT: 0,
        needsFlip: false,
        flipStartQ: new THREE.Quaternion(),
        flipEndQ: new THREE.Quaternion(),
        flipBasePos: new THREE.Vector3(),
        flipTargetPos: new THREE.Vector3(),
        returnStartPos: new THREE.Vector3(),
        returnStartQ: new THREE.Quaternion(),
        returnT: 0,
        hasPlayedDrop: false,
        hoverLift: 0
      });
    }

    this._syncAllInTubeInstances(true);
    this.jiaobeiMeshes = this.sm.createJiaobeiPair();
    this._scheduleNextRoundPrewarm();
    this._notify();
  }

  _cancelPrewarmTimer() {
    if (this._prewarmTimer !== null) {
      if (typeof cancelIdleCallback === 'function' && this._prewarmIsIdle) {
        cancelIdleCallback(this._prewarmTimer);
      } else {
        clearTimeout(this._prewarmTimer);
      }
      this._prewarmTimer = null;
    }
  }

  _scheduleNextRoundPrewarm() {
    this._cancelPrewarmTimer();
    const candidates = this.sticks.filter((s) => s.state === 'in_tube');
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    this.stagedCandidates = candidates.slice(0, 5);
    let idx = 0;

    const scheduleNext = () => {
      if (idx >= this.stagedCandidates.length || this.phase !== 'idle') return;
      const runSlice = () => {
        this._prewarmTimer = null;
        if (idx >= this.stagedCandidates.length || this.phase !== 'idle') return;
        const stick = this.stagedCandidates[idx++];
        if (stick && stick.state === 'in_tube' && typeof this.sm.prewarmDetailedStick === 'function') {
          this.sm.prewarmDetailedStick(stick.data);
        }
        scheduleNext();
      };
      if (typeof requestIdleCallback === 'function') {
        this._prewarmIsIdle = true;
        this._prewarmTimer = requestIdleCallback(runSlice, { timeout: 250 });
      } else {
        this._prewarmIsIdle = false;
        this._prewarmTimer = setTimeout(runSlice, 45);
      }
    };

    scheduleNext();
  }

  _getRestSlot(index) {
    const frac = (index + 0.5) / this.sticksData.length;
    const r = Math.sqrt(frac) * (TUBE_INNER_R - 0.0105);
    const theta = index * 2.3999632;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const y = TUBE_FLOOR_Y + STICK_HALF_Y + 0.024 + (index % 3) * 0.0028;
    const tilt = 0.03 + frac * 0.12;
    return {
      x,
      y,
      z,
      tiltX: Math.sin(theta) * tilt,
      tiltZ: -Math.cos(theta) * tilt,
      yaw: -theta + Math.PI * 0.5
    };
  }

  _syncAllInTubeInstances(force = false) {
    if (!force && !this.instancedDirty) return;
    for (let i = 0; i < this.sticks.length; i++) {
      const s = this.sticks[i];
      if (s.state !== 'in_tube') {
        this.sm.updateInstancedStickMatrix(i, ZERO_SCALE_MATRIX);
        continue;
      }
      this._pos.set(s.baseSlot.x, s.baseSlot.y + s.curYOffset, s.baseSlot.z);
      this._e.set(s.curTiltX, s.yaw, s.curTiltZ, 'YXZ');
      this._q2.setFromEuler(this._e);
      this._mat.compose(this._pos, this._q2, this._scale);
      this.sm.updateInstancedStickMatrix(i, this._mat);
    }
    this.sm.commitInstancedSticks();
    this.instancedDirty = false;
  }

  _createDropBody(stick, pos, quat, linvel, angvel) {
    stick.body = new SimpleStickBody(pos, quat, linvel, angvel);
  }

  startDrag() {
    if (this.phase === 'returning' || this.phase === 'dropping') return false;
    this.dragging = true;
    this.vy = 0;
    this.prevVy = 0;
    this.peakUpSpeed = 0;
    this.tubeTargetPos.set(0.0, 0.036, -0.02);
    this.tubeTargetRot.set(THREE.MathUtils.degToRad(18), 0, 0);
    if ((this.phase === 'idle' || this.phase === 'review') && this.droppedOrder.length < 3) {
      this.phase = 'shaking';
      this.ejectMomentum = 0;
      this._notify();
    }
    return true;
  }

  moveDrag(dxNorm, dyNorm, moveDt = 0.016) {
    if (!this.dragging) return;
    const dt = Math.max(0.008, Math.min(0.06, moveDt));
    const absX = Math.abs(dxNorm);

    // Smooth vertical velocity (screen heights/sec; negative dyNorm = UPWARD)
    const instVy = dyNorm / dt;
    this.prevVy = this.vy;
    this.vy = this.vy * 0.42 + instVy * 0.58;
    const vUp = Math.max(0, -this.vy); // positive when moving upward
    const ay = (this.vy - this.prevVy) / dt; // negative = accelerating upward, positive = snapping to a stop / pulling back down
    const upAccel = Math.max(0, -ay);

    if (vUp > this.peakUpSpeed) {
      this.peakUpSpeed = vUp;
    }

    // Smoothly track hand gesture
    const tx = THREE.MathUtils.clamp(this.tubeTargetPos.x + dxNorm * 0.42, -0.10, 0.14);
    const ty = THREE.MathUtils.clamp(this.tubeTargetPos.y - dyNorm * 0.30, 0.024, 0.125);
    const tz = THREE.MathUtils.clamp(this.tubeTargetPos.z + dyNorm * 0.14, -0.08, 0.02);
    this.tubeTargetPos.set(tx, ty, tz);

    const roll = THREE.MathUtils.clamp(-dxNorm * 3.0, THREE.MathUtils.degToRad(-24), THREE.MathUtils.degToRad(24));
    const pitchBase = THREE.MathUtils.degToRad(20);
    const pitchKick = Math.min(1, vUp / 2.2) * THREE.MathUtils.degToRad(22);
    const pitch = THREE.MathUtils.clamp(pitchBase + pitchKick, THREE.MathUtils.degToRad(14), THREE.MathUtils.degToRad(44));
    this.tubeTargetRot.set(pitch, 0, roll);

    // 1. Left / Right -> wrist-reversal triggers crisp bamboo clatter cluster; steady glide plays soft brush
    if (absX > 0.0012 || Math.abs(dyNorm) > 0.0015) {
      this.swayEnergy = Math.min(1.0, this.swayEnergy + absX * 14.0 + Math.abs(dyNorm) * 4.5);
      const signX = Math.abs(dxNorm) > 0.003 ? Math.sign(dxNorm) : 0;
      if (signX !== 0 && this.prevSignX !== 0 && signX !== this.prevSignX) {
        this.sound.playShakeCluster(Math.min(1.0, absX * 36 + 0.35), 0.25 + tx * 2.0);
      } else if (absX > 0.004 || Math.abs(dyNorm) > 0.005) {
        this.sound.playShake(Math.min(0.85, absX * 18 + vUp * 0.25), 0.25 + tx * 2.0);
      }
      if (signX !== 0) this.prevSignX = signX;
    }

    // 2. Real-world physics gate: slow/steady upward drag does NOT eject sticks.
    //    Only a sharp upward acceleration OR a quick upward lift followed by sudden stop/snap triggers ejection!
    if (this.droppedOrder.length < 3 && this.phase === 'shaking') {
      const sharpUpwardFlick = vUp > 1.15 && upAccel > 15.0;
      const suddenStopSnap = this.peakUpSpeed > 1.05 && ay > 13.0;

      if (sharpUpwardFlick || suddenStopSnap) {
        const snapStrength = sharpUpwardFlick
          ? Math.min(1.5, (vUp - 0.85) * 0.65 + (upAccel / 42.0) * 0.55)
          : Math.min(1.4, (this.peakUpSpeed - 0.75) * 0.75 + (ay / 45.0) * 0.45);

        this.liftEnergy = Math.min(1.35, this.liftEnergy + 0.55 + snapStrength * 0.65);
        this.ejectMomentum += snapStrength * 1.15;
        this.peakUpSpeed = 0; // consume peak so one lift doesn't double-count
        this.sound.playShake(Math.min(1.0, 0.75 + snapStrength * 0.25), 0.22 + tx * 1.5);

        if (this.ejectMomentum >= this.ejectThreshold) {
          this._queueGuidedDrop();
        }
      }
    }
  }

  endDrag() {
    if (!this.dragging) return;
    // Also evaluate sudden release snap if the user flicked upward swiftly and let go
    if (this.droppedOrder.length < 3 && this.phase === 'shaking' && this.peakUpSpeed > 1.15) {
      this.ejectMomentum += (this.peakUpSpeed - 0.75) * 0.95;
      if (this.ejectMomentum >= this.ejectThreshold) {
        this._queueGuidedDrop();
      }
    }
    this.dragging = false;
    this.vy = 0;
    this.prevVy = 0;
    this.peakUpSpeed = 0;
    this.tubeTargetPos.set(0, 0, 0);
    this.tubeTargetRot.set(0, 0, 0);
    if (this.phase === 'shaking' && this.dropQueue.length === 0) {
      this.phase = this.droppedOrder.length > 0 ? 'review' : 'idle';
      this._notify();
    }
  }

  _queueGuidedDrop() {
    const existing = this.droppedOrder.length;
    const abnormalPct = Math.max(0, Math.min(40, this.config.abnormalRate ?? 20)) / 100;
    let countToDrop = 3 - existing;

    if (existing === 0) {
      const r = Math.random();
      if (r < abnormalPct * 0.5) {
        countToDrop = Math.random() < 0.5 ? 1 : 2;
      } else if (r < abnormalPct) {
        countToDrop = Math.random() < 0.55 ? 4 : 5;
      } else {
        countToDrop = 3;
      }
    } else {
      if (Math.random() < abnormalPct * 0.5) {
        countToDrop = Math.min(5 - existing, (3 - existing) + 1);
      } else {
        countToDrop = 3 - existing;
      }
    }

    const stagedPool = this.stagedCandidates.filter((s) => s && s.state === 'in_tube');
    const stagedSet = new Set(stagedPool);
    const remaining = this.sticks.filter((s) => s.state === 'in_tube' && !stagedSet.has(s));
    for (let i = remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
    }
    const chosen = stagedPool.concat(remaining).slice(0, countToDrop);
    const chosenSet = new Set(chosen);
    this.stagedCandidates = this.stagedCandidates.filter((s) => !chosenSet.has(s));

    this.dropQueue = chosen;
    this.dropTimer = 0.04;
    this.phase = 'dropping';
    this.ejectMomentum = 0;
    this.peakUpSpeed = 0;
    this._notify();
  }

  _launchStickFromRim(stick, slotIndex, totalInWave) {
    stick.state = 'falling';
    stick.hasPlayedDrop = false;
    stick.landTime = 0;
    stick.mesh = this.sm.getOrCreateDetailedStick(stick.data);
    this.instancedDirty = true;

    const mouthLocal = new THREE.Vector3((slotIndex - (totalInWave - 1) * 0.5) * 0.016, TUBE_HEIGHT + 0.048, 0.025);
    this._q.setFromEuler(this.tubeRot);
    const mouthWorld = mouthLocal.clone().applyQuaternion(this._q).add(this.tubePos);

    const spreadX = (slotIndex - (totalInWave - 1) * 0.5) * 0.075 + (Math.random() - 0.5) * 0.025;
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(THREE.MathUtils.degToRad(56 + Math.random() * 14), spreadX * 1.2, (Math.random() - 0.5) * 0.22, 'YXZ')
    );

    this._createDropBody(
      stick,
      { x: mouthWorld.x, y: Math.max(0.18, mouthWorld.y), z: mouthWorld.z },
      q,
      {
        x: spreadX * 1.45 + (Math.random() - 0.5) * 0.05,
        y: 0.34 + Math.random() * 0.14,
        z: 0.50 + slotIndex * 0.05 + Math.random() * 0.10
      },
      {
        x: 2.0 + Math.random() * 1.6,
        y: (Math.random() - 0.5) * 1.2,
        z: (Math.random() - 0.5) * 1.1
      }
    );

    stick.mesh.position.set(mouthWorld.x, Math.max(0.18, mouthWorld.y), mouthWorld.z);
    stick.mesh.quaternion.copy(q);

    this.droppedOrder.push(stick.data.id);
    this.sound.playEjectBurst(0.22 + spreadX);
  }

  _rebalanceLandedLayout() {
    const landed = this.droppedOrder
      .map((id) => this.sticks.find((it) => it.data.id === id))
      .filter((s) => s && s.state === 'landed');
    const total = landed.length;
    if (total === 0) return;

    // Generous clean spacing so sticks never touch or overlap
    const spacing = total <= 3 ? 0.068 : (total === 4 ? 0.058 : 0.048);
    for (let idx = 0; idx < total; idx++) {
      const s = landed[idx];
      const rowX = (idx - (total - 1) * 0.5) * spacing;
      const rowZ = 0.212 + (idx % 2 === 0 ? -0.008 : 0.008);
      const yaw = (idx - (total - 1) * 0.5) * -0.035;
      s.flipTargetPos.set(rowX, 0.0062, rowZ);
      // Red tip (-v / +Y local) points away from camera (-Z), StickFront (+Z local) faces UP (+Y)!
      s.flipEndQ.setFromEuler(new THREE.Euler(-Math.PI * 0.5, 0, yaw, 'XYZ'));
      if (s.flipT >= 1) {
        s.flipBasePos.copy(s.mesh.position);
        s.flipStartQ.copy(s.mesh.quaternion);
        s.flipT = 0.25;
        s.needsFlip = true;
      }
    }
  }

  _arrangeLandedStick(stick) {
    const pos = stick.body.translation();
    const rot = stick.body.rotation();
    stick.flipBasePos.set(pos.x, Math.max(0.0062, pos.y), pos.z);
    stick.flipStartQ.set(rot.x, rot.y, rot.z, rot.w);
    stick.needsFlip = true;
    stick.flipT = 0;

    stick.body = null;
    this._rebalanceLandedLayout();
  }

  toggleSelectStick(stickId) {
    const s = this.sticks.find((it) => it.data.id === stickId);
    if (!s || s.state !== 'landed') return;
    if (this.droppedOrder.length <= 3) return;

    const idx = this.selectedIds.indexOf(stickId);
    if (idx >= 0) {
      this.selectedIds.splice(idx, 1);
      this.sound.playPick(0.2);
    } else if (this.selectedIds.length < 3) {
      this.selectedIds.push(stickId);
      this.sound.playPick(0.25);
    } else {
      this.selectedIds.shift();
      this.selectedIds.push(stickId);
      this.sound.playPick(0.25);
    }
    this._notify();
  }

  setHoveredStick(stickId) {
    this.hoveredId = stickId;
  }

  resetRound() {
    if (this.phase === 'returning') return;
    if (this.droppedOrder.length === 0 && this.dropQueue.length === 0) {
      this.phase = 'idle';
      this.selectedIds = [];
      this._notify();
      return;
    }

    this.sound.playReturn();
    this.phase = 'returning';
    this.dropQueue = [];
    this.selectedIds = [];
    this.hoveredId = null;

    for (const s of this.sticks) {
      if (s.state === 'landed' || s.state === 'falling') {
        s.state = 'returning';
        s.needsFlip = false;
        s.returnT = 0;
        if (s.mesh) {
          s.returnStartPos.copy(s.mesh.position);
          s.returnStartQ.copy(s.mesh.quaternion);
        }
        if (s.body) {
          this.world.removeRigidBody(s.body);
          s.body = null;
        }
      }
    }
    this.droppedOrder = [];
    this.jiaobeiTossCount = 0;
    this.jiaobeiHolyStreak = 0;
    this.tubeTargetPos.set(0, 0, 0);
    this.tubeTargetRot.set(0, 0, 0);
    this._notify();
  }

  tossJiaobei(onComplete) {
    this.jiaobeiTossCount += 1;
    if (this.jiaobeiMeshes.length < 2) {
      this.jiaobeiMeshes = this.sm.createJiaobeiPair();
    }
    if (this.jiaobeiMeshes.length < 2) {
      this.jiaobeiHolyStreak += 1;
      onComplete({
        key: 'sheng',
        result: '圣杯',
        faceText: '一平一凸 · 阴阳相合',
        decision: '好兆头！这事可以放心推进，按原计划稳步去做。',
        tossCount: this.jiaobeiTossCount,
        holyStreak: this.jiaobeiHolyStreak,
        isHoly: true,
        faces: [0, 1]
      });
      return;
    }
    this.sound.playJiaobei();
    const r = Math.random();
    let res;
    if (r < 0.55) {
      this.jiaobeiHolyStreak += 1;
      let decision = '吉！一阴一阳刚柔相合，说明这件事方向对了、时机也合适，可以放心推进。';
      if (this.jiaobeiHolyStreak === 2) {
        decision = '二连圣杯！信号非常强，说明思路和时机都站得稳——要不要再掷一掷冲「三连圣杯」？';
      } else if (this.jiaobeiHolyStreak >= 3) {
        decision = '三连圣杯，极吉加持！传统庙宇里三连圣杯象征十拿九稳、大概率顺遂，放手去办吧。';
      }
      res = {
        key: 'sheng',
        result: '圣杯',
        faceText: '一平一凸 · 阴阳相合（吉）',
        decision,
        tossCount: this.jiaobeiTossCount,
        holyStreak: this.jiaobeiHolyStreak,
        isHoly: true,
        faces: [0, 1]
      };
    } else if (r < 0.775) {
      this.jiaobeiHolyStreak = 0;
      res = {
        key: 'xiao',
        result: '笑杯',
        faceText: '两面皆平 · 阳面朝上（中性）',
        decision: '平！不吉也不凶，更像是在笑问「你想清楚了吗？」——可能条件还没定透，建议把问题想细点再掷，或先看签诗启发。',
        tossCount: this.jiaobeiTossCount,
        holyStreak: 0,
        isHoly: false,
        faces: [0, 0]
      };
    } else {
      this.jiaobeiHolyStreak = 0;
      res = {
        key: 'yin',
        result: '阴杯',
        faceText: '两面皆凸 · 阴面朝上（慎）',
        decision: '慎！传统视为「暂缓 / 不宜硬上」，提醒当下可能有没注意到的阻力或风险，宜先停一停、留好后手再决策。',
        tossCount: this.jiaobeiTossCount,
        holyStreak: 0,
        isHoly: false,
        faces: [1, 1]
      };
    }
    for (let i = 0; i < 2; i++) this.jiaobeiMeshes[i].visible = true;
    this.jiaobeiAnim = { t: 0, dur: 0.95, res, onComplete };
  }

  hideJiaobei() {
    this.jiaobeiTossCount = 0;
    this.jiaobeiHolyStreak = 0;
    for (const m of this.jiaobeiMeshes) m.visible = false;
  }

  getSelectedSticksData() {
    return this.selectedIds
      .map((id) => this.sticksData.find((d) => d.id === id))
      .filter(Boolean);
  }

  getStickWorldPosition(stickId) {
    const s = this.sticks.find((it) => it.data.id === stickId);
    if (!s || !s.mesh) return null;
    return s.mesh.position.clone();
  }

  _notify() {
    this.onStateChange({
      phase: this.phase,
      droppedCount: this.droppedOrder.length,
      selectedIds: [...this.selectedIds],
      needsManualPick: this.droppedOrder.length > 3,
      needsMoreShake: this.droppedOrder.length > 0 && this.droppedOrder.length < 3,
      canConfirm: this.selectedIds.length === 3
    });
  }

  step(dt) {
    const clampedDt = Math.min(dt, 0.033);

    // 1. Smoothly spring-damp the cylinder
    const k = 1.0 - Math.exp(-clampedDt * (this.dragging ? 18.0 : 9.0));
    this.tubePos.lerp(this.tubeTargetPos, k);
    this.tubeRot.x = THREE.MathUtils.lerp(this.tubeRot.x, this.tubeTargetRot.x, k);
    this.tubeRot.y = THREE.MathUtils.lerp(this.tubeRot.y, this.tubeTargetRot.y, k);
    this.tubeRot.z = THREE.MathUtils.lerp(this.tubeRot.z, this.tubeTargetRot.z, k);

    this._q.setFromEuler(this.tubeRot);
    this.sm.tubeGroup.position.copy(this.tubePos);
    this.sm.tubeGroup.quaternion.copy(this._q);

    // 2. Smooth pseudo-random procedural wave animation for sticks INSIDE cylinder
    this.swayEnergy *= Math.exp(-clampedDt * 3.8);
    this.liftEnergy *= Math.exp(-clampedDt * 4.2);
    this.ejectMomentum *= Math.exp(-clampedDt * 2.4);
    this.peakUpSpeed *= Math.exp(-clampedDt * 2.8);

    if (this.swayEnergy > 0.004 || this.liftEnergy > 0.004) {
      this.animTime += clampedDt;
      for (let i = 0; i < this.sticks.length; i++) {
        const s = this.sticks[i];
        if (s.state !== 'in_tube') continue;
        const w1 = Math.sin(this.animTime * s.freq + s.phase);
        const w2 = Math.cos(this.animTime * (s.freq * 0.85) + s.phase * 1.3);
        const bounce = Math.abs(Math.sin(this.animTime * (s.freq * 1.15) + s.phase));

        s.curYOffset = bounce * s.liftAmp * (this.liftEnergy * 1.4 + this.swayEnergy * 0.35);
        s.curTiltX = s.baseSlot.tiltX + w2 * s.tiltAmp * (this.swayEnergy * 0.9 + this.liftEnergy * 0.6);
        s.curTiltZ = s.baseSlot.tiltZ + w1 * s.tiltAmp * (this.swayEnergy * 1.3 + this.liftEnergy * 0.4);
      }
      this.instancedDirty = true;
    } else if (this.instancedDirty) {
      for (let i = 0; i < this.sticks.length; i++) {
        const s = this.sticks[i];
        if (s.state !== 'in_tube') continue;
        s.curYOffset = 0;
        s.curTiltX = s.baseSlot.tiltX;
        s.curTiltZ = s.baseSlot.tiltZ;
      }
    }
    this._syncAllInTubeInstances(false);

    // 3. Staggered guided launch from tilted rim
    if (this.dropQueue.length > 0) {
      this.dropTimer -= clampedDt;
      if (this.dropTimer <= 0) {
        const nextStick = this.dropQueue.shift();
        const total = this.dropQueue.length + 1;
        this._launchStickFromRim(
          nextStick,
          this.droppedOrder.length % Math.max(1, total),
          Math.max(3, this.droppedOrder.length + this.dropQueue.length + 1)
        );
        this.dropTimer = 0.075 + Math.random() * 0.055;
        if (this.dropQueue.length === 0) {
          this.phase = 'review';
          this.selectedIds = this.droppedOrder.length <= 3 ? [...this.droppedOrder] : [];
          this._notify();
        }
      }
    }

    // 4. Step analytical 3D rigid-body integrator only while sticks are falling
    const fallingSticks = this.sticks.filter((s) => s.body);
    if (fallingSticks.length > 0) {
      const subSteps = 2;
      const subDt = clampedDt / subSteps;
      for (let step = 0; step < subSteps; step++) {
        for (const s of fallingSticks) {
          s.body.step(subDt);
        }
        // Simple XZ separation so falling sticks gently bump apart instead of overlapping
        for (let i = 0; i < fallingSticks.length; i++) {
          for (let j = i + 1; j < fallingSticks.length; j++) {
            const a = fallingSticks[i].body;
            const b = fallingSticks[j].body;
            const dx = b.pos.x - a.pos.x;
            const dz = b.pos.z - a.pos.z;
            const dist = Math.hypot(dx, dz);
            const minSep = 0.022;
            if (dist > 1e-4 && dist < minSep && Math.abs(a.pos.y - b.pos.y) < 0.08) {
              const push = (minSep - dist) * 0.5;
              const nx = dx / dist;
              const nz = dz / dist;
              a.pos.x -= nx * push;
              a.pos.z -= nz * push;
              b.pos.x += nx * push;
              b.pos.z += nz * push;
              a.lv.x -= nx * 0.12;
              b.lv.x += nx * 0.12;
            }
          }
        }
      }
    }

    // 5. Update dropped/returning stick meshes
    let allReturned = true;
    for (const s of this.sticks) {
      if (s.state === 'in_tube' || !s.mesh) continue;

      if (s.state === 'falling' && s.body) {
        const p = s.body.translation();
        const r = s.body.rotation();
        const lv = s.body.linvel();
        const speed = Math.hypot(lv.x, lv.y, lv.z);
        s.mesh.position.set(p.x, p.y, p.z);
        s.mesh.quaternion.set(r.x, r.y, r.z, r.w);

        const prevVy = s.prevFallVy !== undefined ? s.prevFallVy : lv.y;
        s.prevFallVy = lv.y;
        const bounced = p.y < 0.055 && prevVy < -0.35 && lv.y > prevVy + 0.35;
        if ((bounced || p.y < 0.028) && !s.hasPlayedDrop) {
          s.hasPlayedDrop = true;
          this.sound.playDrop(Math.min(1, speed * 0.95), 0.18 + p.x * 1.8);
        }
        s.landTime += clampedDt;
        if ((p.y < 0.035 && speed < 0.18 && s.landTime > 0.28) || s.landTime > 1.2) {
          s.state = 'landed';
          this._arrangeLandedStick(s);
        }
      } else if (s.state === 'landed') {
        if (s.needsFlip) {
          s.flipT = Math.min(1, s.flipT + clampedDt * 2.5);
          const ease = 1 - Math.pow(1 - s.flipT, 3);
          const px = THREE.MathUtils.lerp(s.flipBasePos.x, s.flipTargetPos.x, ease);
          const py = THREE.MathUtils.lerp(s.flipBasePos.y, s.flipTargetPos.y, ease) + Math.sin(ease * Math.PI) * 0.024;
          const pz = THREE.MathUtils.lerp(s.flipBasePos.z, s.flipTargetPos.z, ease);
          this._q.slerpQuaternions(s.flipStartQ, s.flipEndQ, ease);
          s.mesh.position.set(px, py, pz);
          s.mesh.quaternion.copy(this._q);
          if (s.flipT >= 1) s.needsFlip = false;
        } else {
          const isSelected = this.selectedIds.includes(s.data.id);
          const isHovered = this.hoveredId === s.data.id;
          const targetLift = (isSelected ? 0.011 : 0) + (isHovered ? 0.008 : 0);
          s.hoverLift = THREE.MathUtils.lerp(s.hoverLift, targetLift, 1 - Math.exp(-clampedDt * 14));
          s.mesh.position.set(s.flipTargetPos.x, s.flipTargetPos.y + s.hoverLift, s.flipTargetPos.z);
          s.mesh.quaternion.copy(s.flipEndQ);

          const ud = s.mesh.userData;
          if (ud && ud.particleMat) {
            ud.particleMat.uniforms.uTime.value += clampedDt;
            const targetOp = isSelected ? 0.95 : (isHovered ? 0.38 : 0.0);
            const curOp = THREE.MathUtils.lerp(ud.particleMat.uniforms.uOpacity.value, targetOp, 1 - Math.exp(-clampedDt * 10));
            ud.particleMat.uniforms.uOpacity.value = curOp;
            ud.particles.visible = curOp > 0.01;
          }
          if (ud && ud.frontMats) {
            const em = isSelected ? 0.14 : (isHovered ? 0.07 : 0.0);
            for (const fm of ud.frontMats) {
              fm.emissive.set(isSelected ? '#b88a34' : '#8a6c3a');
              fm.emissiveIntensity = em;
            }
          }
        }
      } else if (s.state === 'returning') {
        allReturned = false;
        s.returnT = Math.min(1, s.returnT + clampedDt * 2.0);
        const ease = s.returnT < 0.5
          ? 2 * s.returnT * s.returnT
          : 1 - Math.pow(-2 * s.returnT + 2, 2) / 2;
        const arcY = Math.sin(ease * Math.PI) * 0.24;
        this._pos.set(s.baseSlot.x, s.baseSlot.y, s.baseSlot.z);
        this._e.set(s.baseSlot.tiltX, s.yaw, s.baseSlot.tiltZ, 'YXZ');
        this._q2.setFromEuler(this._e);

        s.mesh.position.set(
          THREE.MathUtils.lerp(s.returnStartPos.x, this._pos.x, ease),
          THREE.MathUtils.lerp(s.returnStartPos.y, this._pos.y, ease) + arcY,
          THREE.MathUtils.lerp(s.returnStartPos.z, this._pos.z, ease)
        );
        s.mesh.quaternion.slerpQuaternions(s.returnStartQ, this._q2, ease);

        if (s.returnT >= 1) {
          s.state = 'in_tube';
          s.curYOffset = 0;
          s.curTiltX = s.baseSlot.tiltX;
          s.curTiltZ = s.baseSlot.tiltZ;
          this.sm.hideDetailedStick(s.data.id);
          s.mesh = null;
          this.instancedDirty = true;
        }
      }
    }

    if (this.phase === 'returning' && allReturned) {
      this.phase = 'idle';
      this._scheduleNextRoundPrewarm();
      this._notify();
    }

    if (this.jiaobeiAnim) {
      const a = this.jiaobeiAnim;
      a.t += clampedDt;
      const u = Math.min(1, a.t / a.dur);
      const ease = 1 - Math.pow(1 - u, 3);
      for (let i = 0; i < 2; i++) {
        const m = this.jiaobeiMeshes[i];
        const targetX = i === 0 ? 0.185 : 0.245;
        const targetZ = i === 0 ? 0.152 : 0.180;
        const arc = Math.sin(u * Math.PI) * 0.20 * (1 - u * 0.35);
        m.position.set(
          targetX - 0.03 * (1 - ease),
          0.012 + arc,
          targetZ - 0.05 * (1 - ease)
        );
        const flipAngle = a.res.faces[i] === 0 ? 0 : Math.PI;
        m.rotation.set(flipAngle + (1 - ease) * Math.PI * 3.5, 0.4 * (i === 0 ? 1 : -1) + (1 - ease) * 2.0, (1 - ease) * 1.5);
      }
      if (u >= 1) {
        const cb = a.onComplete;
        const res = a.res;
        this.jiaobeiAnim = null;
        if (cb) cb(res);
      }
    }
  }
}
