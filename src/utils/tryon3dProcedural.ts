import * as THREE from 'three';
import type {
  TryOn3DAvatarGender,
  TryOn3DCategory,
  TryOn3DCompatibilityReport,
  TryOn3DWearableCategory,
} from '../types/tryon3d';

const STANDARD_HUMANOID_BONES = [
  'hips',
  'pelvis',
  'spine',
  'spine1',
  'spine2',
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

export function normalizeBoneName(name: string): string {
  return name
    .toLowerCase()
    .replace(/^mixamorig\d*:?/i, '')
    .replace(/^armature[_:./-]?/i, '')
    .replace(/^bip0*\d+[_:./-]?/i, '')
    .replace(/[^a-z0-9]/g, '');
}

export function extractBoneMap(root: THREE.Object3D): Map<string, THREE.Bone> {
  const map = new Map<string, THREE.Bone>();
  root.traverse((obj) => {
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) {
      const skel = (obj as THREE.SkinnedMesh).skeleton;
      if (skel?.bones) {
        for (const bone of skel.bones) {
          if (bone.name) {
            const norm = normalizeBoneName(bone.name);
            if (norm && !map.has(norm)) map.set(norm, bone);
          }
        }
      }
    }
    if ((obj as THREE.Bone).isBone && obj.name) {
      const norm = normalizeBoneName(obj.name);
      if (norm && !map.has(norm)) map.set(norm, obj as THREE.Bone);
    }
  });
  return map;
}

/**
 * Attempts real runtime skeleton binding when a rigged garment GLB shares
 * bone names with the loaded Realistic Human Avatar GLB.
 * Returns number of rebound bones so the caller knows whether binding occurred.
 */
export function bindWearableToAvatarSkeleton(
  wearableScene: THREE.Object3D,
  avatarScene: THREE.Object3D
): number {
  const avatarBones = extractBoneMap(avatarScene);
  if (avatarBones.size === 0) return 0;

  let totalMatched = 0;
  wearableScene.traverse((obj) => {
    if (!(obj as THREE.SkinnedMesh).isSkinnedMesh) return;
    const skinned = obj as THREE.SkinnedMesh;
    const oldSkel = skinned.skeleton;
    if (!oldSkel?.bones?.length) return;

    let meshMatched = 0;
    const mappedBones = oldSkel.bones.map((bone) => {
      const norm = normalizeBoneName(bone.name || '');
      const target = avatarBones.get(norm);
      if (target) {
        meshMatched += 1;
        return target;
      }
      return bone;
    });

    if (meshMatched >= 3) {
      const nextSkel = new THREE.Skeleton(mappedBones, oldSkel.boneInverses);
      skinned.bind(nextSkel, skinned.bindMatrix);
      totalMatched = Math.max(totalMatched, meshMatched);
    }
  });

  return totalMatched;
}

/**
 * Finds real bone / anchor nodes on any uploaded Realistic Human Avatar (Mixamo,
 * Ready Player Me, Blender, Daz/Marketplace GLB) so static/rigid wearables snap cleanly.
 */
export function createAnchorsForAvatar(
  root: THREE.Group
): Record<TryOn3DWearableCategory, THREE.Object3D> {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const h = size.y > 0.4 ? size.y : 1.72;

  const bones = extractBoneMap(root);
  const getBoneWorldPos = (candidates: string[]): THREE.Vector3 | null => {
    for (const key of candidates) {
      const found = bones.get(key);
      if (found) {
        const pos = new THREE.Vector3();
        found.getWorldPosition(pos);
        return root.worldToLocal(pos);
      }
    }
    return null;
  };

  const makeAnchor = (
    name: string,
    fallback: [number, number, number],
    boneKeys: string[],
    offset: [number, number, number] = [0, 0, 0]
  ) => {
    const a = new THREE.Object3D();
    a.name = name;
    const bp = getBoneWorldPos(boneKeys);
    if (bp) {
      a.position.set(bp.x + offset[0], bp.y + offset[1], bp.z + offset[2]);
    } else {
      a.position.set(fallback[0] + offset[0], fallback[1] + offset[1], fallback[2] + offset[2]);
    }
    root.add(a);
    return a;
  };

  return {
    panjabi: makeAnchor('anchor_panjabi', [0, h * 0.57, 0], ['spine1', 'spine', 'chest']),
    three_piece: makeAnchor('anchor_three_piece', [0, h * 0.55, 0], ['spine1', 'spine', 'chest']),
    kamiz: makeAnchor('anchor_kamiz', [0, h * 0.56, 0], ['spine1', 'spine', 'chest']),
    orna: makeAnchor('anchor_orna', [0, h * 0.72, 0], ['upperchest', 'chest', 'neck']),
    pajama: makeAnchor('anchor_pajama', [0, h * 0.25, 0], ['hips', 'pelvis']),
    salwar: makeAnchor('anchor_salwar', [0, h * 0.25, 0], ['hips', 'pelvis']),
    shoes: makeAnchor('anchor_shoes', [0, 0, 0], []),
    watch: makeAnchor(
      'anchor_watch',
      [h * 0.165, h * 0.46, h * 0.02],
      ['lefthand', 'leftforearm', 'leftwrist']
    ),
    glasses: makeAnchor('anchor_glasses', [0, h * 0.89, h * 0.06], ['head'], [0, 0.02, 0.06]),
    accessories: makeAnchor('anchor_accessories', [0, h * 0.74, 0.04], ['neck', 'upperchest', 'head']),
  };
}

