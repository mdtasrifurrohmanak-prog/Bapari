import * as THREE from 'three';
import type {
  TryOn3DCategory,
  TryOn3DCompatibilityReport,
  TryOn3DWearableCategory,
} from '../types/tryon3d';

export interface ProceduralAvatarRig {
  group: THREE.Group;
  anchors: Record<TryOn3DWearableCategory, THREE.Object3D>;
  baseSkinObjects: THREE.Object3D[];
  dispose: () => void;
}

const STANDARD_HUMANOID_BONES = [
  'hips',
  'pelvis',
  'spine',
  'chest',
  'upperchest',
  'neck',
  'head',
  'leftshoulder',
  'rightshoulder',
  'leftarm',
  'rightarm',
  'leftupperarm',
  'rightupperarm',
  'leftforearm',
  'rightforearm',
  'lefthand',
  'righthand',
  'leftupleg',
  'rightupleg',
  'leftthigh',
  'rightthigh',
  'leftleg',
  'rightleg',
  'leftfoot',
  'rightfoot',
];

function createFabricWeaveTexture(baseHex: string, contrast = 0.08): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const base = new THREE.Color(baseHex);
    const r = Math.round(base.r * 255);
    const g = Math.round(base.g * 255);
    const b = Math.round(base.b * 255);
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, 0, size, size);

    const delta = Math.round(255 * contrast);
    const light = `rgba(${Math.min(255, r + delta)},${Math.min(255, g + delta)},${Math.min(255, b + delta)},0.28)`;
    const dark = `rgba(${Math.max(0, r - delta)},${Math.max(0, g - delta)},${Math.max(0, b - delta)},0.24)`;

    for (let y = 0; y < size; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? light : dark;
      ctx.fillRect(0, y, size, 1.5);
    }
    for (let x = 0; x < size; x += 6) {
      ctx.fillStyle = x % 12 === 0 ? dark : light;
      ctx.fillRect(x, 0, 1.5, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 4);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWatchDialTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 110, 12, 128, 128, 128);
    grad.addColorStop(0, '#fdfbf7');
    grad.addColorStop(0.85, '#e8e4da');
    grad.addColorStop(1, '#cfc8b8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Hour markers
    ctx.save();
    ctx.translate(128, 128);
    for (let i = 0; i < 12; i += 1) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 6);
      ctx.fillStyle = i % 3 === 0 ? '#18181b' : '#52525b';
      ctx.fillRect(-3, -110, i % 3 === 0 ? 6 : 4, i % 3 === 0 ? 24 : 14);
      ctx.restore();
    }
    // Minimal brand dot
    ctx.fillStyle = '#a16207';
    ctx.beginPath();
    ctx.arc(0, -56, 5, 0, Math.PI * 2);
    ctx.fill();
    // Hour hand
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 10);
    ctx.lineTo(-34, -46);
    ctx.stroke();
    // Minute hand
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, 12);
    ctx.lineTo(48, -60);
    ctx.stroke();
    // Center pin
    ctx.fillStyle = '#b45309';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 120);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.28)');
    grad.addColorStop(0.45, 'rgba(15, 23, 42, 0.12)');
    grad.addColorStop(0.8, 'rgba(15, 23, 42, 0.03)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry && !disposedGeometries.has(mesh.geometry)) {
      disposedGeometries.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const mats = Array.isArray(mesh.material)
      ? mesh.material
      : mesh.material
        ? [mesh.material]
        : [];
    for (const mat of mats) {
      if (disposedMaterials.has(mat)) continue;
      disposedMaterials.add(mat);
      const record = mat as unknown as Record<string, unknown>;
      for (const key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap']) {
        const val = record[key];
        if (val instanceof THREE.Texture && !disposedTextures.has(val)) {
          disposedTextures.add(val);
          val.dispose();
        }
      }
      mat.dispose();
    }
  });
}

function setShadow(obj: THREE.Object3D, cast = true, receive = true): void {
  obj.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = cast;
      child.receiveShadow = receive;
    }
  });
}

