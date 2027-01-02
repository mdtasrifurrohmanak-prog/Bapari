import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AlertTriangle, Box, Loader2 } from 'lucide-react';
import type {
  TryOn3DAsset,
  TryOn3DAvatarGender,
  TryOn3DCameraPreset,
  TryOn3DCategory,
  TryOn3DCompatibilityReport,
  TryOn3DSelections,
  TryOn3DTransform,
  TryOn3DWearableCategory,
} from '../types/tryon3d';
import { resolveTryOn3DAssetSource } from '../firebase/tryon3dStore';
import {
  analyzeGltfCompatibility,
  applyTryOnTransform,
  bindWearableToAvatarSkeleton,
  buildAdminAlignmentGuide,
  createAnchorsForAvatar,
  createSoftContactShadowTexture,
  disposeObject3D,
} from '../utils/tryon3dProcedural';

export interface TryOn3DViewerProps {
  /** Active gender ('male' | 'female') */
  gender: TryOn3DAvatarGender;
  /** Uploaded Realistic Human Avatar GLB/GLTF asset (required for true customer 3D avatar rendering) */
  avatarAsset?: TryOn3DAsset | null;
  /** All active uploaded 3D wearable assets matching current gender */
  wearableAssets?: TryOn3DAsset[];
  /** Customer selected items per wearable category */
  selections?: TryOn3DSelections;
  /** Camera preset trigger */
  cameraPreset?: { preset: TryOn3DCameraPreset; nonce: number } | null;
  /** External zoom trigger (+1 zoom in, -1 zoom out) */
  zoomCommand?: { dir: 1 | -1; nonce: number } | null;
  /** Optional height class */
  className?: string;
  /** Optional studio preview photo shown softly when no realistic GLB avatar is uploaded yet */
  emptyAvatarReferenceImage?: string;
  /** Admin live preview mode */
  adminPreview?: {
    gender: TryOn3DAvatarGender;
    category: TryOn3DCategory;
    asset?: TryOn3DAsset | null;
    fileBuffer?: ArrayBuffer | null;
    externalUrl?: string;
    referenceAvatarAsset?: TryOn3DAsset | null;
    referenceAvatarBones?: string[];
    transform: TryOn3DTransform;
    onCompatibilityReport?: (report: TryOn3DCompatibilityReport) => void;
  };
  /** Optional overlay children (solid crisp pills/buttons — NO backdrop-blur over WebGL canvas) */
  children?: React.ReactNode;
}

const ALL_WEARABLE_KEYS: TryOn3DWearableCategory[] = [
  'panjabi',
  'pajama',
  'three_piece',
  'salwar',
  'kamiz',
  'orna',
  'shoes',
  'watch',
  'glasses',
  'accessories',
];

function detectSoftwareWebGL(): boolean {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '')
      : String(gl.getParameter(gl.RENDERER) || '');
    const software = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
    const loseExt = gl.getExtension('WEBGL_lose_context');
    if (loseExt) loseExt.loseContext();
    return software;
  } catch {
    return true;
  }
}

function getCameraGoalForPreset(preset: TryOn3DCameraPreset): {
  pos: THREE.Vector3;
  target: THREE.Vector3;
} {
  switch (preset) {
    case 'back':
      return { pos: new THREE.Vector3(0, 1.05, -3.1), target: new THREE.Vector3(0, 0.9, 0) };
    case 'left':
      return { pos: new THREE.Vector3(-3.0, 1.05, 0.01), target: new THREE.Vector3(0, 0.9, 0) };
    case 'right':
      return { pos: new THREE.Vector3(3.0, 1.05, 0.01), target: new THREE.Vector3(0, 0.9, 0) };
    case 'front':
    case 'reset':
    default:
      return { pos: new THREE.Vector3(0, 1.05, 3.1), target: new THREE.Vector3(0, 0.9, 0) };
  }
}

function normalizeLoadedAvatar(scene: THREE.Object3D, targetHeight: number): THREE.Group {
  const wrapper = new THREE.Group();
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  box.getSize(size);

  // Normalize extreme exporter units (cm/mm) softly toward real human meters
  let factor = 1;
  if (size.y > 0.001 && (size.y < 0.7 || size.y > 3.4)) {
    factor = targetHeight / size.y;
  }
  scene.scale.multiplyScalar(factor);
  scene.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(scene);
  const normCenter = new THREE.Vector3();
  normBox.getCenter(normCenter);
  scene.position.x -= normCenter.x;
  scene.position.z -= normCenter.z;
  scene.position.y -= normBox.min.y; // Stand flush on white studio floor y = 0

  scene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      const mat = (child as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (mat && mat.map) {
        mat.map.colorSpace = THREE.SRGBColorSpace;
      }
    }
  });

  wrapper.add(scene);
  return wrapper;
}

