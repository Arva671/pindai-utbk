'use client';
import { Canvas, useFrame } from '@react-three/fiber';
import { MeshDistortMaterial } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getCosmicTextures } from './cosmos';

const lerp = THREE.MathUtils.lerp;

function MiniCore({ status, mode }) {
  const tex = useMemo(() => getCosmicTextures(), []);
  const group = useRef(), planet = useRef(), ring = useRef(), sat = useRef();
  const speed = useRef(1);
  const busy = status === 'scanning' || status === 'streaming';
  const err = status === 'error';

  useFrame((s, dt) => {
    const t = s.clock.elapsedTime;
    speed.current = lerp(speed.current, busy ? 5.2 : 1, 0.07);
    const m = speed.current;
    planet.current.rotation.y += dt * 0.45 * m;
    if (ring.current) ring.current.rotation.z += dt * 0.35 * m;
    if (sat.current) sat.current.rotation.y += dt * 0.9 * m;

    const pulse = busy ? 1 + Math.sin(t * 7) * 0.05 : status === 'done' ? 1.08 : 1;
    group.current.scale.setScalar(lerp(group.current.scale.x, pulse, 0.1));
    group.current.position.x = err ? Math.sin(t * 36) * 0.07 : lerp(group.current.position.x, 0, 0.2);
  });

  if (mode === 'sun') {
    return (
      <group ref={group}>
        <mesh ref={planet}>
          <sphereGeometry args={[1.15, 36, 36]} />
          <MeshDistortMaterial
            map={tex?.sun}
            color={err ? '#e03e2d' : '#ff9824'}
            emissive={err ? '#b02010' : '#ff4d00'}
            emissiveIntensity={0.8}
            distort={busy ? 0.36 : 0.14}
            speed={busy ? 5 : 1.8}
          />
        </mesh>
        <mesh ref={ring} rotation={[Math.PI / 2.4, 0.3, 0]}>
          <torusGeometry args={[1.65, 0.025, 8, 96]} />
          <meshBasicMaterial color={err ? '#e03e2d' : '#d9480f'} transparent opacity={0.75} />
        </mesh>
      </group>
    );
  }

  if (mode === 'orbit') {
    return (
      <group ref={group} rotation={[0.45, 0, -0.15]}>
        <pointLight position={[0, 0, 0]} intensity={14} color="#ffe9b5" />
        <mesh ref={planet}>
          <sphereGeometry args={[0.72, 32, 32]} />
          <meshBasicMaterial map={tex?.sun} color={err ? '#e03e2d' : '#ffcb66'} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.3, 0.018, 8, 96]} />
          <meshBasicMaterial color="#f5d491" transparent opacity={0.5} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[1.85, 0.016, 8, 96]} />
          <meshBasicMaterial color="#f5d491" transparent opacity={0.32} />
        </mesh>
        <group ref={sat}>
          <mesh position={[1.3, 0, 0]}><sphereGeometry args={[0.17, 16, 16]} /><meshStandardMaterial map={tex?.earth} /></mesh>
          <mesh position={[-1.85, 0, 0]}><sphereGeometry args={[0.21, 16, 16]} /><meshStandardMaterial map={tex?.saturn} /></mesh>
        </group>
      </group>
    );
  }

  // default: saturn
  return (
    <group ref={group} rotation={[0.38, 0, -0.32]}>
      <mesh ref={planet}>
        <sphereGeometry args={[0.92, 36, 36]} />
        <meshStandardMaterial map={tex?.saturn} color={err ? '#ff7060' : '#ffffff'} roughness={0.6} />
      </mesh>
      <mesh ref={ring} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.18, 2.05, 80]} />
        <meshStandardMaterial map={tex?.saturnRing} transparent opacity={0.95} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.22, 0.018, 8, 96]} />
        <meshBasicMaterial color={err ? '#e0513c' : '#e8c574'} transparent opacity={0.65} />
      </mesh>
    </group>
  );
}

export default function MiniOrb({ status, mode }) {
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0.1, 5.4], fov: 42 }} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={mode === 'sun' ? 1 : 0.55} />
      <directionalLight position={[3, 4, 4]} intensity={2.4} color="#fff5e0" />
      <MiniCore status={status} mode={mode} />
    </Canvas>
  );
}