/**
 * Builds a clean, well-proportioned stylized male 3D avatar standing flush at y = 0.
 * Total height ~ 1.78 units (meters).
 * Includes named anchor sockets for automatic wearable snapping.
 */
export function buildProceduralMaleAvatar(skinHex = '#d5a37e'): ProceduralAvatarRig {
  const group = new THREE.Group();
  group.name = 'bapari_stylized_male_avatar';

  const skinMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skinHex),
    roughness: 0.56,
    metalness: 0.02,
  });

  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#231d1a'),
    roughness: 0.72,
    metalness: 0.04,
  });

  const eyeWhiteMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f7f7f7'),
    roughness: 0.25,
    metalness: 0.0,
  });

  const irisMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d221c'),
    roughness: 0.18,
    metalness: 0.05,
  });

  const lipMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b57964'),
    roughness: 0.62,
    metalness: 0.0,
  });

  // Base inner tank / shorts so avatar always looks tasteful even with items deselected
  const innerTeeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f1f5f9'),
    roughness: 0.88,
    metalness: 0.0,
  });
  const innerShortMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#334155'),
    roughness: 0.86,
    metalness: 0.0,
  });

  const baseSkinObjects: THREE.Object3D[] = [];
  let leftWristAnchor: THREE.Object3D | null = null;
  let headGlassesAnchor: THREE.Object3D | null = null;

  // --- Head ---
  const headGroup = new THREE.Group();
  headGroup.name = 'head_group';
  headGroup.position.set(0, 1.56, 0);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.108, 32, 24), skinMat);
  cranium.scale.set(0.92, 1.08, 0.98);
  headGroup.add(cranium);

  const jaw = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.062, 0.085, 24), skinMat);
  jaw.position.set(0, -0.058, 0.014);
  jaw.scale.set(1.0, 1.0, 0.95);
  headGroup.add(jaw);

  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.054, 20, 16), skinMat);
  chin.position.set(0, -0.095, 0.022);
  chin.scale.set(0.95, 0.72, 0.86);
  headGroup.add(chin);

  // Ears
  const earGeo = new THREE.SphereGeometry(0.024, 14, 12);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.position.set(side * 0.096, -0.008, -0.005);
    ear.scale.set(0.45, 1.12, 0.78);
    headGroup.add(ear);
  }

  // Stylized neat hair cap
  const hairTop = new THREE.Mesh(
    new THREE.SphereGeometry(0.114, 28, 20, 0, Math.PI * 2, 0, Math.PI * 0.57),
    hairMat
  );
  hairTop.position.set(0, 0.014, -0.008);
  hairTop.scale.set(0.94, 1.02, 1.01);
  headGroup.add(hairTop);

  const hairQuiff = new THREE.Mesh(new THREE.CapsuleGeometry(0.036, 0.088, 10, 16), hairMat);
  hairQuiff.rotation.z = Math.PI / 2 - 0.08;
  hairQuiff.position.set(0.004, 0.098, 0.044);
  hairQuiff.scale.set(1, 1, 0.78);
  headGroup.add(hairQuiff);

  // Eyebrows & eyes
  const browGeo = new THREE.BoxGeometry(0.036, 0.008, 0.012);
  const eyeGeo = new THREE.SphereGeometry(0.013, 14, 12);
  const irisGeo = new THREE.SphereGeometry(0.0075, 12, 10);
  for (const side of [-1, 1]) {
    const brow = new THREE.Mesh(browGeo, hairMat);
    brow.position.set(side * 0.036, 0.024, 0.093);
    brow.rotation.z = side * -0.08;
    headGroup.add(brow);

    const eye = new THREE.Mesh(eyeGeo, eyeWhiteMat);
    eye.position.set(side * 0.036, 0.004, 0.09);
    headGroup.add(eye);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.position.set(side * 0.036, 0.004, 0.1005);
    headGroup.add(iris);
  }

  // Nose
  const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.034, 8, 12), skinMat);
  nose.position.set(0, -0.016, 0.101);
  nose.rotation.x = 0.24;
  headGroup.add(nose);

  // Subtle mouth
  const mouth = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.036, 6, 10), lipMat);
  mouth.rotation.z = Math.PI / 2;
  mouth.position.set(0, -0.056, 0.09);
  headGroup.add(mouth);

  // Minimal neat beard shadow / jawline accent
  const beard = new THREE.Mesh(
    new THREE.SphereGeometry(0.088, 20, 14, 0, Math.PI * 2, Math.PI * 0.56, Math.PI * 0.36),
    hairMat
  );
  beard.position.set(0, -0.03, 0.02);
  beard.scale.set(0.95, 0.85, 0.96);
  headGroup.add(beard);

  // Exact glasses anchor attached directly to head
  headGlassesAnchor = new THREE.Object3D();
  headGlassesAnchor.name = 'anchor_glasses';
  headGlassesAnchor.position.set(0, 0.005, 0.095);
  headGroup.add(headGlassesAnchor);

  group.add(headGroup);

  // --- Neck ---
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.058, 0.11, 20), skinMat);
  neck.position.set(0, 1.435, 0);
  group.add(neck);

  // --- Torso (sculpted athletic V-taper) ---
  const torsoBase = new THREE.Group();
  torsoBase.name = 'torso_base';

  const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.148, 0.3, 28), innerTeeMat);
  chest.position.set(0, 1.24, 0);
  chest.scale.set(1.08, 1, 0.72);
  torsoBase.add(chest);

  const upperCollarSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 0.075, 24), skinMat);
  upperCollarSkin.position.set(0, 1.375, 0);
  upperCollarSkin.scale.set(1.05, 1, 0.68);
  torsoBase.add(upperCollarSkin);

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.142, 0.2, 24), innerTeeMat);
  abdomen.position.set(0, 1.0, 0);
  abdomen.scale.set(1.02, 1, 0.7);
  torsoBase.add(abdomen);

  const hips = new THREE.Mesh(new THREE.CylinderGeometry(0.148, 0.156, 0.19, 24), innerShortMat);
  hips.position.set(0, 0.84, 0);
  hips.scale.set(1.04, 1, 0.74);
  torsoBase.add(hips);

  group.add(torsoBase);

  // --- Arms ---
  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.name = side < 0 ? 'left_arm_group' : 'right_arm_group';
    armGroup.position.set(side * 0.215, 1.33, 0);
    armGroup.rotation.z = side * 0.14;

    const deltoid = new THREE.Mesh(new THREE.SphereGeometry(0.062, 18, 16), skinMat);
    armGroup.add(deltoid);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.044, 0.27, 18), skinMat);
    upperArm.position.set(0, -0.145, 0);
    armGroup.add(upperArm);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.043, 14, 12), skinMat);
    elbow.position.set(0, -0.28, 0);
    armGroup.add(elbow);

    const foreArmGroup = new THREE.Group();
    foreArmGroup.position.set(0, -0.28, 0);
    foreArmGroup.rotation.x = -0.14;
    foreArmGroup.rotation.z = side * -0.05;

    const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.032, 0.24, 18), skinMat);
    foreArm.position.set(0, -0.125, 0);
    foreArmGroup.add(foreArm);

    const wrist = new THREE.Mesh(new THREE.SphereGeometry(0.031, 12, 10), skinMat);
    wrist.position.set(0, -0.25, 0);
    foreArmGroup.add(wrist);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.038, 0.088, 0.068), skinMat);
    hand.position.set(0, -0.305, 0.004);
    foreArmGroup.add(hand);

    if (side === 1) {
      leftWristAnchor = new THREE.Object3D();
      leftWristAnchor.name = 'anchor_watch';
      leftWristAnchor.position.set(0, -0.24, 0);
      foreArmGroup.add(leftWristAnchor);
    }

    armGroup.add(foreArmGroup);
    group.add(armGroup);
    baseSkinObjects.push(armGroup);
  }

  // --- Legs (feet flush on y = 0) ---
  for (const side of [-1, 1]) {
    const legGroup = new THREE.Group();
    legGroup.name = side < 0 ? 'left_leg_group' : 'right_leg_group';
    legGroup.position.set(side * 0.092, 0.78, 0);

    const thighTop = new THREE.Mesh(new THREE.CylinderGeometry(0.082, 0.068, 0.2, 20), innerShortMat);
    thighTop.position.set(0, -0.08, 0);
    legGroup.add(thighTop);

    const thighSkin = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.054, 0.22, 20), skinMat);
    thighSkin.position.set(0, -0.28, 0);
    legGroup.add(thighSkin);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.053, 14, 12), skinMat);
    knee.position.set(0, -0.39, 0.006);
    legGroup.add(knee);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.036, 0.34, 18), skinMat);
    calf.position.set(0, -0.56, 0);
    legGroup.add(calf);

    const ankle = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 12), skinMat);
    ankle.position.set(0, -0.73, 0);
    legGroup.add(ankle);

    // Base bare foot touching y = 0
    const foot = new THREE.Mesh(new THREE.CapsuleGeometry(0.034, 0.105, 8, 14), skinMat);
    foot.rotation.x = Math.PI / 2;
    foot.position.set(0, -0.746, 0.052);
    foot.scale.set(1.02, 1.0, 0.72);
    legGroup.add(foot);

    group.add(legGroup);
  }

  setShadow(group, true, true);

  // Anchor sockets matching body coordinates for snapping wearables & custom GLBs
  const makeAnchor = (name: string, x: number, y: number, z: number) => {
    const a = new THREE.Object3D();
    a.name = name;
    a.position.set(x, y, z);
    group.add(a);
    return a;
  };

  const anchors: Record<TryOn3DWearableCategory, THREE.Object3D> = {
    panjabi: makeAnchor('anchor_panjabi', 0, 1.0, 0),
    pajama: makeAnchor('anchor_pajama', 0, 0.44, 0),
    shoes: makeAnchor('anchor_shoes', 0, 0.0, 0),
    watch: leftWristAnchor ?? makeAnchor('anchor_watch', 0.289, 0.818, 0.032),
    glasses: headGlassesAnchor ?? makeAnchor('anchor_glasses', 0, 1.565, 0.095),
  };

  return {
    group,
    anchors,
    baseSkinObjects,
    dispose: () => disposeObject3D(group),
  };
}

