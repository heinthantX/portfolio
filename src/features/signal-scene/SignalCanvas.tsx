"use client";

import { Canvas } from "@react-three/fiber";
import { useEffect, useState } from "react";
import { sampleText } from "./glyph";
import { SignalPoints } from "./SignalPoints";
import { CAMERA } from "./scene";
import { glyph } from "./shapes";

interface Props {
  count: number;
  frameloop: "always" | "never";
}

/** The 404 scene: points form "404", scatter and reform; the cursor repels. Client only. */
export default function SignalCanvas({ count, frameloop }: Props) {
  const [shape, setShape] = useState<Float32Array | null>(null);

  useEffect(() => {
    let live = true;
    sampleText("404").then((s) => live && setShape(glyph(s, count, 7, 4)));
    return () => {
      live = false;
    };
  }, [count]);

  if (!shape) return null;
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={CAMERA}
      frameloop={frameloop}
      gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
      style={{ background: "transparent" }}
    >
      <SignalPoints shape={shape} interactive={!window.matchMedia("(pointer: coarse)").matches} />
    </Canvas>
  );
}
