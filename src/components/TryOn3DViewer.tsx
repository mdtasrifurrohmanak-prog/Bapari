import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { AlertTriangle, Loader2 } from 'lucide-react';
import type {
  TryOn3DAsset,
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
  buildProceduralMaleAvatar,
  buildProceduralWearable,
  createSoftContactShadowTexture,
  disposeObject3D,
  type ProceduralAvatarRig,
} from '../utils/tryon3dProcedural';

export interface TryOn3DViewerProps {
  /** Active avatar asset (custom GLB/GLTF); if null/undefined uses built-in stylized male avatar */
  avatarAsset?: TryOn3DAsset | null;
  /** All active uploaded 3D wearable assets */
  wearableAssets?: TryOn3DAsset[];
  /** Customer selected items per wearable category */
  selections?: TryOn3DSelections;
  /** Camera preset trigger */
  cameraPreset?: { preset: TryOn3DCameraPreset; nonce: number } | null;
  /** External zoom trigger (+1 zoom in, -1 zoom out) */
  zoomCommand?: { dir: 1 | -1; nonce: number } | null;
  /** Optional height class */
  className?: string;
  /** Admin live preview mode */
  adminPreview?: {
    category: TryOn3DCategory;
    asset?: TryOn3DAsset | null;
    fileBuffer?: ArrayBuffer | null;
    externalUrl?: string;
    colorTint?: string;
    transform: TryOn3DTransform;
    onCompatibilityReport?: (report: TryOn3DCompatibilityReport) => void;
  };
  /** Optional overlay children (e.g. camera preset pills with solid backgrounds, no backdrop-blur) */
  children?: React.ReactNode;
}

const WEARABLE_KEYS: TryOn3DWearableCategory[] = ['panjabi', 'pajama', 'shoes', 'watch', 'glasses'];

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
      return { pos: new THREE.Vector3(0, 1.08, -3.15), target: new THREE.Vector3(0, 0.92, 0) };
    case 'left':
      return { pos: new THREE.Vector3(-3.05, 1.08, 0.01), target: new THREE.Vector3(0, 0.92, 0) };
    case 'right':
      return { pos: new THREE.Vector3(3.05, 1.08, 0.01), target: new THREE.Vector3(0, 0.92, 0) };
    case 'front':
    case 'reset':
    default:
      return { pos: new THREE.Vector3(0, 1.08, 3.15), target: new THREE.Vector3(0, 0.92, 0) };
  }
}

function normalizeLoadedAvatar(scene: THREE.Object3D): THREE.Group {
  const wrapper = new THREE.Group();
  const box = new THREE.Box3().setFromObject(scene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  // Auto-scale unusual units (e.g. cm-exported Mixamo models) gently toward ~1.78m height
  let factor = 1;
  if (size.y > 0.001 && (size.y < 0.8 || size.y > 3.2)) {
    factor = 1.78 / size.y;
  }
  scene.scale.multiplyScalar(factor);
  scene.updateMatrixWorld(true);

  const normBox = new THREE.Box3().setFromObject(scene);
  const normCenter = new THREE.Vector3();
  normBox.getCenter(normCenter);
  scene.position.x -= normCenter.x;
  scene.position.z -= normCenter.z;
  scene.position.y -= normBox.min.y; // Stand flush on y = 0

  scene.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  wrapper.add(scene);
  return wrapper;
}

function createAnchorsForCustomAvatar(root: THREE.Group): Record<TryOn3DWearableCategory, THREE.Object3D> {
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);
  const h = size.y > 0.3 ? size.y : 1.78;

  const make = (name: string, x: number, y: number, z: number) => {
    const a = new THREE.Object3D();
    a.name = name;
    a.position.set(x, y, z);
    root.add(a);
    return a;
  };

  return {
    panjabi: make('anchor_panjabi', 0, h * 0.56, 0),
    pajama: make('anchor_pajama', 0, h * 0.25, 0),
    shoes: make('anchor_shoes', 0, 0, 0),
    watch: make('anchor_watch', h * 0.165, h * 0.46, h * 0.02),
    glasses: make('anchor_glasses', 0, h * 0.88, h * 0.055),
  };
}

function parseGltfFromBuffer(
  loader: GLTFLoader,
  buffer: ArrayBuffer
): Promise<THREE.Group> {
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
  inner: THREE.Group;
  key: string;
  targetScale: number;
  currentScale: number;
}