/**
 * Builds high-craft composite procedural 3D wearables so the Combo Try-On Builder
 * works out-of-the-box with zero external 404s.
 */
export function buildProceduralWearable(
  category: TryOn3DWearableCategory,
  colorHex: string,
  isSoftwareGl: boolean
): THREE.Group {
  const root = new THREE.Group();
  root.name = `procedural_${category}`;

  const safeColor = /^#?[0-9a-f]{3,8}$/i.test(colorHex.trim())
    ? colorHex.trim().startsWith('#')
      ? colorHex.trim()
      : `#${colorHex.trim()}`
    : '#1e293b';

  if (category === 'panjabi') {
    const weaveTex = createFabricWeaveTexture(safeColor, 0.09);
    const fabricMat = new THREE.MeshStandardMaterial({
      map: weaveTex,
      roughness: 0.86,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const isLight = new THREE.Color(safeColor).getHSL({ h: 0, s: 0, l: 0 }).l > 0.6;
    const trimHex = isLight ? '#92400e' : '#d4af37';
    const trimMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(trimHex),
      roughness: 0.42,
      metalness: 0.58,
    });
    const buttonMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d6b978'),
      roughness: 0.24,
      metalness: 0.82,
    });

    // Coordinates relative to anchor_panjabi (0, 1.0, 0)
    // Upper chest shell
    const chest = new THREE.Mesh(new THREE.CylinderGeometry(0.205, 0.172, 0.34, 32), fabricMat);
    chest.position.set(0, 0.22, 0);
    chest.scale.set(1.11, 1, 0.77);
    root.add(chest);

    // Mid body
    const waist = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.184, 0.26, 32), fabricMat);
    waist.position.set(0, -0.06, 0);
    waist.scale.set(1.09, 1, 0.78);
    root.add(waist);

    // Long Panjabi skirt (below waist, slightly flared with side slits visual)
    const skirtFront = new THREE.Mesh(
      new THREE.CylinderGeometry(0.184, 0.206, 0.36, 32, 1, true, -Math.PI * 0.46, Math.PI * 0.92),
      fabricMat
    );
    skirtFront.position.set(0, -0.35, 0.008);
    skirtFront.scale.set(1.09, 1, 0.79);
    root.add(skirtFront);

    const skirtBack = new THREE.Mesh(
      new THREE.CylinderGeometry(0.184, 0.206, 0.36, 32, 1, true, Math.PI * 0.54, Math.PI * 0.92),
      fabricMat
    );
    skirtBack.position.set(0, -0.35, -0.008);
    skirtBack.scale.set(1.09, 1, 0.79);
    root.add(skirtBack);

    // Hem trim along bottom edge
    const hemTrim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.006, 10, 48), trimMat);
    hemTrim.rotation.x = Math.PI / 2;
    hemTrim.position.set(0, -0.525, 0);
    hemTrim.scale.set(1.11, 0.79, 1);
    root.add(hemTrim);

    // Rounded shoulders
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.088, 20, 16), fabricMat);
      shoulder.position.set(side * 0.205, 0.34, 0);
      shoulder.scale.set(1.0, 0.85, 1.05);
      root.add(shoulder);

      // Long Panjabi sleeves with cuff trim
      const sleeveGroup = new THREE.Group();
      sleeveGroup.position.set(side * 0.218, 0.33, 0);
      sleeveGroup.rotation.z = side * 0.14;

      const upperSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.072, 0.058, 0.29, 20),
        fabricMat
      );
      upperSleeve.position.set(0, -0.15, 0);
      sleeveGroup.add(upperSleeve);

      const lowerSleeveGroup = new THREE.Group();
      lowerSleeveGroup.position.set(0, -0.28, 0);
      lowerSleeveGroup.rotation.x = -0.14;
      lowerSleeveGroup.rotation.z = side * -0.05;

      const lowerSleeve = new THREE.Mesh(
        new THREE.CylinderGeometry(0.057, 0.048, 0.23, 20),
        fabricMat
      );
      lowerSleeve.position.set(0, -0.115, 0);
      lowerSleeveGroup.add(lowerSleeve);

      const cuffTrim = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0505, 0.0505, 0.022, 20),
        trimMat
      );
      cuffTrim.position.set(0, -0.216, 0);
      lowerSleeveGroup.add(cuffTrim);

      sleeveGroup.add(lowerSleeveGroup);
      root.add(sleeveGroup);
    }

    // Mandarin Band Collar
    const collar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.076, 0.058, 28, 1, true),
      fabricMat
    );
    collar.position.set(0, 0.415, 0.002);
    root.add(collar);

    const collarTrim = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.0055, 8, 32), trimMat);
    collarTrim.rotation.x = Math.PI / 2;
    collarTrim.position.set(0, 0.44, 0.002);
    root.add(collarTrim);

    // Center embroidered placket + metallic buttons
    const placket = new THREE.Mesh(new THREE.BoxGeometry(0.048, 0.34, 0.016), trimMat);
    placket.position.set(0, 0.24, 0.148);
    placket.rotation.x = -0.08;
    root.add(placket);

    const placketInner = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.33, 0.018), fabricMat);
    placketInner.position.set(0, 0.24, 0.149);
    placketInner.rotation.x = -0.08;
    root.add(placketInner);

    for (let i = 0; i < 4; i += 1) {
      const btn = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 12, 10), buttonMat);
      btn.position.set(0, 0.36 - i * 0.068, 0.162 - i * 0.003);
      root.add(btn);
    }

    // Subtle chest pocket welt
    const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.068, 0.012, 0.012), trimMat);
    pocket.position.set(0.088, 0.23, 0.145);
    pocket.rotation.y = 0.24;
    root.add(pocket);
  } else if (category === 'pajama') {
    const weaveTex = createFabricWeaveTexture(safeColor, 0.06);
    const fabricMat = new THREE.MeshStandardMaterial({
      map: weaveTex,
      roughness: 0.88,
      metalness: 0.0,
    });

    // Coordinates relative to anchor_pajama (0, 0.44, 0)
    const waistband = new THREE.Mesh(new THREE.CylinderGeometry(0.156, 0.165, 0.12, 28), fabricMat);
    waistband.position.set(0, 0.41, 0);
    waistband.scale.set(1.06, 1, 0.78);
    root.add(waistband);

    for (const side of [-1, 1]) {
      const legThigh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.092, 0.072, 0.4, 22),
        fabricMat
      );
      legThigh.position.set(side * 0.092, 0.16, 0);
      root.add(legThigh);

      const legShin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.07, 0.048, 0.39, 22),
        fabricMat
      );
      legShin.position.set(side * 0.092, -0.22, 0);
      root.add(legShin);

      // Subtle ankle cuff fold
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.008, 8, 24), fabricMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.set(side * 0.092, -0.395, 0);
      root.add(cuff);
    }
  } else if (category === 'shoes') {
    const leatherMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(safeColor),
      roughness: 0.34,
      metalness: 0.08,
    });
    const soleMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#27221e'),
      roughness: 0.76,
      metalness: 0.04,
    });
    const buckleMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#d4af37'),
      roughness: 0.22,
      metalness: 0.88,
    });

    // Coordinates relative to anchor_shoes (0, 0, 0) — soles sit flush at y = 0
    for (const side of [-1, 1]) {
      const shoe = new THREE.Group();
      shoe.position.set(side * 0.092, 0, 0.042);

      const sole = new THREE.Mesh(new THREE.BoxGeometry(0.088, 0.022, 0.225), soleMat);
      sole.position.set(0, 0.011, 0.012);
      shoe.add(sole);

      const heel = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.03, 0.072), soleMat);
      heel.position.set(0, 0.015, -0.068);
      shoe.add(heel);

      // Upper vamp
      const vamp = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.108, 10, 16), leatherMat);
      vamp.rotation.x = Math.PI / 2;
      vamp.position.set(0, 0.044, 0.038);
      vamp.scale.set(1.04, 1.0, 0.68);
      shoe.add(vamp);

      // Heel quarter
      const quarter = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.045, 0.068, 18), leatherMat);
      quarter.position.set(0, 0.056, -0.048);
      quarter.scale.set(1.0, 1, 1.15);
      shoe.add(quarter);

      // Penny loafer metallic accent strap
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.086, 0.014, 0.026), leatherMat);
      strap.position.set(0, 0.074, 0.022);
      strap.rotation.x = 0.18;
      shoe.add(strap);

      const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.01, 0.016), buckleMat);
      buckle.position.set(0, 0.082, 0.024);
      buckle.rotation.x = 0.18;
      shoe.add(buckle);

      root.add(shoe);
    }
  } else if (category === 'watch') {
    const dialTex = createWatchDialTexture();
    const metalMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#c9a85f'),
      roughness: 0.2,
      metalness: 0.92,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(safeColor),
      roughness: 0.56,
      metalness: 0.08,
    });
    const dialMat = new THREE.MeshStandardMaterial({
      map: dialTex,
      roughness: 0.25,
      metalness: 0.1,
    });

    // Coordinates relative to anchor_watch on avatar's left wrist
    const watchGroup = new THREE.Group();
    watchGroup.rotation.z = 0.1;
    watchGroup.rotation.x = -0.14;

    const strap = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.0085, 12, 32), strapMat);
    strap.rotation.x = Math.PI / 2;
    watchGroup.add(strap);

    const caseBody = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.012, 24), metalMat);
    caseBody.rotation.z = Math.PI / 2;
    caseBody.position.set(0.046, 0, 0.01);
    watchGroup.add(caseBody);

    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.019, 24), dialMat);
    dial.rotation.y = Math.PI / 2;
    dial.position.set(0.0525, 0, 0.01);
    watchGroup.add(dial);

    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.008, 12), metalMat);
    crown.position.set(0.048, 0.023, 0.01);
    watchGroup.add(crown);

    root.add(watchGroup);
  } else if (category === 'glasses') {
    const frameMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(safeColor),
      roughness: 0.26,
      metalness: 0.72,
    });
    const lensMat = isSoftwareGl
      ? new THREE.MeshStandardMaterial({
          color: new THREE.Color('#0f172a'),
          transparent: true,
          opacity: 0.38,
          roughness: 0.1,
          metalness: 0.25,
        })
      : new THREE.MeshPhysicalMaterial({
          color: new THREE.Color('#1e293b'),
          transparent: true,
          opacity: 0.42,
          roughness: 0.08,
          metalness: 0.1,
          clearcoat: 1,
          clearcoatRoughness: 0.05,
        });

    // Coordinates relative to anchor_glasses (0, 1.565, 0.095)
    for (const side of [-1, 1]) {
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.025, 0.0036, 10, 28), frameMat);
      rim.position.set(side * 0.036, 0.003, 0.015);
      rim.scale.set(1.12, 0.9, 1);
      root.add(rim);

      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0235, 24), lensMat);
      lens.position.set(side * 0.036, 0.003, 0.0155);
      lens.scale.set(1.1, 0.88, 1);
      root.add(lens);

      // Temple arm back toward ears
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.0045, 0.115), frameMat);
      arm.position.set(side * 0.064, 0.005, -0.042);
      arm.rotation.y = side * -0.18;
      root.add(arm);
    }

    // Bridge
    const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0028, 0.022, 10), frameMat);
    bridge.rotation.z = Math.PI / 2;
    bridge.position.set(0, 0.009, 0.018);
    root.add(bridge);
  }

  setShadow(root, true, true);
  return root;
}

