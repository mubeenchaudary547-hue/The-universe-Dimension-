import * as THREE from 'three';
import { createSolarPanelTexture } from './proceduralTextures';

/**
 * Multi-part procedural 3D spacecraft models constructed with varied PBR roughness/metalness.
 */

export function buildVoyagerModel(scale = 1): THREE.Group {
  const group = new THREE.Group();

  const whiteDishMat = new THREE.MeshStandardMaterial({
    color: 0xe8edf2,
    roughness: 0.42,
    metalness: 0.08,
    side: THREE.DoubleSide,
  });
  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: 0xd4a438,
    roughness: 0.28,
    metalness: 0.92,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x262d38,
    roughness: 0.52,
    metalness: 0.78,
  });
  const boomMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.35,
    metalness: 0.85,
  });

  // 1. Parabolic High-Gain Antenna Dish (LatheGeometry)
  const dishPts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const r = (i / 10) * 1.85;
    dishPts.push(new THREE.Vector2(r, 0.22 * r * r));
  }
  const dish = new THREE.Mesh(new THREE.LatheGeometry(dishPts, 40), whiteDishMat);
  dish.position.y = 0.5;
  group.add(dish);

  // Subtle concentric dish stiffening ribs & outer lip
  const rimRing = new THREE.Mesh(new THREE.TorusGeometry(1.85, 0.04, 10, 48), boomMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.5 + 0.22 * 1.85 * 1.85;
  group.add(rimRing);
  const midRing = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.025, 8, 36), boomMat);
  midRing.rotation.x = Math.PI / 2;
  midRing.position.y = 0.5 + 0.22 * 1.05 * 1.05;
  group.add(midRing);

  // 2. Sub-reflector feed tripod
  const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 0.25, 16), darkMetalMat);
  feed.position.y = 1.55;
  group.add(feed);
  for (let i = 0; i < 3; i++) {
    const angle = (i * Math.PI * 2) / 3;
    const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.35, 8), boomMat);
    strut.position.set(Math.cos(angle) * 0.55, 1.08, Math.sin(angle) * 0.55);
    strut.rotation.z = Math.cos(angle) * 0.62;
    strut.rotation.x = -Math.sin(angle) * 0.62;
    group.add(strut);
  }

  // 3. Decagonal main spacecraft bus
  const bus = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.92, 0.58, 10), goldFoilMat);
  bus.position.y = 0.15;
  group.add(bus);

  // 4. RTG Power Boom (3 cylindrical plutonium generators)
  const rtgBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 2.8, 10), boomMat);
  rtgBoom.rotation.z = Math.PI / 2;
  rtgBoom.position.set(-1.95, 0.05, 0);
  group.add(rtgBoom);
  for (let i = 0; i < 3; i++) {
    const rtg = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.42, 12), darkMetalMat);
    rtg.rotation.z = Math.PI / 2;
    rtg.position.set(-2.3 - i * 0.48, 0.05, 0);
    group.add(rtg);
    // Warm subtle thermal radiator collar
    const fin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.24, 0.06, 12),
      new THREE.MeshStandardMaterial({ color: 0x3f2e21, emissive: 0x7c2d12, emissiveIntensity: 0.45, roughness: 0.4, metalness: 0.7 })
    );
    fin.rotation.z = Math.PI / 2;
    fin.position.set(-2.3 - i * 0.48, 0.05, 0);
    group.add(fin);
  }

  // 5. Magnetometer Truss Boom
  const magBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 5.2, 8), boomMat);
  magBoom.rotation.z = -Math.PI / 2;
  magBoom.position.set(3.2, 0.15, 0.25);
  group.add(magBoom);

  // 6. Science scan platform
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.1, 0.12), boomMat);
  arm.position.set(0.4, 0.08, -1.0);
  arm.rotation.y = Math.PI / 2;
  group.add(arm);
  const platform = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 0.38), darkMetalMat);
  platform.position.set(0.4, 0.12, -1.55);
  group.add(platform);

  // 7. Golden Record plaque accent
  const record = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 24), goldFoilMat);
  record.rotation.x = Math.PI / 2;
  record.position.set(0, 0.15, 0.94);
  group.add(record);

  // 8. Twin plasma wave antennas
  for (const s of [-1, 1]) {
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 3.8, 6), boomMat);
    ant.position.set(s * 0.95, -0.7, -1.35);
    ant.rotation.z = s * 0.7;
    ant.rotation.x = -0.75;
    group.add(ant);
  }

  group.scale.setScalar(scale);
  return group;
}