function parseGltfFromBuffer(loader: GLTFLoader, buffer: ArrayBuffer): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.parse(
      buffer,
      '',
      (gltf) => resolve(gltf.scene),
      (err) => reject(err)
    );
  });
}

function loadGltfFromUrl(loader: GLTFLoader, url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    loader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => reject(err)
    );
  });
}

interface WearableEntry {
  wrapper: THREE.Group;
  key: string;
  targetScale: number;
  currentScale: number;
  reboundToSkeleton: boolean;
}

export const TryOn3DViewer: React.FC<TryOn3DViewerProps> = ({
  gender,
  avatarAsset,
  wearableAssets = [],
  selections = {},
  cameraPreset,
  zoomCommand,
  className = 'h-[450px] sm:h-[540px]',
  emptyAvatarReferenceImage,
  adminPreview,
  children,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loadingCount, setLoadingCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [avatarLoaded, setAvatarLoaded] = useState(false);
  const [reboundNotice, setReboundNotice] = useState<string>('');

  const sceneCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    loader: GLTFLoader;
    isSoftwareGl: boolean;
    avatarRoot: THREE.Group;
    loadedAvatarWrapper: THREE.Group | null;
    loadedAvatarScene: THREE.Object3D | null;
    avatarAnchors: Record<TryOn3DWearableCategory, THREE.Object3D> | null;
    adminGuideGroup: THREE.Group | null;
    wearableEntries: Partial<Record<TryOn3DWearableCategory, WearableEntry>>;
    adminPreviewGroup: THREE.Group | null;
    requestRender: () => void;
    cameraGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
  } | null>(null);

  const activeAvatarSeqRef = useRef(0);
  const wearableSeqRef = useRef<Record<TryOn3DWearableCategory, number>>({
    panjabi: 0,
    pajama: 0,
    three_piece: 0,
    salwar: 0,
    kamiz: 0,
    orna: 0,
    shoes: 0,
    watch: 0,
    glasses: 0,
    accessories: 0,
  });
  const previewSeqRef = useRef(0);
  const adminPreviewRef = useRef(adminPreview);
  adminPreviewRef.current = adminPreview;

  // 1. Initialize pure-white PBR studio once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: isSoftwareGl ? 'low-power' : 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = container.getBoundingClientRect();
    const width = Math.max(240, rect.width || 400);
    const height = Math.max(240, rect.height || 480);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 45);
    camera.position.set(0, 1.05, 3.1);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.9, 0);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.minDistance = 1.0;
    controls.maxDistance = 6.0;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();

    // Realistic neutral photographic 3-point studio lighting (ideal for real skin textures)
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xe5e7eb, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf2, 1.45);
    keyLight.position.set(2.5, 4.2, 3.8);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2;
      keyLight.shadow.camera.right = 2;
      keyLight.shadow.camera.top = 2.6;
      keyLight.shadow.camera.bottom = -0.6;
      keyLight.shadow.bias = -0.0004;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xe0ecff, 0.62);
    fillLight.position.set(-3.0, 2.2, 2.2);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.68);
    rimLight.position.set(-0.4, 3.0, -3.5);
    scene.add(rimLight);

    const shadowTex = createSoftContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.55, 1.55),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    scene.add(shadowPlane);

    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.47, 0.48, 72),
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.003;
    scene.add(floorRing);

    const avatarRoot = new THREE.Group();
    avatarRoot.name = 'realistic_avatar_root';
    scene.add(avatarRoot);

    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');

    let rafId = 0;
    let renderScheduled = false;
    let disposed = false;
    let lastTime = performance.now();

    const stepFrame = () => {
      if (disposed) return;
      renderScheduled = false;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      let needsMore = false;
      const ctx = sceneCtxRef.current;

      if (ctx && ctx.cameraGoal) {
        const g = ctx.cameraGoal;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, g.pos.x, 7.5, dt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, g.pos.y, 7.5, dt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, g.pos.z, 7.5, dt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, g.target.x, 7.5, dt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, g.target.y, 7.5, dt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, g.target.z, 7.5, dt);
        if (
          camera.position.distanceTo(g.pos) > 0.012 ||
          controls.target.distanceTo(g.target) > 0.008
        ) {
          needsMore = true;
        } else {
          camera.position.copy(g.pos);
          controls.target.copy(g.target);
          ctx.cameraGoal = null;
        }
      }

      if (ctx) {
        for (const cat of ALL_WEARABLE_KEYS) {
          const entry = ctx.wearableEntries[cat];
          if (!entry || entry.reboundToSkeleton) continue;
          const nextScale = THREE.MathUtils.damp(entry.currentScale, entry.targetScale, 12, dt);
          if (Math.abs(nextScale - entry.targetScale) > 0.005) {
            entry.currentScale = nextScale;
            needsMore = true;
          } else {
            entry.currentScale = entry.targetScale;
          }
          entry.wrapper.scale.setScalar(entry.currentScale);
        }
      }

      if (controls.update()) needsMore = true;
      renderer.render(scene, camera);

      if (needsMore && !disposed) requestRender();
    };

    const requestRender = () => {
      if (disposed || renderScheduled) return;
      renderScheduled = true;
      if (isSoftwareGl) {
        window.setTimeout(() => {
          if (!disposed) rafId = window.requestAnimationFrame(stepFrame);
        }, 16);
      } else {
        rafId = window.requestAnimationFrame(stepFrame);
      }
    };

    const handleControlStart = () => {
      if (sceneCtxRef.current) sceneCtxRef.current.cameraGoal = null;
    };
    const handleControlChange = () => requestRender();
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    sceneCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      loader,
      isSoftwareGl,
      avatarRoot,
      loadedAvatarWrapper: null,
      loadedAvatarScene: null,
      avatarAnchors: null,
      adminGuideGroup: null,
      wearableEntries: {},
      adminPreviewGroup: null,
      requestRender,
      cameraGoal: null,
    };

    requestRender();

    const ro = new ResizeObserver(() => {
      if (disposed || !mountRef.current) return;
      const r = mountRef.current.getBoundingClientRect();
      const w = Math.max(200, r.width);
      const h = Math.max(200, r.height);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false);

    return () => {
      disposed = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      ro.disconnect();
      controls.removeEventListener('start', handleControlStart);
      controls.removeEventListener('change', handleControlChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      disposeObject3D(scene);
      envTex.dispose();
      pmrem.dispose();
      shadowTex.dispose();
      renderer.dispose();
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  // 2. Camera Presets
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !cameraPreset) return;
    ctx.cameraGoal = getCameraGoalForPreset(cameraPreset.preset);
    ctx.requestRender();
  }, [cameraPreset]);

  // 3. Zoom Commands
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !zoomCommand) return;
    const offset = ctx.camera.position.clone().sub(ctx.controls.target);
    const factor = zoomCommand.dir > 0 ? 0.78 : 1.28;
    const nextDist = THREE.MathUtils.clamp(
      offset.length() * factor,
      ctx.controls.minDistance,
      ctx.controls.maxDistance
    );
    offset.setLength(nextDist);
    ctx.cameraGoal = {
      pos: ctx.controls.target.clone().add(offset),
      target: ctx.controls.target.clone(),
    };
    ctx.requestRender();
  }, [zoomCommand]);

  // Clear all active wearables helper
  const clearAllWearables = (ctx: NonNullable<typeof sceneCtxRef.current>) => {
    for (const cat of ALL_WEARABLE_KEYS) {
      const entry = ctx.wearableEntries[cat];
      if (!entry) continue;
      entry.wrapper.parent?.remove(entry.wrapper);
      disposeObject3D(entry.wrapper);
      delete ctx.wearableEntries[cat];
      wearableSeqRef.current[cat] += 1;
    }
  };

  // 4. Load Realistic Uploaded Avatar (NO cartoon/stylized fallback for customers!)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    if (adminPreview?.category === 'avatar') return;

    const targetAvatar = adminPreview ? adminPreview.referenceAvatarAsset : avatarAsset;
    const activeGender = adminPreview ? adminPreview.gender : gender;
    const seq = ++activeAvatarSeqRef.current;

    const removeAvatar = () => {
      if (ctx.loadedAvatarWrapper) {
        ctx.avatarRoot.remove(ctx.loadedAvatarWrapper);
        disposeObject3D(ctx.loadedAvatarWrapper);
        ctx.loadedAvatarWrapper = null;
        ctx.loadedAvatarScene = null;
        ctx.avatarAnchors = null;
      }
      setAvatarLoaded(false);
    };

    if (!targetAvatar) {
      removeAvatar();
      clearAllWearables(ctx);
      if (adminPreview) {
        if (ctx.adminGuideGroup) {
          ctx.avatarRoot.remove(ctx.adminGuideGroup);
          disposeObject3D(ctx.adminGuideGroup);
        }
        const guide = buildAdminAlignmentGuide(activeGender);
        ctx.adminGuideGroup = guide;
        ctx.avatarRoot.add(guide);
      } else if (ctx.adminGuideGroup) {
        ctx.avatarRoot.remove(ctx.adminGuideGroup);
        disposeObject3D(ctx.adminGuideGroup);
        ctx.adminGuideGroup = null;
      }
      ctx.requestRender();
      return;
    }

    if (ctx.adminGuideGroup) {
      ctx.avatarRoot.remove(ctx.adminGuideGroup);
      disposeObject3D(ctx.adminGuideGroup);
      ctx.adminGuideGroup = null;
    }

    let cancelled = false;
    setLoadingCount((c) => c + 1);
    setErrorMsg('');

    void (async () => {
      try {
        const src = await resolveTryOn3DAssetSource(targetAvatar);
        if (!src || cancelled || seq !== activeAvatarSeqRef.current) {
          if (!src && !cancelled) {
            removeAvatar();
            setErrorMsg('নির্বাচিত Realistic Avatar ফাইলটি পাওয়া যায়নি। Admin থেকে পুনরায় আপলোড বা External URL দিন।');
          }
          return;
        }
        const raw =
          src.type === 'buffer'
            ? await parseGltfFromBuffer(ctx.loader, src.buffer.slice(0))
            : await loadGltfFromUrl(ctx.loader, src.url);
        if (cancelled || seq !== activeAvatarSeqRef.current) {
          disposeObject3D(raw);
          return;
        }

        const targetHeight = activeGender === 'female' ? 1.66 : 1.78;
        const normalized = normalizeLoadedAvatar(raw, targetHeight);
        const wrapper = new THREE.Group();
        wrapper.name = `realistic_avatar_${activeGender}`;
        wrapper.add(normalized);
        applyTryOnTransform(wrapper, targetAvatar.transform);

        removeAvatar();
        ctx.loadedAvatarWrapper = wrapper;
        ctx.loadedAvatarScene = raw;
        ctx.avatarAnchors = createAnchorsForAvatar(wrapper);
        ctx.avatarRoot.add(wrapper);
        setAvatarLoaded(true);
        ctx.requestRender();
      } catch {
        if (!cancelled && seq === activeAvatarSeqRef.current) {
          removeAvatar();
          setErrorMsg('Realistic 3D Avatar লোড করা যায়নি। .glb/.gltf ফাইল বা URL-এর CORS পারমিশন যাচাই করুন।');
        }
      } finally {
        if (!cancelled) setLoadingCount((c) => Math.max(0, c - 1));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    gender,
    avatarAsset?.id,
    avatarAsset?.updatedAt,
    avatarAsset?.externalUrl,
    avatarAsset?.storageMode,
    avatarAsset?.transform.position.x,
    avatarAsset?.transform.position.y,
    avatarAsset?.transform.position.z,
    avatarAsset?.transform.rotation.x,
    avatarAsset?.transform.rotation.y,
    avatarAsset?.transform.rotation.z,
    avatarAsset?.transform.scale.x,
    avatarAsset?.transform.scale.y,
    avatarAsset?.transform.scale.z,
    avatarAsset?.transform.uniformScale,
    avatarAsset?.transform.fitOffset,
    adminPreview?.category,
    adminPreview?.gender,
    adminPreview?.referenceAvatarAsset?.id,
    adminPreview?.referenceAvatarAsset?.updatedAt,
  ]);

  // 5. Customer Wearable Loading (REAL GLB/GLTF only — auto Skeleton bind or bone anchor attach)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || adminPreview) return;

    if (!ctx.loadedAvatarWrapper || !ctx.loadedAvatarScene) {
      clearAllWearables(ctx);
      return;
    }

    for (const cat of ALL_WEARABLE_KEYS) {
      const sel = selections[cat];
      const existing = ctx.wearableEntries[cat];

      if (!sel) {
        if (existing) {
          existing.wrapper.parent?.remove(existing.wrapper);
          disposeObject3D(existing.wrapper);
          delete ctx.wearableEntries[cat];
          wearableSeqRef.current[cat] += 1;
          ctx.requestRender();
        }
        continue;
      }

      const matchedAsset = sel.assetId
        ? wearableAssets.find((a) => a.id === sel.assetId)
        : wearableAssets.find(
            (a) =>
              a.active &&
              a.category === cat &&
              sel.productId &&
              a.linkedProductId === sel.productId &&
              (a.gender === gender || a.gender === 'unisex')
          );

      if (!matchedAsset) {
        if (existing) {
          existing.wrapper.parent?.remove(existing.wrapper);
          disposeObject3D(existing.wrapper);
          delete ctx.wearableEntries[cat];
          ctx.requestRender();
        }
        continue;
      }

      const desiredKey = `asset:${matchedAsset.id}:${matchedAsset.updatedAt}:${avatarAsset?.id || ''}`;
      if (existing && existing.key === desiredKey) continue;

      const seq = ++wearableSeqRef.current[cat];
      setLoadingCount((c) => c + 1);
      setReboundNotice('');

      void (async () => {
        try {
          const src = await resolveTryOn3DAssetSource(matchedAsset);
          if (!src || seq !== wearableSeqRef.current[cat]) return;
          const loaded =
            src.type === 'buffer'
              ? await parseGltfFromBuffer(ctx.loader, src.buffer.slice(0))
              : await loadGltfFromUrl(ctx.loader, src.url);
          if (seq !== wearableSeqRef.current[cat] || !ctx.loadedAvatarWrapper || !ctx.loadedAvatarScene) {
            disposeObject3D(loaded);
            return;
          }

          loaded.traverse((child) => {
            if ((child as THREE.Mesh).isMesh) {
              child.castShadow = true;
              child.receiveShadow = true;
            }
          });

          const prev = ctx.wearableEntries[cat];
          if (prev) {
            prev.wrapper.parent?.remove(prev.wrapper);
            disposeObject3D(prev.wrapper);
          }

          // Try true Skeleton bone rebinding first for rigged marketplace garments
          const matchedBones = bindWearableToAvatarSkeleton(loaded, ctx.loadedAvatarScene);
          const wrapper = new THREE.Group();
          wrapper.name = `wearable_wrapper_${cat}`;
          applyTryOnTransform(loaded, matchedAsset.transform);
          wrapper.add(loaded);

          if (matchedBones >= 3) {
            ctx.loadedAvatarWrapper.add(wrapper);
            ctx.wearableEntries[cat] = {
              wrapper,
              key: desiredKey,
              targetScale: 1,
              currentScale: 1,
              reboundToSkeleton: true,
            };
            setReboundNotice(`Rigged বাইন্ডিং সক্রিয় (${matchedBones} bones)`);
          } else {
            const anchor = ctx.avatarAnchors?.[cat] ?? ctx.loadedAvatarWrapper;
            wrapper.scale.setScalar(ctx.isSoftwareGl ? 1 : 0.88);
            anchor.add(wrapper);
            ctx.wearableEntries[cat] = {
              wrapper,
              key: desiredKey,
              targetScale: 1,
              currentScale: ctx.isSoftwareGl ? 1 : 0.88,
              reboundToSkeleton: false,
            };
          }
          ctx.requestRender();
        } catch {
          if (seq === wearableSeqRef.current[cat]) {
            setErrorMsg(`“${matchedAsset.name}” 3D মডেল লোড করা যায়নি।`);
          }
        } finally {
          setLoadingCount((c) => Math.max(0, c - 1));
        }
      })();
    }
  }, [selections, wearableAssets, avatarAsset?.id, avatarLoaded, gender, adminPreview]);

  // 6. Admin Live Preview Loading (shows real uploaded GLB/GLTF + live Skeleton Compatibility check)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !adminPreview) return;

    const seq = ++previewSeqRef.current;
    let cancelled = false;

    const clearPreview = () => {
      if (ctx.adminPreviewGroup) {
        ctx.adminPreviewGroup.parent?.remove(ctx.adminPreviewGroup);
        disposeObject3D(ctx.adminPreviewGroup);
        ctx.adminPreviewGroup = null;
      }
    };

    const hasSource = Boolean(
      adminPreview.fileBuffer || adminPreview.externalUrl?.trim() || adminPreview.asset
    );

    if (!hasSource) {
      clearPreview();
      if (adminPreview.category === 'avatar') {
        if (ctx.loadedAvatarWrapper) ctx.loadedAvatarWrapper.visible = false;
        if (ctx.adminGuideGroup) ctx.adminGuideGroup.visible = true;
      }
      ctx.requestRender();
      return;
    }

    setLoadingCount((c) => c + 1);
    setErrorMsg('');

    void (async () => {
      try {
        let loaded: THREE.Group | null = null;
        if (adminPreview.fileBuffer) {
          loaded = await parseGltfFromBuffer(ctx.loader, adminPreview.fileBuffer.slice(0));
        } else if (adminPreview.externalUrl?.trim()) {
          loaded = await loadGltfFromUrl(ctx.loader, adminPreview.externalUrl.trim());
        } else if (adminPreview.asset) {
          const src = await resolveTryOn3DAssetSource(adminPreview.asset);
          if (src) {
            loaded =
              src.type === 'buffer'
                ? await parseGltfFromBuffer(ctx.loader, src.buffer.slice(0))
                : await loadGltfFromUrl(ctx.loader, src.url);
          }
        }

        if (cancelled || seq !== previewSeqRef.current) {
          if (loaded) disposeObject3D(loaded);
          return;
        }
        if (!loaded) {
          setErrorMsg('3D ফাইলটি পাওয়া যায়নি। নতুন ফাইল আপলোড বা External URL দিন।');
          return;
        }

        loaded.traverse((child) => {
          if ((child as THREE.Mesh).isMesh) {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        });

        clearPreview();
        const wrap = new THREE.Group();
        wrap.name = 'admin_live_preview';

        if (adminPreview.category === 'avatar') {
          if (ctx.loadedAvatarWrapper) ctx.loadedAvatarWrapper.visible = false;
          if (ctx.adminGuideGroup) ctx.adminGuideGroup.visible = false;
          const targetHeight = adminPreview.gender === 'female' ? 1.66 : 1.78;
          wrap.add(normalizeLoadedAvatar(loaded, targetHeight));
          ctx.avatarRoot.add(wrap);
        } else {
          if (ctx.loadedAvatarWrapper) ctx.loadedAvatarWrapper.visible = true;
          const parentTarget =
            ctx.loadedAvatarWrapper && ctx.loadedAvatarScene
              ? (() => {
                  const matched = bindWearableToAvatarSkeleton(loaded, ctx.loadedAvatarScene);
                  return matched >= 3
                    ? ctx.loadedAvatarWrapper
                    : (ctx.avatarAnchors?.[adminPreview.category] ?? ctx.loadedAvatarWrapper);
                })()
              : ctx.avatarRoot;
          wrap.add(loaded);
          parentTarget.add(wrap);
        }

        applyTryOnTransform(wrap, adminPreviewRef.current?.transform ?? adminPreview.transform);
        ctx.adminPreviewGroup = wrap;

        const report = analyzeGltfCompatibility(
          loaded,
          adminPreview.category,
          adminPreview.referenceAvatarBones
        );
        adminPreviewRef.current?.onCompatibilityReport?.(report);
        ctx.requestRender();
      } catch {
        if (!cancelled && seq === previewSeqRef.current) {
          setErrorMsg(
            '3D মডেল প্রিভিউ লোড করা যায়নি। ফাইল ফরম্যাট (.glb/.gltf) অথবা URL-এর CORS পারমিশন যাচাই করুন।'
          );
        }
      } finally {
        if (!cancelled) setLoadingCount((c) => Math.max(0, c - 1));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    adminPreview?.gender,
    adminPreview?.category,
    adminPreview?.asset?.id,
    adminPreview?.asset?.updatedAt,
    adminPreview?.fileBuffer,
    adminPreview?.externalUrl,
    adminPreview?.referenceAvatarAsset?.id,
  ]);

  // 7. Instant Live Slider Updates for Admin Transform
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !adminPreview || !ctx.adminPreviewGroup) return;
    applyTryOnTransform(ctx.adminPreviewGroup, adminPreview.transform);
    ctx.requestRender();
  }, [
    adminPreview?.transform.position.x,
    adminPreview?.transform.position.y,
    adminPreview?.transform.position.z,
    adminPreview?.transform.rotation.x,
    adminPreview?.transform.rotation.y,
    adminPreview?.transform.rotation.z,
    adminPreview?.transform.scale.x,
    adminPreview?.transform.scale.y,
    adminPreview?.transform.scale.z,
    adminPreview?.transform.uniformScale,
    adminPreview?.transform.fitOffset,
  ]);

  const showCustomerMissingAvatarState = !adminPreview && !avatarAsset && loadingCount === 0;
  const showAdminEmptyGuideNote =
    Boolean(adminPreview) &&
    !adminPreview?.fileBuffer &&
    !adminPreview?.externalUrl?.trim() &&
    !adminPreview?.asset &&
    loadingCount === 0;

  return (
    <div
      className={`relative w-full bg-white rounded-3xl overflow-hidden border border-slate-200/80 shadow-[0_8px_30px_rgba(15,23,42,0.06)] ${className}`}
    >
      {/* True Three.js WebGL Canvas Mount Node */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {webglUnavailable && (
        <div className="absolute inset-0 bg-white flex flex-col items-center justify-center p-6 text-center gap-2 z-20">
          <AlertTriangle className="w-9 h-9 text-amber-600" />
          <p className="text-sm font-bold text-slate-900">আপনার ডিভাইসে 3D WebGL চালু নেই</p>
          <p className="text-xs text-slate-500 max-w-xs">
            অনুগ্রহ করে ব্রাউজারে Hardware Acceleration চালু করুন অথবা আপডেট করা Chrome/Safari ব্যবহার করুন।
          </p>
        </div>
      )}

      {/* Honest Empty State — NEVER fakes a cartoon/static image as a final Realistic 3D Avatar */}
      {showCustomerMissingAvatarState && !webglUnavailable && (
        <div className="absolute inset-0 bg-white flex flex-col items-center justify-center p-6 text-center gap-3 z-20">
          {emptyAvatarReferenceImage && (
            <div className="w-28 sm:w-32 aspect-[3/4] rounded-2xl overflow-hidden border border-slate-200 bg-white opacity-90 shadow-xs">
              <img
                src={emptyAvatarReferenceImage}
                alt={gender === 'female' ? 'Female Realistic Model Reference' : 'Male Realistic Model Reference'}
                className="w-full h-full object-contain object-bottom"
              />
            </div>
          )}
          <div className="max-w-sm space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
              <Box className="w-3.5 h-3.5 text-slate-900" />
              <span>
                {gender === 'female' ? 'মহিলা' : 'পুরুষ'} Realistic 3D Avatar এখনো আপলোড হয়নি
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              প্রকৃত Interactive 360° 3D Try-On চালু করতে অ্যাডমিন প্যানেলের{' '}
              <strong className="text-slate-800">Settings → 3D Asset Management</strong> থেকে{' '}
              {gender === 'female' ? 'Realistic Female' : 'Realistic Male'} Human Avatar (.GLB / .GLTF) আপলোড করুন।
            </p>
          </div>
        </div>
      )}

      {showAdminEmptyGuideNote && !webglUnavailable && (
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1.5 rounded-full bg-white border border-slate-200 shadow-xs text-[10.5px] font-semibold text-slate-600 whitespace-nowrap">
          অ্যালাইনমেন্ট গাইড ({adminPreview?.gender === 'female' ? 'মহিলা' : 'পুরুষ'}) • ফাইনাল অ্যাভাটার নয়
        </div>
      )}

      {loadingCount > 0 && !webglUnavailable && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-semibold text-slate-800">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--theme-btn-secondary)]" />
          <span>Realistic 3D মডেল লোড হচ্ছে...</span>
        </div>
      )}

      {reboundNotice && !adminPreview && avatarLoaded && (
        <div className="pointer-events-none absolute top-3 right-3 z-20 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-800">
          {reboundNotice}
        </div>
      )}

      {errorMsg && !webglUnavailable && (
        <div className="absolute bottom-14 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-xs z-30 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-medium text-amber-900 shadow-sm flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {children}
    </div>
  );
};