export const TryOn3DViewer: React.FC<TryOn3DViewerProps> = ({
  avatarAsset,
  wearableAssets = [],
  selections = {},
  cameraPreset,
  zoomCommand,
  className = 'h-[430px] sm:h-[520px]',
  adminPreview,
  children,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [loadingCount, setLoadingCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  // Refs to share live Three.js handles between mount effect and sync effects
  const sceneCtxRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    controls: OrbitControls;
    loader: GLTFLoader;
    isSoftwareGl: boolean;
    avatarRoot: THREE.Group;
    currentAvatarRig: ProceduralAvatarRig | null;
    customAvatarWrapper: THREE.Group | null;
    customAnchors: Record<TryOn3DWearableCategory, THREE.Object3D> | null;
    wearableEntries: Partial<Record<TryOn3DWearableCategory, WearableEntry>>;
    adminPreviewGroup: THREE.Group | null;
    requestRender: () => void;
    cameraGoal: { pos: THREE.Vector3; target: THREE.Vector3 } | null;
  } | null>(null);

  const activeAvatarSeqRef = useRef(0);
  const wearableSeqRef = useRef<Record<TryOn3DWearableCategory, number>>({
    panjabi: 0,
    pajama: 0,
    shoes: 0,
    watch: 0,
    glasses: 0,
  });
  const previewSeqRef = useRef(0);

  // Keep latest props available for async checks
  const adminPreviewRef = useRef(adminPreview);
  adminPreviewRef.current = adminPreview;

  // 1. Initialize Three.js Studio Scene ONCE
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
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const rect = container.getBoundingClientRect();
    const width = Math.max(240, rect.width || 400);
    const height = Math.max(240, rect.height || 460);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    // Pure White Studio Background
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);

    // IBL Studio Reflections via RoomEnvironment
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.PerspectiveCamera(36, width / height, 0.1, 40);
    camera.position.set(0, 1.08, 3.15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.92, 0);
    controls.enablePan = false;
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.075;
    controls.minDistance = 1.15;
    controls.maxDistance = 5.5;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.update();

    // Clean 3-point luxury studio lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xe2e8f0, 0.9);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfffaf0, 1.55);
    keyLight.position.set(2.8, 4.4, 3.6);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 14;
      keyLight.shadow.camera.left = -2;
      keyLight.shadow.camera.right = 2;
      keyLight.shadow.camera.top = 2.6;
      keyLight.shadow.camera.bottom = -0.6;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.55);
    fillLight.position.set(-3.0, 2.2, 2.0);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xffffff, 0.72);
    rimLight.position.set(-0.5, 3.0, -3.5);
    scene.add(rimLight);

    // Subtle radial contact shadow under feet on pure white studio floor
    const shadowTex = createSoftContactShadowTexture();
    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 1.5),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
      })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = 0.002;
    scene.add(shadowPlane);

    // Minimal crisp floor ring for depth perception (ultra-subtle on white)
    const floorRing = new THREE.Mesh(
      new THREE.RingGeometry(0.46, 0.472, 64),
      new THREE.MeshBasicMaterial({
        color: 0xe2e8f0,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
      })
    );
    floorRing.rotation.x = -Math.PI / 2;
    floorRing.position.y = 0.003;
    scene.add(floorRing);

    const avatarRoot = new THREE.Group();
    avatarRoot.name = 'avatar_root';
    scene.add(avatarRoot);

    const loader = new GLTFLoader();
    loader.setCrossOrigin('anonymous');

    // On-demand render loop (obeys strict software WebGL pacing rules)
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

      // Smooth camera preset damping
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

      // Smooth wearable pop-in scale animation
      if (ctx) {
        for (const cat of WEARABLE_KEYS) {
          const entry = ctx.wearableEntries[cat];
          if (!entry) continue;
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

      const moved = controls.update();
      if (moved) needsMore = true;

      renderer.render(scene, camera);

      if (needsMore && !disposed) {
        requestRender();
      }
    };

    const requestRender = () => {
      if (disposed || renderScheduled) return;
      renderScheduled = true;
      if (isSoftwareGl) {
        window.setTimeout(() => {
          if (!disposed) {
            rafId = window.requestAnimationFrame(stepFrame);
          }
        }, 16);
      } else {
        rafId = window.requestAnimationFrame(stepFrame);
      }
    };

    const handleControlStart = () => {
      if (sceneCtxRef.current) {
        sceneCtxRef.current.cameraGoal = null;
      }
    };
    const handleControlChange = () => {
      requestRender();
    };
    controls.addEventListener('start', handleControlStart);
    controls.addEventListener('change', handleControlChange);

    // Mount default built-in stylized male avatar immediately so stage is never blank
    const defaultRig = buildProceduralMaleAvatar();
    avatarRoot.add(defaultRig.group);

    sceneCtxRef.current = {
      renderer,
      scene,
      camera,
      controls,
      loader,
      isSoftwareGl,
      avatarRoot,
      currentAvatarRig: defaultRig,
      customAvatarWrapper: null,
      customAnchors: null,
      wearableEntries: {},
      adminPreviewGroup: null,
      requestRender,
      cameraGoal: null,
    };

    requestRender();

    // Responsive ResizeObserver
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

  // 2. Camera Preset Transitions
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || !cameraPreset) return;
    ctx.cameraGoal = getCameraGoalForPreset(cameraPreset.preset);
    ctx.requestRender();
  }, [cameraPreset]);

  // 3. External Zoom Buttons (+ / -)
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

  // 4. Sync Avatar (Built-in Procedural OR Admin-uploaded Custom GLB/GLTF)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    // If Admin is previewing an Avatar asset, that's handled by effect #6
    if (adminPreview?.category === 'avatar') return;

    const seq = ++activeAvatarSeqRef.current;
    const swapToProcedural = () => {
      if (ctx.customAvatarWrapper) {
        ctx.avatarRoot.remove(ctx.customAvatarWrapper);
        disposeObject3D(ctx.customAvatarWrapper);
        ctx.customAvatarWrapper = null;
        ctx.customAnchors = null;
      }
      if (!ctx.currentAvatarRig) {
        const rig = buildProceduralMaleAvatar();
        ctx.avatarRoot.add(rig.group);
        ctx.currentAvatarRig = rig;
      }
      reparentWearables(ctx);
      ctx.requestRender();
    };

    if (!avatarAsset) {
      swapToProcedural();
      return;
    }

    let cancelled = false;
    setLoadingCount((c) => c + 1);
    setErrorMsg('');

    void (async () => {
      try {
        const src = await resolveTryOn3DAssetSource(avatarAsset);
        if (!src || cancelled || seq !== activeAvatarSeqRef.current) {
          if (!src && !cancelled) {
            setErrorMsg('কাস্টম অ্যাভাটার ফাইলটি পাওয়া যায়নি; ডিফল্ট অ্যাভাটার দেখানো হচ্ছে।');
            swapToProcedural();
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

        const normalized = normalizeLoadedAvatar(raw);
        const wrapper = new THREE.Group();
        wrapper.add(normalized);
        applyTryOnTransform(wrapper, avatarAsset.transform);

        if (ctx.currentAvatarRig) {
          ctx.avatarRoot.remove(ctx.currentAvatarRig.group);
          ctx.currentAvatarRig.dispose();
          ctx.currentAvatarRig = null;
        }
        if (ctx.customAvatarWrapper) {
          ctx.avatarRoot.remove(ctx.customAvatarWrapper);
          disposeObject3D(ctx.customAvatarWrapper);
        }

        ctx.customAvatarWrapper = wrapper;
        ctx.customAnchors = createAnchorsForCustomAvatar(wrapper);
        ctx.avatarRoot.add(wrapper);
        reparentWearables(ctx);
        ctx.requestRender();
      } catch {
        if (!cancelled && seq === activeAvatarSeqRef.current) {
          setErrorMsg('অ্যাভাটার মডেল লোড করতে সমস্যা হয়েছে; ডিফল্ট অ্যাভাটার চালু রয়েছে।');
          swapToProcedural();
        }
      } finally {
        if (!cancelled) setLoadingCount((c) => Math.max(0, c - 1));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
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
  ]);

  // Helper to ensure worn garments sit on the current avatar's anchors
  function reparentWearables(ctx: NonNullable<typeof sceneCtxRef.current>) {
    const anchors = ctx.currentAvatarRig?.anchors ?? ctx.customAnchors;
    if (!anchors) return;
    for (const cat of WEARABLE_KEYS) {
      const entry = ctx.wearableEntries[cat];
      if (!entry) continue;
      if (entry.wrapper.parent !== anchors[cat]) {
        anchors[cat].add(entry.wrapper);
      }
    }
  }

  // 5. Sync Customer Wearables (Panjabi, Pajama, Shoes, Watch, Glasses)
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || adminPreview) return;

    const getAnchor = (cat: TryOn3DWearableCategory) =>
      ctx.currentAvatarRig?.anchors[cat] ?? ctx.customAnchors?.[cat] ?? ctx.avatarRoot;

    for (const cat of WEARABLE_KEYS) {
      const sel = selections[cat];
      const existing = ctx.wearableEntries[cat];

      // Remove deselected item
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
            (a) => a.active && a.category === cat && sel.productId && a.linkedProductId === sel.productId
          );

      const desiredKey = matchedAsset
        ? `asset:${matchedAsset.id}:${matchedAsset.updatedAt}:${sel.colorHex}`
        : `proc:${cat}:${sel.colorHex}`;

      if (existing && existing.key === desiredKey) {
        // Still make sure parent anchor matches current avatar
        const anchor = getAnchor(cat);
        if (existing.wrapper.parent !== anchor) {
          anchor.add(existing.wrapper);
          ctx.requestRender();
        }
        continue;
      }

      const seq = ++wearableSeqRef.current[cat];

      const mountWearable = (inner: THREE.Group) => {
        const prev = ctx.wearableEntries[cat];
        if (prev) {
          prev.wrapper.parent?.remove(prev.wrapper);
          disposeObject3D(prev.wrapper);
        }
        const wrapper = new THREE.Group();
        wrapper.name = `wearable_wrapper_${cat}`;
        wrapper.add(inner);
        wrapper.scale.setScalar(ctx.isSoftwareGl ? 1 : 0.86);
        getAnchor(cat).add(wrapper);
        ctx.wearableEntries[cat] = {
          wrapper,
          inner,
          key: desiredKey,
          targetScale: 1,
          currentScale: ctx.isSoftwareGl ? 1 : 0.86,
        };
        ctx.requestRender();
      };

      if (!matchedAsset) {
        const proc = buildProceduralWearable(cat, sel.colorHex, ctx.isSoftwareGl);
        mountWearable(proc);
      } else {
        setLoadingCount((c) => c + 1);
        void (async () => {
          try {
            const src = await resolveTryOn3DAssetSource(matchedAsset);
            if (!src || seq !== wearableSeqRef.current[cat]) {
              if (!src && seq === wearableSeqRef.current[cat]) {
                mountWearable(buildProceduralWearable(cat, sel.colorHex, ctx.isSoftwareGl));
              }
              return;
            }
            const loaded =
              src.type === 'buffer'
                ? await parseGltfFromBuffer(ctx.loader, src.buffer.slice(0))
                : await loadGltfFromUrl(ctx.loader, src.url);
            if (seq !== wearableSeqRef.current[cat]) {
              disposeObject3D(loaded);
              return;
            }
            loaded.traverse((child) => {
              if ((child as THREE.Mesh).isMesh) {
                child.castShadow = true;
                child.receiveShadow = true;
              }
            });
            applyTryOnTransform(loaded, matchedAsset.transform);
            mountWearable(loaded);
          } catch {
            if (seq === wearableSeqRef.current[cat]) {
              setErrorMsg(`“${matchedAsset.name}” 3D মডেল লোড করা যায়নি; ডিফল্ট স্টাইল দেখানো হচ্ছে।`);
              mountWearable(buildProceduralWearable(cat, sel.colorHex, ctx.isSoftwareGl));
            }
          } finally {
            setLoadingCount((c) => Math.max(0, c - 1));
          }
        })();
      }
    }
  }, [selections, wearableAssets, avatarAsset?.id, adminPreview]);

  // 6. Admin Live Preview Loading (new file buffer / external URL / existing asset / procedural)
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

    // Ensure reference avatar is visible when previewing wearables
    if (adminPreview.category !== 'avatar') {
      if (!ctx.currentAvatarRig && !ctx.customAvatarWrapper) {
        const rig = buildProceduralMaleAvatar();
        ctx.avatarRoot.add(rig.group);
        ctx.currentAvatarRig = rig;
      }
      if (ctx.currentAvatarRig) ctx.currentAvatarRig.group.visible = true;
      if (ctx.customAvatarWrapper) ctx.customAvatarWrapper.visible = true;
    }

    const mountPreviewObj = (obj: THREE.Group, isUploaded: boolean) => {
      clearPreview();
      const wrap = new THREE.Group();
      wrap.name = 'admin_live_preview';
      wrap.add(obj);

      if (adminPreview.category === 'avatar') {
        if (ctx.currentAvatarRig) ctx.currentAvatarRig.group.visible = false;
        if (ctx.customAvatarWrapper) ctx.customAvatarWrapper.visible = false;
        ctx.avatarRoot.add(wrap);
      } else {
        const anchor =
          ctx.currentAvatarRig?.anchors[adminPreview.category] ??
          ctx.customAnchors?.[adminPreview.category] ??
          ctx.avatarRoot;
        anchor.add(wrap);
      }

      applyTryOnTransform(wrap, adminPreviewRef.current?.transform ?? adminPreview.transform);
      ctx.adminPreviewGroup = wrap;

      if (isUploaded) {
        const report = analyzeGltfCompatibility(obj, adminPreview.category);
        adminPreviewRef.current?.onCompatibilityReport?.(report);
      }
      ctx.requestRender();
    };

    const hasSource = Boolean(
      adminPreview.fileBuffer || adminPreview.externalUrl?.trim() || adminPreview.asset
    );

    if (!hasSource) {
      if (adminPreview.category === 'avatar') {
        clearPreview();
        if (ctx.currentAvatarRig) ctx.currentAvatarRig.group.visible = true;
        ctx.requestRender();
      } else {
        mountPreviewObj(
          buildProceduralWearable(
            adminPreview.category,
            adminPreview.colorTint || '#1e3a8a',
            ctx.isSoftwareGl
          ),
          false
        );
      }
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

        const finalObj =
          adminPreview.category === 'avatar' ? normalizeLoadedAvatar(loaded) : loaded;
        mountPreviewObj(finalObj, true);
      } catch {
        if (!cancelled && seq === previewSeqRef.current) {
          setErrorMsg(
            '3D মডেল প্রিভিউ লোড করা যায়নি। ফাইল ফরম্যাট (.glb/.gltf) অথবা URL-এর CORS পারমিশন চেক করুন।'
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
    adminPreview?.category,
    adminPreview?.asset?.id,
    adminPreview?.asset?.updatedAt,
    adminPreview?.fileBuffer,
    adminPreview?.externalUrl,
    adminPreview?.colorTint,
  ]);

  // 7. Instant Live Slider Updates for Admin Transform (Zero Reload!)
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

  return (
    <div
      className={`relative w-full bg-white rounded-3xl overflow-hidden border border-slate-200/80 shadow-[0_8px_30px_rgba(15,23,42,0.06)] ${className}`}
    >
      {/* Empty React mount node for Three.js WebGL Canvas */}
      <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {webglUnavailable && (
        <div className="absolute inset-0 bg-white flex flex-col items-center justify-center p-6 text-center gap-2">
          <AlertTriangle className="w-9 h-9 text-amber-600" />
          <p className="text-sm font-bold text-slate-900">আপনার ডিভাইসে 3D WebGL চালু নেই</p>
          <p className="text-xs text-slate-500 max-w-xs">
            অনুগ্রহ করে ব্রাউজারে Hardware Acceleration চালু করুন অথবা আপডেট করা Chrome/Safari ব্যবহার করুন।
          </p>
        </div>
      )}

      {/* Subtle Loading Indicator */}
      {loadingCount > 0 && !webglUnavailable && (
        <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-20 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white border border-slate-200 shadow-sm text-xs font-semibold text-slate-800">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--theme-btn-secondary)]" />
          <span>3D মডেল লোড হচ্ছে...</span>
        </div>
      )}

      {/* Subtle Error Toast (Non-blocking) */}
      {errorMsg && !webglUnavailable && (
        <div className="absolute bottom-14 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-xs z-20 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-medium text-amber-900 shadow-sm flex items-start gap-2">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {children}
    </div>
  );
};