export function createSoftContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 8, 128, 128, 120);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.26)');
    grad.addColorStop(0.45, 'rgba(15, 23, 42, 0.11)');
    grad.addColorStop(0.8, 'rgba(15, 23, 42, 0.025)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Admin-only translucent alignment guide (strictly NOT shown to customers as a final avatar).
 * Helps Admin visually align clothing GLBs vertically/horizontally when no avatar GLB is uploaded yet.
 */
export function buildAdminAlignmentGuide(gender: TryOn3DAvatarGender): THREE.Group {
  const g = new THREE.Group();
  g.name = 'admin_alignment_guide';
  const isFemale = gender === 'female';
  const h = isFemale ? 1.66 : 1.78;
  const scaleW = isFemale ? 0.86 : 1.0;

  const wireMat = new THREE.MeshBasicMaterial({
    color: 0x94a3b8,
    wireframe: true,
    transparent: true,
    opacity: 0.32,
  });
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x64748b,
    transparent: true,
    opacity: 0.45,
  });

  // Minimal wireframe reference torso/head/legs height markers
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 10, 8), wireMat);
  head.position.set(0, h - 0.13, 0);
  g.add(head);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.165 * scaleW, 0.135 * scaleW, h * 0.32, 12),
    wireMat
  );
  torso.position.set(0, h * 0.65, 0);
  torso.scale.set(1.08, 1, 0.68);
  g.add(torso);

  const pelvis = new THREE.Mesh(
    new THREE.CylinderGeometry(0.135 * scaleW, 0.145 * scaleW, h * 0.11, 12),
    wireMat
  );
  pelvis.position.set(0, h * 0.47, 0);
  pelvis.scale.set(1.05, 1, 0.72);
  g.add(pelvis);

  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.062 * scaleW, 0.036, h * 0.42, 10),
      wireMat
    );
    leg.position.set(side * 0.085 * scaleW, h * 0.21, 0);
    g.add(leg);
  }

  // Vertical center axis plumb line
  const axisGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, h, 0),
  ]);
  g.add(new THREE.Line(axisGeo, lineMat));

  return g;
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

/**
 * Analyzes an uploaded GLB/GLTF scene for Skeleton/Rigging compatibility,
 * bone naming, height scale, and overlap with the active gender's Default Avatar.
 */
