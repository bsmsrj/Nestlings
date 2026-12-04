import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SpeciesId, EyeColourId, PetVariant } from '../core/rules';
import { createPetModel, createToonMaterial, createOutlineMesh, AnimatedPetRig } from '../game/petModels';

interface Pet3DPreviewProps {
  species: SpeciesId;
  eyeColour: EyeColourId;
  eyeColour2?: EyeColourId;
  variant: PetVariant;
  isSilhouette?: boolean;
  animationMode?: 'idle' | 'run';
  className?: string;
}

let _cachedBokehBgTex: THREE.CanvasTexture | null = null;

/**
 * Generates the exact soft dusk twilight-to-warm-peach bokeh backdrop from the Flicker concept art
 */
function getConceptBokehBackdropTexture(): THREE.CanvasTexture {
  if (_cachedBokehBgTex) return _cachedBokehBgTex;
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Diagonal twilight slate-blue (top-left) to warm sunset peach-amber (bottom-right)
    const bgGrad = ctx.createLinearGradient(0, 0, 512, 384);
    bgGrad.addColorStop(0.0, '#6F7B88');
    bgGrad.addColorStop(0.38, '#8E9196');
    bgGrad.addColorStop(0.72, '#BA9F8B');
    bgGrad.addColorStop(1.0, '#DFBE9B');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 512, 384);

    // Soft out-of-focus golden bokeh circles matching the left/lower background of flicker.jpg
    const bokehs = [
      { x: 46, y: 155, r: 34, alpha: 0.28 },
      { x: 92, y: 205, r: 28, alpha: 0.22 },
      { x: 145, y: 225, r: 24, alpha: 0.18 },
      { x: 64, y: 268, r: 38, alpha: 0.25 },
      { x: 122, y: 295, r: 30, alpha: 0.22 },
      { x: 390, y: 245, r: 44, alpha: 0.20 },
      { x: 445, y: 190, r: 32, alpha: 0.16 },
    ];
    for (const b of bokehs) {
      const g = ctx.createRadialGradient(b.x, b.y, b.r * 0.1, b.x, b.y, b.r);
      g.addColorStop(0.0, `rgba(255, 224, 165, ${b.alpha})`);
      g.addColorStop(0.65, `rgba(255, 210, 140, ${b.alpha * 0.65})`);
      g.addColorStop(1.0, 'rgba(255, 195, 120, 0.0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  _cachedBokehBgTex = tex;
  return tex;
}

export const Pet3DPreview: React.FC<Pet3DPreviewProps> = ({
  species,
  eyeColour,
  eyeColour2,
  variant,
  isSilhouette = false,
  animationMode = 'idle',
  className = 'w-full h-56',
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const rigRef = useRef<AnimatedPetRig | null>(null);
  const animModeRef = useRef<'idle' | 'run'>(animationMode);
  animModeRef.current = animationMode;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const width = container.clientWidth || 280;
    const height = container.clientHeight || 224;

    const scene = new THREE.Scene();
    if (!isSilhouette) {
      scene.background = getConceptBokehBackdropTexture();
    }

    const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 50);
    // Front three-quarter camera angle matching the Flicker reference sheet
    camera.position.set(0.18, 1.02, 3.15);
    camera.lookAt(0, 0.64, 0);

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: isSilhouette,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    } catch (e) {
      console.warn('Pet3DPreview WebGL context could not be created:', e);
      return;
    }

    container.innerHTML = '';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Studio Environment Map for glossy cornea & clearcoat reflections
    try {
      const pmremGenerator = new THREE.PMREMGenerator(renderer);
      scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
      pmremGenerator.dispose();
    } catch {
      // Fallback if PMREM unavailable
    }

    // 3-Point Warm Sunset Rim & Soft Twilight Fill Lighting matching the concept art
    const hemiLight = new THREE.HemisphereLight(0xffe6c2, 0x5c6878, 0.95);
    scene.add(hemiLight);

    // Warm sunset key/rim light from upper-right-back (highlights crest & golden wing tips)
    const keyLight = new THREE.DirectionalLight(0xffcf8c, 2.25);
    keyLight.position.set(2.8, 4.2, 2.6);
    keyLight.castShadow = !isSoftwareGl;
    scene.add(keyLight);

    // Soft cool twilight fill from the left
    const fillLight = new THREE.DirectionalLight(0x9cb4d8, 0.95);
    fillLight.position.set(-3.2, 2.2, 2.0);
    scene.add(fillLight);

    // Warm sunset backlight for golden feather edges
    const backRimLight = new THREE.DirectionalLight(0xffb85c, 1.45);
    backRimLight.position.set(1.2, 3.0, -3.2);
    scene.add(backRimLight);

    // Concept-Art Ground Perch: Weathered Sandstone Rooftop Ledge for Flicker (Anime Toon Shaded)
    const perchGroup = new THREE.Group();
    if (species === 'flicker') {
      const ledgeMat = createToonMaterial(variant === 'Royal' ? 0xd8b478 : 0xd6ba9c);
      const ledgeUnderMat = createToonMaterial(0x786050);

      // Sloped rooftop stone parapet slab matching the diagonal ledge in flicker.jpg
      const topSlab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.18, 1.65), ledgeMat);
      topSlab.position.set(0, -0.09, 0.05);
      topSlab.rotation.z = 0.025;
      topSlab.receiveShadow = true;
      perchGroup.add(topSlab);

      const underCornice = new THREE.Mesh(new THREE.BoxGeometry(3.35, 0.32, 1.48), ledgeUnderMat);
      underCornice.position.set(0, -0.32, -0.02);
      underCornice.rotation.z = 0.025;
      perchGroup.add(underCornice);
    } else {
      const pedGeo = new THREE.CylinderGeometry(1.1, 1.2, 0.14, 36);
      const pedMat = createToonMaterial(species === 'mossle' ? 0x998764 : 0x857870);
      const pedestal = new THREE.Mesh(pedGeo, pedMat);
      pedestal.position.y = -0.07;
      pedestal.receiveShadow = true;
      createOutlineMesh(pedestal, 0.015);
      perchGroup.add(pedestal);
    }
    scene.add(perchGroup);

    const petRig = createPetModel(species, eyeColour, variant, eyeColour2);
    petRig.group.userData.isSilhouette = isSilhouette;
    petRig.setMoodState('caught');

    if (isSilhouette) {
      const silMat = new THREE.MeshBasicMaterial({ color: 0x13111c });
      petRig.group.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          (child as THREE.Mesh).material = silMat;
        }
      });
      petRig.sparkleGroup.visible = false;
      petRig.royalAuraGroup.visible = false;
    }

    scene.add(petRig.group);
    rigRef.current = petRig;

    let isDragging = false;
    let hasUserPanned = false;
    let prevX = 0;
    let prevY = 0;
    let hasLastMouse = false;
    let lastMouseX = 0;
    let lastMouseY = 0;
    // Start at the exact 3/4 front-left angle from the Flicker concept sheet
    let camYaw = 0.06;
    let camPitch = 0.12;
    let camDist = 3.18;
    let userYaw = -0.38;

    const onPointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || e.pointerType === 'pen') {
        isDragging = true;
        hasUserPanned = true;
        prevX = e.clientX;
        prevY = e.clientY;
      } else {
        hasLastMouse = true;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
      }
    };
    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - prevX;
        const dy = e.clientY - prevY;
        prevX = e.clientX;
        prevY = e.clientY;
        camYaw -= dx * 0.012;
        camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.009, -0.35, 0.95);
        return;
      }
      if ((e.pointerType === 'mouse' || !e.pointerType) && e.target === renderer.domElement) {
        if (!hasLastMouse) {
          hasLastMouse = true;
          lastMouseX = e.clientX;
          lastMouseY = e.clientY;
          return;
        }
        const dx = e.clientX - lastMouseX;
        const dy = e.clientY - lastMouseY;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        hasUserPanned = true;
        camYaw -= dx * 0.01;
        camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.008, -0.35, 0.95);
      } else {
        hasLastMouse = false;
      }
    };
    const onPointerUp = () => {
      isDragging = false;
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      hasUserPanned = true;
      camDist = THREE.MathUtils.clamp(camDist + e.deltaY * 0.003, 1.8, 5.5);
    };

    const domEl = renderer.domElement;
    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const clock = new THREE.Clock();
    let frameId = 0;

    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      if (!isDragging && !hasUserPanned) {
        // Gentle pendulum sway around the canonical 3/4 concept art pose until user pans camera
        userYaw = -0.38 + Math.sin(elapsed * 0.65) * 0.35;
      }
      petRig.group.rotation.y = userYaw;

      const horiz = camDist * Math.cos(camPitch);
      camera.position.set(
        Math.sin(camYaw) * horiz,
        0.64 + Math.sin(camPitch) * camDist,
        Math.cos(camYaw) * horiz
      );
      camera.lookAt(0, 0.64, 0);

      petRig.updateAnimation(elapsed, animModeRef.current === 'run' ? 4.5 : 0, false);
      try {
        renderer.render(scene, camera);
      } catch {
        // Ignored
      }
    };
    animate();

    return () => {
      cancelAnimationFrame(frameId);
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      try {
        renderer.forceContextLoss();
        renderer.dispose();
      } catch {
        // Ignored if context already lost
      }
      if (container && container.contains(domEl)) {
        container.removeChild(domEl);
      }
    };
  }, [species, eyeColour, eyeColour2, variant, isSilhouette]);

  return (
    <div
      ref={mountRef}
      className={`relative cursor-grab active:cursor-grabbing select-none overflow-hidden rounded-xl ${className}`}
      title="Drag to rotate 3D model"
    />
  );
};
