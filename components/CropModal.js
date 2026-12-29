'use client';
import { useEffect, useRef, useState } from 'react';

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export default function CropModal({ src, onCancel, onConfirm }) {
  const [rot, setRot] = useState(0); // 0, 90, 180, 270
  const [box, setBox] = useState({ x: 0.06, y: 0.08, w: 0.88, h: 0.84 });
  const [previewUrl, setPreviewUrl] = useState(src);
  const wrapRef = useRef(null);
  const dragRef = useRef(null);
  const imgRef = useRef(null);

  // Render gambar yang sudah diputar ke preview canvas agar crop selalu presisi pada orientasi tampil
  useEffect(() => {
    let alive = true;
    const img = new Image();
    img.onload = () => {
      if (!alive) return;
      imgRef.current = img;
      const swap = rot % 180 !== 0;
      const w = swap ? img.height : img.width;
      const h = swap ? img.width : img.height;
      const scale = Math.min(1, 1440 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale);
      c.height = Math.round(h * scale);
      const ctx = c.getContext('2d');
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(img, (-img.width * scale) / 2, (-img.height * scale) / 2, img.width * scale, img.height * scale);
      setPreviewUrl(c.toDataURL('image/jpeg', 0.88));
    };
    img.src = src;
    return () => { alive = false; };
  }, [src, rot]);

  const startDrag = (mode, e) => {
    e.preventDefault();
    e.stopPropagation();
    const r = wrapRef.current?.getBoundingClientRect();
    if (!r) return;
    dragRef.current = { mode, sx: e.clientX, sy: e.clientY, start: { ...box }, rect: r };
    const onMove = ev => {
      const d = dragRef.current;
      if (!d) return;
      const dx = (ev.clientX - d.sx) / d.rect.width;
      const dy = (ev.clientY - d.sy) / d.rect.height;
      const s = d.start;
      const minS = 0.16;
      if (d.mode === 'move') {
        setBox({ ...s, x: clamp(s.x + dx, 0, 1 - s.w), y: clamp(s.y + dy, 0, 1 - s.h) });
      } else if (d.mode === 'nw') {
        const nx = clamp(s.x + dx, 0, s.x + s.w - minS);
        const ny = clamp(s.y + dy, 0, s.y + s.h - minS);
        setBox({ x: nx, y: ny, w: s.w + (s.x - nx), h: s.h + (s.y - ny) });
      } else if (d.mode === 'ne') {
        const ny = clamp(s.y + dy, 0, s.y + s.h - minS);
        const nw = clamp(s.w + dx, minS, 1 - s.x);
        setBox({ x: s.x, y: ny, w: nw, h: s.h + (s.y - ny) });
      } else if (d.mode === 'sw') {
        const nx = clamp(s.x + dx, 0, s.x + s.w - minS);
        const nh = clamp(s.h + dy, minS, 1 - s.y);
        setBox({ x: nx, y: s.y, w: s.w + (s.x - nx), h: nh });
      } else if (d.mode === 'se') {
        setBox({ x: s.x, y: s.y, w: clamp(s.w + dx, minS, 1 - s.x), h: clamp(s.h + dy, minS, 1 - s.y) });
      }
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const confirm = () => {
    const img = new Image();
    img.onload = () => {
      const sx = Math.round(box.x * img.width);
      const sy = Math.round(box.y * img.height);
      const sw = Math.max(40, Math.round(box.w * img.width));
      const sh = Math.max(40, Math.round(box.h * img.height));
      // Kompresi ideal 1440px JPEG 0.85 agar rumus tetap tajam namun cepat dikirim
      const scale = Math.min(1, 1440 / Math.max(sw, sh));
      const c = document.createElement('canvas');
      c.width = Math.round(sw * scale);
      c.height = Math.round(sh * scale);
      c.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, c.width, c.height);
      onConfirm(c.toDataURL('image/jpeg', 0.85));
    };
    img.src = previewUrl;
  };

  return (
    <div className="modal-bg" onClick={onCancel}>
      <div className="crop-modal glass" onClick={e => e.stopPropagation()} role="dialog" aria-label="Potong dan putar soal">
        <div className="d-head">
          <div>
            <b className="serif" style={{ fontSize: 22 }}>Potong &amp; Putar Soal</b>
            <p className="hint" style={{ marginTop: 2 }}>Buang soal nomor lain di atas/bawah agar AI lebih fokus dan akurat.</p>
          </div>
          <button className="icon" onClick={onCancel} aria-label="Batal">✕</button>
        </div>

        <div className="crop-stage">
          <div className="crop-img-wrap" ref={wrapRef}>
            <img src={previewUrl} alt="Pratinjau crop" draggable={false} />
            <div
              className="crop-box"
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
              onPointerDown={e => startDrag('move', e)}
            >
              <span className="ch nw" onPointerDown={e => startDrag('nw', e)} />
              <span className="ch ne" onPointerDown={e => startDrag('ne', e)} />
              <span className="ch sw" onPointerDown={e => startDrag('sw', e)} />
              <span className="ch se" onPointerDown={e => startDrag('se', e)} />
            </div>
          </div>
        </div>

        <div className="crop-actions">
          <div className="row">
            <button className="ghost sm" onClick={() => setRot(r => (r + 90) % 360)}>↻ Putar 90°</button>
            <button className="ghost sm" onClick={() => setBox({ x: 0.02, y: 0.02, w: 0.96, h: 0.96 })}>Pilih Semua</button>
          </div>
          <div className="row">
            <button className="ghost sm" onClick={onCancel}>Batal</button>
            <button className="primary sm-btn" onClick={confirm}>Scan Area Ini</button>
          </div>
        </div>
      </div>
    </div>
  );
}