export function analyzeGltfCompatibility(
  scene: THREE.Object3D,
  category: TryOn3DCategory,
  referenceAvatarBoneNames?: string[]
): TryOn3DCompatibilityReport {
  let meshCount = 0;
  let skinnedMeshCount = 0;

  scene.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) meshCount += 1;
    if ((obj as THREE.SkinnedMesh).isSkinnedMesh) skinnedMeshCount += 1;
  });

  const boneMap = extractBoneMap(scene);
  const boneNames = Array.from(boneMap.keys());
  const matchedBones = STANDARD_HUMANOID_BONES.filter((target) =>
    boneNames.some((actual) => actual === target || actual.includes(target))
  );

  // Compare directly against uploaded Default Avatar bones when checking wearables
  let avatarMatchPercent: number | undefined;
  if (category !== 'avatar' && referenceAvatarBoneNames && referenceAvatarBoneNames.length > 0 && boneNames.length > 0) {
    const refSet = new Set(referenceAvatarBoneNames.map(normalizeBoneName));
    const overlap = boneNames.filter((b) => refSet.has(b)).length;
    avatarMatchPercent = Math.round((overlap / Math.max(1, boneNames.length)) * 100);
  }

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
      boneCount: boneNames.length,
      matchedBones,
      boneNames: boneNames.slice(0, 80),
      modelHeight,
      message: 'এই 3D ফাইলে কোনো দৃশ্যমান Mesh পাওয়া যায়নি। একটি সঠিক GLB/GLTF ফাইল আপলোড করুন।',
    };
  }

  const hasSkeleton = skinnedMeshCount > 0 || boneNames.length > 0;

  if (category === 'avatar') {
    if (modelHeight < 0.2 || modelHeight > 25) {
      return {
        compatible: false,
        level: 'warning',
        hasSkeleton,
        skinnedMeshCount,
        meshCount,
        boneCount: boneNames.length,
        matchedBones,
        boneNames: boneNames.slice(0, 80),
        modelHeight,
        message: `মডেলের উচ্চতা অস্বাভাবিক (${modelHeight} ইউনিট)। Scale স্লাইডার দিয়ে উচ্চতা ঠিক করুন।`,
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
        boneNames: [],
        modelHeight,
        message:
          'সতর্কতা: অ্যাভাটারে Skeleton/Rigging পাওয়া যায়নি। পোশাক অ্যাংকর ও Position/Scale দিয়ে বসাতে হবে। Rigged Avatar ব্যবহার করলে পোশাক নিখুঁতভাবে ফিট হবে।',
      };
    }
    return {
      compatible: true,
      level: matchedBones.length >= 6 ? 'ok' : 'warning',
      hasSkeleton: true,
      skinnedMeshCount,
      meshCount,
      boneCount: boneNames.length,
      matchedBones,
      boneNames: boneNames.slice(0, 80),
      modelHeight,
      message:
        matchedBones.length >= 6
          ? `সম্পূর্ণ সামঞ্জস্যপূর্ণ Realistic Avatar! (${boneNames.length}টি bone ও ${matchedBones.length}টি হিউম্যানয়েড জয়েন্ট মিলেছে)`
          : `আংশিক সামঞ্জস্যপূর্ণ: ${boneNames.length}টি bone পাওয়া গেছে। পোশাকের সঙ্গে মিলিয়ে Position/Scale অ্যাডজাস্ট করুন।`,
    };
  }

  // Rigid accessories (watch, glasses, shoes, accessories)
  if (category === 'watch' || category === 'glasses' || category === 'shoes' || category === 'accessories') {
    return {
      compatible: true,
      level: 'ok',
      hasSkeleton,
      skinnedMeshCount,
      meshCount,
      boneCount: boneNames.length,
      matchedBones,
      boneNames: boneNames.slice(0, 80),
      avatarMatchPercent,
      modelHeight,
      message: `${meshCount}টি Mesh লোড হয়েছে। Avatar-এর গায়ে নিখুঁতভাবে বসাতে Position / Rotation / Scale / Fit স্লাইডার ব্যবহার করুন।`,
    };
  }

  // Garments (panjabi, pajama, three_piece, salwar, kamiz, orna)
  if (!hasSkeleton) {
    return {
      compatible: true,
      level: 'warning',
      hasSkeleton: false,
      skinnedMeshCount,
      meshCount,
      boneCount: 0,
      matchedBones: [],
      boneNames: [],
      modelHeight,
      message:
        'পোশাকটি Static Mesh (Rigging ছাড়া)। Avatar-এর সাথে নিখুঁতভাবে বসাতে Fit / Position / Scale কন্ট্রোল দিয়ে অ্যালাইন করুন।',
    };
  }

  if (avatarMatchPercent !== undefined) {
    if (avatarMatchPercent >= 50) {
      return {
        compatible: true,
        level: 'ok',
        hasSkeleton: true,
        skinnedMeshCount,
        meshCount,
        boneCount: boneNames.length,
        matchedBones,
        boneNames: boneNames.slice(0, 80),
        avatarMatchPercent,
        modelHeight,
        message: `Skeleton Compatibility: ${avatarMatchPercent}% ম্যাচ! Default Avatar-এর সাথে অটো-বাইন্ড করে বাস্তবসম্মতভাবে পরানো হবে।`,
      };
    }
    return {
      compatible: true,
      level: 'warning',
      hasSkeleton: true,
      skinnedMeshCount,
      meshCount,
      boneCount: boneNames.length,
      matchedBones,
      boneNames: boneNames.slice(0, 80),
      avatarMatchPercent,
      modelHeight,
      message: `সতর্কতা: Default Avatar-এর সাথে মাত্র ${avatarMatchPercent}% bone মিলেছে। Position/Scale/Rotation দিয়ে Fit সমন্বয় করুন অথবা একই Rig (যেমন Mixamo/RPM) ব্যবহার করুন।`,
    };
  }

  return {
    compatible: true,
    level: 'ok',
    hasSkeleton: true,
    skinnedMeshCount,
    meshCount,
    boneCount: boneNames.length,
    matchedBones,
    boneNames: boneNames.slice(0, 80),
    modelHeight,
    message: `Rigged পোশাক পাওয়া গেছে (${boneNames.length}টি bone, ${meshCount}টি Mesh)।`,
  };
}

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
  const u =
    Number.isFinite(transform.uniformScale) && transform.uniformScale > 0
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
