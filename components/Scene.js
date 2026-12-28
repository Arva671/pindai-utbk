'use client';
import { Canvas, useFrame } from '@react-three/fiber';
import { MeshDistortMaterial, Sparkles } from '@react-three/drei';
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getCosmicTextures } from './cosmos';

const lerp = THREE.MathUtils.lerp;

/* ---------- MODE 1: SATURNUS 3D (MALAM) ---------- */
function SaturnScene({ busy }) {
  const tex = useMemo(() => getCosmicTextures(), []);
  const root = useRef(), planet = useRef(), ring = useRef(), orbit1 = useRef(), orbit2 = useRef();
  const speed = useRef(1);

  useFrame((s, dt) => {
    speed.current = lerp(speed.current, busy ? 4.8 : 1, 0.05);
    const m = speed.current;
    root.current.rotation.y = lerp(root.current.rotation.y, s.pointer.x * 0.45, 0.04);
    root.current.rotation.x = lerp(root.current.rotation.x, -s.pointer.y * 0.25 + 0.12, 0.04);
    planet.current.rotation.y += dt * 0.16 * m;
    ring.current.rotation.z += dt * 0.08 * m;
    orbit1.current.rotation.z -= dt * 0.22 * m;
    orbit2.current.rotation.y += dt * 0.14 * m;
  });

  return (
    <group ref={root}>
      <group rotation={[0.38, 0, -0.34]}>
        <mesh ref={planet}>
          <sphereGeometry args={[1.65, 64, 64]} />
          <meshStandardMaterial map={tex?.saturn} roughness={0.65} metalness={0.05} />
        </mesh>
        {/* Cincin Saturnus berlapis */}
        <mesh ref={ring} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.1, 4.05, 128]} />
          <meshStandardMaterial map={tex?.saturnRing} transparent opacity={0.94} side={THREE.DoubleSide} roughness={0.5} />
        </mesh>
        {/* Garis-garis 3D estetik mengelilingi planet */}
        <mesh ref={orbit1} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[4.45, 0.009, 8, 180]} />
          <meshBasicMaterial color="#e8c574" transparent opacity={0.55} />
        </mesh>
      </group>
      <mesh ref={orbit2} rotation={[1.15, 0.4, 0]}>
        <torusGeometry args={[4.85, 0.008, 8, 180]} />
        <meshBasicMaterial color="#f0ede4" transparent opacity={0.22} />
      </mesh>
      <Sparkles count={90} scale={[16, 10, 8]} size={1.8} speed={busy ? 1.1 : 0.22} opacity={0.65} color="#f5e6c4" />
    </group>
  );
}

/* ---------- MODE 2: MATAHARI PANAS BUKU PELAJARAN (LIGHT) ---------- */
function SunScene({ busy }) {
  const tex = useMemo(() => getCosmicTextures(), []);
  const root = useRef(), core = useRef(), corona = useRef(), flare1 = useRef(), flare2 = useRef(), mat = useRef();
  const speed = useRef(1);

  useFrame((s, dt) => {
    const t = s.clock.elapsedTime;
    speed.current = lerp(speed.current, busy ? 4.5 : 1, 0.05);
    const m = speed.current;
    root.current.rotation.y = lerp(root.current.rotation.y, s.pointer.x * 0.4, 0.04);
    root.current.rotation.x = lerp(root.current.rotation.x, -s.pointer.y * 0.25, 0.04);
    core.current.rotation.y += dt * 0.18 * m;
    core.current.rotation.x += dt * 0.05 * m;
    corona.current.rotation.y -= dt * 0.1 * m;
    flare1.current.rotation.z += dt * 0.25 * m;
    flare2.current.rotation.z -= dt * 0.18 * m;
    mat.current.distort = lerp(mat.current.distort, busy ? 0.34 : 0.16, 0.05);
    mat.current.speed = lerp(mat.current.speed, busy ? 6 : 2, 0.05);
    const pulse = 1 + Math.sin(t * (busy ? 6 : 2.2)) * 0.025;
    corona.current.scale.setScalar(pulse);
  });

  return (
    <group ref={root}>
      {/* Inti matahari berplasma panas dari dekat */}
      <mesh ref={core}>
        <sphereGeometry args={[2.35, 64, 64]} />
        <MeshDistortMaterial
          ref={mat}
          map={tex?.sun}
          color="#ff9a2e"
          emissive="#ff5500"
          emissiveIntensity={0.85}
          roughness={0.35}
          distort={0.16}
          speed={2}
        />
      </mesh>
      {/* Lapisan korona menyala */}
      <mesh ref={corona}>
        <sphereGeometry args={[2.7, 48, 48]} />
        <meshBasicMaterial color="#ff7b00" transparent opacity={0.18} side={THREE.BackSide} />
      </mesh>
      {/* Garis-garis medan / atmosfer 3D ala ilustrasi buku sains */}
      <mesh ref={flare1} rotation={[Math.PI / 2.6, 0.25, 0]}>
        <torusGeometry args={[3.35, 0.014, 8, 180]} />
        <meshBasicMaterial color="#d9480f" transparent opacity={0.55} />
      </mesh>
      <mesh ref={flare2} rotation={[Math.PI / 1.7, -0.5, 0]}>
        <torusGeometry args={[3.85, 0.01, 8, 180]} />
        <meshBasicMaterial color="#b53408" transparent opacity={0.32} />
      </mesh>
      <mesh rotation={[0.4, 0.8, 0]}>
        <icosahedronGeometry args={[3.1, 2]} />
        <meshBasicMaterial color="#c93b0a" wireframe transparent opacity={0.12} />
      </mesh>
      <Sparkles count={70} scale={[12, 9, 6]} size={2.4} speed={busy ? 1.4 : 0.35} opacity={0.6} color="#e85d04" />
    </group>
  );
}