export function buildISSModel(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0xdbe3ec,
    roughness: 0.36,
    metalness: 0.65,
  });
  const trussMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.55,
    metalness: 0.75,
  });
  const panelTex = createSolarPanelTexture();
  const solarMat = new THREE.MeshStandardMaterial({
    map: panelTex,
    emissive: 0x3b2205,
    emissiveIntensity: 0.45,
    roughness: 0.24,
    metalness: 0.85,
  });

  // Main Integrated Truss
  const truss = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.14, 0.14), trussMat);
  group.add(truss);

  // Central pressurized module spine
  const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.2, 16), metalMat);
  spine.rotation.x = Math.PI / 2;
  group.add(spine);

  // Columbus & Kibo side labs
  const sideLabs = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.1, 14), metalMat);
  sideLabs.rotation.z = Math.PI / 2;
  sideLabs.position.set(0, 0, 0.48);
  group.add(sideLabs);

  // Thermal radiator panels
  for (const xOff of [-0.65, 0.65]) {
    const rad = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.72), metalMat);
    rad.position.set(xOff, -0.05, -0.45);
    group.add(rad);
  }

  // Four pairs of solar array wings
  for (const xOff of [-1.85, -1.3, 1.3, 1.85]) {
    for (const zOff of [-0.82, 0.82]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.02, 1.35), solarMat);
      wing.position.set(xOff, 0, zOff);
      group.add(wing);
    }
  }

  group.scale.setScalar(scale);
  return group;
}

export function buildJWSTModel(scale = 1): THREE.Group {
  const group = new THREE.Group();
  const shieldMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.35,
    metalness: 0.72,
    side: THREE.DoubleSide,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xe6b437,
    roughness: 0.18,
    metalness: 0.96,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    roughness: 0.6,
    metalness: 0.65,
  });

  // 5-layer diamond Kapton sunshield
  const shape = new THREE.Shape();
  shape.moveTo(0, 1.9);
  shape.lineTo(1.25, 0.05);
  shape.lineTo(0, -1.8);
  shape.lineTo(-1.25, 0.05);
  shape.closePath();
  const shieldGeo = new THREE.ShapeGeometry(shape);
  for (let i = 0; i < 5; i++) {
    const layer = new THREE.Mesh(shieldGeo, shieldMat);
    layer.rotation.x = Math.PI / 2;
    layer.position.y = -0.18 - i * 0.06;
    layer.scale.setScalar(1 - i * 0.025);
    group.add(layer);
  }

  // Primary hexagonal gold mirror array (cluster of hexagons)
  const hexGeo = new THREE.CylinderGeometry(0.19, 0.19, 0.05, 6);
  const mirrorGroup = new THREE.Group();
  mirrorGroup.position.set(0, 0.65, -0.15);
  mirrorGroup.rotation.x = Math.PI / 2;
  const offsets: Array<[number, number]> = [
    [0, 0],
    [0.34, 0], [-0.34, 0],
    [0.17, 0.3], [-0.17, 0.3],
    [0.17, -0.3], [-0.17, -0.3],
    [0.51, 0.3], [-0.51, 0.3],
    [0.51, -0.3], [-0.51, -0.3],
    [0, 0.6], [0, -0.6],
  ];
  offsets.forEach(([x, y]) => {
    const seg = new THREE.Mesh(hexGeo, goldMat);
    seg.position.set(x, 0, y);
    mirrorGroup.add(seg);
  });
  group.add(mirrorGroup);

  // Secondary mirror boom
  const sec = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.06, 12), darkMat);
  sec.rotation.x = Math.PI / 2;
  sec.position.set(0, 0.65, 0.95);
  group.add(sec);

  group.scale.setScalar(scale);
  return group;
}
