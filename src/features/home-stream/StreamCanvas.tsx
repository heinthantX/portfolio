"use client";

import { Canvas, useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  CAMERA,
  setBlending,
  usePointer,
  useSceneColors,
  viewAt,
} from "@/features/signal-scene/scene";
import { lowPower } from "@/features/signal-scene/useSignalGate";
import { measureLayout } from "./measure";
import { createPackets } from "./packets";
import { createStreamPoints, type StreamFrame } from "./points";
import type { HeroLink } from "./store";
import { createWave, stepWave, type WaveLayout } from "./waveDriver";

/** The share of a screen past the hero over which the stream appears. */
const RAMP = 0.35;

interface Props {
  link: HeroLink;
  frameloop: "always" | "never";
}

/** The stream's canvas (three + shaders): loaded with next/dynamic, client only. */
export default function StreamCanvas({ link, frameloop }: Props) {
  const low = useMemo(lowPower, []);
  return (
    <Canvas
      dpr={low ? [1, 1.25] : [1, 1.75]}
      camera={CAMERA}
      frameloop={frameloop}
      gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
      style={{ background: "transparent" }}
    >
      <Stream link={link} count={low ? 6000 : 16000} />
    </Canvas>
  );
}

function Stream({ link, count }: { link: HeroLink; count: number }) {
  const { dark, ease } = useSceneColors();
  const pointer = usePointer(!window.matchMedia("(pointer: coarse)").matches);
  const scene = useMemo(() => {
    const wave = createWave();
    return { wave, points: createStreamPoints(count, wave), packets: createPackets(wave) };
  }, [count]);
  useEffect(
    () => () => {
      scene.points.dispose();
      scene.packets.dispose();
    },
    [scene],
  );
  useEffect(() => {
    setBlending(scene.points.material, dark);
    setBlending(scene.packets.material, dark);
  }, [scene, dark]);

  // layout: measured again after a resize, content and font changes; never on a normal frame
  const layout = useRef<WaveLayout | null>(null);
  const stale = useRef(true);
  useEffect(() => {
    const again = () => {
      stale.current = true;
    };
    const watch = new ResizeObserver(again);
    watch.observe(document.body);
    document.fonts?.ready.then(again);
    return () => watch.disconnect();
  }, []);

  // Scene time. Not R3F's clock: that resets to 0 whenever the frameloop changes.
  const time = useRef(0);
  const ink = useRef(new THREE.Color());
  const tint = useRef(new THREE.Color());
  useFrame(({ gl, size, viewport }, gap) => {
    const dt = Math.min(0.1, Math.max(0, gap));
    time.current += dt;
    const last = layout.current;
    if (stale.current || last?.vw !== size.width || last.vh !== size.height) {
      stale.current = false;
      layout.current = measureLayout(size.width, size.height) ?? last;
    }
    const L = layout.current;
    if (!L) return;
    L.startX = link.centre * size.width;
    stepWave(scene.wave, L, window.scrollY, dt, { packets: true });
    const t = Math.min(1, link.passed / RAMP);
    gl.domElement.style.opacity = `${t * t * (3 - 2 * t)}`;
    const colors = ease(dt);
    // light dots on dark, soft grey ink on light
    ink.current.copy(colors.muted).lerp(colors.text, colors.dark);
    const frame: StreamFrame = {
      time: time.current,
      dpr: viewport.dpr,
      size,
      view: viewAt(size.width, size.height),
      pointer: pointer(dt),
      colors: { ink: ink.current, signal: colors.signal, dark: colors.dark },
      tint: tint.current.setRGB(...link.tint),
    };
    scene.points.update(frame);
    scene.packets.update(frame);
  });

  return (
    <>
      <points
        geometry={scene.points.geometry}
        material={scene.points.material}
        frustumCulled={false}
      />
      <points
        geometry={scene.packets.geometry}
        material={scene.packets.material}
        frustumCulled={false}
      />
    </>
  );
}
