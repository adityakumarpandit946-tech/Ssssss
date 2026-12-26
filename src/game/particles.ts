import * as THREE from 'three';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  scale: number;
  gravity: number;
  color: THREE.Color;
}

const _dummy = new THREE.Object3D();

export class ParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private readonly capacity: number;
  private cursor = 0;

  constructor(capacity = 140) {
    this.capacity = capacity;
    const geo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const zeroColor = new THREE.Color(0xffffff);
    for (let i = 0; i < capacity; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -50,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        scale: 0,
        gravity: 0,
        color: new THREE.Color(0xffffff),
      });
      _dummy.position.set(0, -50, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
      this.mesh.setColorAt(i, zeroColor);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    scale = 1,
    gravity = 9.8
  ): void {
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % this.capacity;

      const angle = Math.random() * Math.PI * 2;
      const spread = (0.35 + Math.random() * 0.65) * speed;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.25;
      p.y = y + (Math.random() - 0.5) * 0.25;
      p.z = z + (Math.random() - 0.5) * 0.25;
      p.vx = Math.cos(angle) * spread;
      p.vy = (0.3 + Math.random() * 0.9) * speed * 0.7;
      p.vz = Math.sin(angle) * spread + 2.5;
      p.life = 0;
      p.maxLife = 0.28 + Math.random() * 0.36;
      p.scale = scale * (0.65 + Math.random() * 0.7);
      p.gravity = gravity;
      p.color.setHex(colorHex);
      this.mesh.setColorAt(
        (this.cursor - 1 + this.capacity) % this.capacity,
        p.color
      );
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public spawnExhaustSpark(x: number, y: number, z: number, colorHex: number): void {
    const idx = this.cursor;
    const p = this.particles[idx];
    this.cursor = (this.cursor + 1) % this.capacity;
    p.active = true;
    p.x = x + (Math.random() - 0.5) * 0.14;
    p.y = y + (Math.random() - 0.5) * 0.08;
    p.z = z;
    p.vx = (Math.random() - 0.5) * 1.4;
    p.vy = (Math.random() - 0.2) * 0.9;
    p.vz = 14 + Math.random() * 8;
    p.life = 0;
    p.maxLife = 0.18 + Math.random() * 0.14;
    p.scale = 0.55 + Math.random() * 0.45;
    p.gravity = 0;
    p.color.setHex(colorHex);
    this.mesh.setColorAt(idx, p.color);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public update(dt: number, roadSpeed: number): void {
    let dirty = false;
    for (let i = 0; i < this.capacity; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life += dt;
      if (p.life >= p.maxLife) {
        p.active = false;
        _dummy.position.set(0, -50, 0);
        _dummy.scale.set(0, 0, 0);
        _dummy.updateMatrix();
        this.mesh.setMatrixAt(i, _dummy.matrix);
        continue;
      }

      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += (p.vz + roadSpeed * 0.2) * dt;

      const t = 1 - p.life / p.maxLife;
      const s = p.scale * t;
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.life * 6, p.life * 4, 0);
      _dummy.scale.set(s, s, s);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }

    if (dirty) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public clear(): void {
    for (let i = 0; i < this.capacity; i++) {
      this.particles[i].active = false;
      _dummy.position.set(0, -50, 0);
      _dummy.scale.set(0, 0, 0);
      _dummy.updateMatrix();
      this.mesh.setMatrixAt(i, _dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
