import React, { useState } from 'react';
import { Shield } from 'lucide-react';

export default function UnitEmblem({ size = 42, className = '', style = {} }) {
  const [imgError, setImgError] = useState(false);

  return (
    <div
      className={`unit-emblem ${className}`}
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
        ...style,
      }}
    >
      {!imgError ? (
        <img
          src="/logo-cong-an.jpg"
          alt="Công an hiệu — Công an tỉnh Thái Nguyên - Công an phường Quyết Thắng"
          className="unit-emblem-img"
          onError={() => setImgError(true)}
        />
      ) : (
        <Shield size={Math.round(size * 0.54)} />
      )}
    </div>
  );
}