/* ---------- MODE 3: TATA SURYA — 3 PLANET MENGORBIT MATAHARI (CAHAYA ALAMI) ---------- */
function OrbitScene({ busy }) {
  const tex = useMemo(() => getCosmicTextures(), []);
  const root = useRef(), sun = useRef(), p1 = useRef(), p2 = useRef(), p3 = useRef(), moon = useRef();
  const speed = useRef(1);
  const angles = useRef([0.4, 2.5, 4.7, 0]);

  useFrame((s, dt) => {
    speed.current = lerp(speed.current, busy ? 5.0 : 1, 0.05);
    const m = speed.current;
    root.current.rotation.y = lerp(root.current.rotation.y, s.pointer.x * 0.35, 0.04);
    root.current.rotation.x = lerp(root.current.rotation.x, 0.42 - s.pointer.y * 0.2, 0.04);

    sun.current.rotation.y += dt * 0.22 * m;
    angles.current[0] += dt * 0.65 * m; // planet 1 (dalam, cepat)
    angles.current[1] += dt * 0.36 * m; // planet 2 (tengah, bumi)
    angles.current[2] += dt * 0.20 * m; // planet 3 (luar, bercincin)
    angles.current[3] += dt * 1.60 * m; // bulan

    const [a1, a2, a3, am] = angles.current;
    p1.current.position.set(Math.cos(a1) * 2.15, 0, Math.sin(a1) * 2.15);
    p1.current.rotation.y += dt * 0.8 * m;

    p2.current.position.set(Math.cos(a2) * 3.35, 0, Math.sin(a2) * 3.35);
    p2.current.rotation.y += dt * 0.55 * m;
    moon.current.position.set(Math.cos(am) * 0.62, Math.sin(am) * 0.12, Math.sin(am) * 0.62);

    p3.current.position.set(Math.cos(a3) * 4.75, 0, Math.sin(a3) * 4.75);
    p3.current.rotation.y += dt * 0.4 * m;
  });

  return (
    <group ref={root} rotation={[0.42, 0, -0.14]}>
      {/* Matahari sumber cahaya alami di tengah */}
      <pointLight position={[0, 0, 0]} intensity={42} distance={22} decay={1.6} color="#fff1d0" />
      <mesh ref={sun}>
        <sphereGeometry args={[1.05, 48, 48]} />
        <meshBasicMaterial map={tex?.sun} color="#ffcf70" />
      </mesh>
      <mesh>
        <sphereGeometry args={[1.28, 32, 32]} />
        <meshBasicMaterial color="#ffb84d" transparent opacity={0.22} side={THREE.BackSide} />
      </mesh>

      {/* Garis lintasan orbit 3 planet */}
      {[2.15, 3.35, 4.75].map((r, i) => (
        <mesh key={r} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r, 0.009, 8, 180]} />
          <meshBasicMaterial color="#f5d491" transparent opacity={0.34 - i * 0.05} />
        </mesh>
      ))}

      {/* Planet 1: Berbatu hangat */}
      <mesh ref={p1}>
        <sphereGeometry args={[0.26, 32, 32]} />
        <meshStandardMaterial map={tex?.rocky} roughness={0.8} />
      </mesh>

      {/* Planet 2: Bumi + Bulan */}
      <group ref={p2}>
        <mesh>
          <sphereGeometry args={[0.38, 36, 36]} />
          <meshStandardMaterial map={tex?.earth} roughness={0.6} metalness={0.05} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.41, 24, 24]} />
          <meshBasicMaterial color="#7cc4ff" transparent opacity={0.14} />
        </mesh>
        <mesh ref={moon}>
          <sphereGeometry args={[0.09, 16, 16]} />
          <meshStandardMaterial color="#d8d6cf" roughness={0.9} />
        </mesh>
      </group>

      {/* Planet 3: Gas giant bercincin */}
      <group ref={p3} rotation={[0.35, 0, -0.3]}>
        <mesh>
          <sphereGeometry args={[0.52, 36, 36]} />
          <meshStandardMaterial map={tex?.saturn} roughness={0.65} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.68, 1.18, 64]} />
          <meshStandardMaterial map={tex?.saturnRing} transparent opacity={0.9} side={THREE.DoubleSide} />
        </mesh>
      </group>

      <Sparkles count={110} scale={[18, 10, 10]} size={1.7} speed={busy ? 0.9 : 0.18} opacity={0.7} color="#fff3d6" />
    </group>
  );
}

export default function Scene({ status, mode }) {
  const busy = status === 'scanning' || status === 'streaming';
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0.3, 9.2], fov: 44 }} gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}>
      <ambientLight intensity={mode === 'sun' ? 0.95 : mode === 'orbit' ? 0.28 : 0.38} />
      {mode !== 'orbit' && (
        <>
          <directionalLight position={[6, 4, 6]} intensity={mode === 'sun' ? 2.4 : 2.8} color={mode === 'sun' ? '#fff4d6' : '#fff6e5'} />
          <pointLight position={[-6, -3, 2]} intensity={mode === 'sun' ? 14 : 10} color={mode === 'sun' ? '#ff9d42' : '#7b8db5'} />
        </>
      )}
      {mode === 'saturn' && <SaturnScene busy={busy} />}
      {mode === 'sun' && <SunScene busy={busy} />}
      {mode === 'orbit' && <OrbitScene busy={busy} />}
    </Canvas>
  );
}