/**
 * Analyzes an uploaded GLB/GLTF scene for rigging/skeleton compatibility, scale,
 * and bone alignment so the Admin gets actionable Bengali warnings immediately.
 */
export function analyzeGltfCompatibility(
  scene: THREE.Object3D,
  category: TryOn3DCategory
): TryOn3DCompatibilityReport {
  let meshCount = 0;
  let skinnedMeshCount = 0;
  const boneNames = new Set<string>();

  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      skinnedMeshCount += 1;
      const skel = (obj as THREE.SkinnedMesh).skeleton;
      if (skel?.bones) {
        for (const b of skel.bones) {
          if (b.name) boneNames.add(b.name.toLowerCase().replace(/[^a-z]/g, ''));
        }
      }
    }
    if ((obj as THREE.Bone).isBone && obj.name) {
      boneNames.add(obj.name.toLowerCase().replace(/[^a-z]/g, ''));
    }
  });

  const matchedBones = STANDARD_HUMANOID_BONES.filter((target) =>
    Array.from(boneNames).some((actual) => actual.includes(target))
  );

  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  box.getSize(size);
  const modelHeight = Number.isFinite(size.y) ? Number(size.y.toFixed(3)) : 0;

  if (meshCount === 0) {
    return {
      compatible: false,
      level: 'error',
      hasSkeleton: false,
      skinnedMeshCount,
      meshCount,
      boneCount: boneNames.size,
      matchedBones,
      modelHeight,
      message: 'এই 3D ফাইলে কোনো দৃশ্যমান Mesh পাওয়া যায়নি। অন্য একটি GLB/GLTF ফাইল আপলোড করুন।',
    };
  }

  const hasSkeleton = skinnedMeshCount > 0 || boneNames.size > 0;

  if (category === 'avatar') {
    if (modelHeight < 0.2 || modelHeight > 20) {
      return {
        compatible: false,
        level: 'warning',
        hasSkeleton,
        skinnedMeshCount,
        meshCount,
        boneCount: boneNames.size,
        matchedBones,
        modelHeight,
        message: `মডেলের উচ্চতা অস্বাভাবিক (${modelHeight} ইউনিট)। Fit & Scale স্লাইডার দিয়ে উচ্চতা সমন্বয় করুন।`,
      };
    }
    if (!hasSkeleton) {
      return {
        compatible: true,
        level: 'warning',
        hasSkeleton: false,
        skinnedMeshCount,
        meshCount,
        boneCount: 0,
        matchedBones: [],
        modelHeight,
        message:
          'সতর্কতা: অ্যাভাটার মডেলে Skeleton/Rigging পাওয়া যায়নি। এটি স্ট্যাটিক ম্যানিকুইন হিসেবে দেখাবে এবং অ্যাংকর অ্যালাইনমেন্ট ব্যবহার করে পোশাক পরানো হবে।',
      };
    }
    return {
      compatible: true,
      level: matchedBones.length >= 6 ? 'ok' : 'warning',
      hasSkeleton: true,
      skinnedMeshCount,
      meshCount,
      boneCount: boneNames.size,
      matchedBones,
      modelHeight,
      message:
        matchedBones.length >= 6
          ? `সম্পূর্ণ সামঞ্জস্যপূর্ণ অ্যাভাটার! (${boneNames.size}টি bone ও ${matchedBones.length}টি স্ট্যান্ডার্ড হিউম্যানয়েড জয়েন্ট মিলেছে)`
          : `আংশিক সামঞ্জস্যপূর্ণ: Skeleton আছে (${boneNames.size}টি bone), তবে কিছু স্ট্যান্ডার্ড bone নাম মেলেনি। Scale/Position দিয়ে নিখুঁতভাবে ফিট করুন।`,
    };
  }

  // Wearables: rigid accessories (watch/glasses/shoes) don't need rigging
  if (category === 'watch' || category === 'glasses' || category === 'shoes') {
    return {
      compatible: true,
      level: 'ok',
      hasSkeleton,
      skinnedMeshCount,
      meshCount,
      boneCount: boneNames.size,
      matchedBones,
      modelHeight,
      message: `${meshCount}টি Mesh লোড হয়েছে। Position/Rotation/Scale স্লাইডার দিয়ে অ্যাভাটারের গায়ে নিখুঁতভাবে অ্যালাইন করুন।`,
    };
  }

  // Panjabi / Pajama: rigged preferred, static accepted with helpful warning
  if (!hasSkeleton) {
    return {
      compatible: true,
      level: 'warning',
      hasSkeleton: false,
      skinnedMeshCount,
      meshCount,
      boneCount: 0,
      matchedBones: [],
      modelHeight,
      message:
        'পোশাকটি স্ট্যাটিক (Rigging ছাড়া) হিসেবে আপলোড হয়েছে। অ্যাভাটারের মাপে বসাতে Fit / Position / Scale কন্ট্রোল ব্যবহার করুন।',
    };
  }

  return {
    compatible: true,
    level: 'ok',
    hasSkeleton: true,
    skinnedMeshCount,
    meshCount,
    boneCount: boneNames.size,
    matchedBones,
    modelHeight,
    message: `Rigged পোশাক পাওয়া গেছে (${boneNames.size}টি bone, ${meshCount}টি Mesh)। অ্যাভাটারের সঙ্গে দারুণভাবে ফিট হবে!`,
  };
}

/**
 * Applies Admin Transform (position, rotation in deg, uniform/axis scale, fitOffset)
 * cleanly to any loaded GLB/GLTF wrapper group.
 */
export function applyTryOnTransform(
  target: THREE.Object3D,
  transform: {
    position: { x: number; y: number; z: number };
    rotation: { x: number; y: number; z: number };
    scale: { x: number; y: number; z: number };
    uniformScale: number;
    fitOffset: number;
  }
): void {
  const u = Number.isFinite(transform.uniformScale) && transform.uniformScale > 0
    ? transform.uniformScale
    : 1;
  target.position.set(
    transform.position.x,
    transform.position.y + transform.fitOffset,
    transform.position.z
  );
  target.rotation.set(
    THREE.MathUtils.degToRad(transform.rotation.x),
    THREE.MathUtils.degToRad(transform.rotation.y),
    THREE.MathUtils.degToRad(transform.rotation.z)
  );
  target.scale.set(
    Math.max(0.05, transform.scale.x * u),
    Math.max(0.05, transform.scale.y * u),
    Math.max(0.05, transform.scale.z * u)
  );
}
