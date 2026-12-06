import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { VISA_SYMBOLS } from '../utils/constants.js';

function stripDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

export default function VisaSymbolSelect({
  value = '',
  onChange,
  placeholder = 'Chọn ký hiệu thị thực...',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);
  const searchRef = useRef(null);

  const selectedObj = useMemo(
    () => VISA_SYMBOLS.find((s) => s.code === value) || null,
    [value]
  );

  const filtered = useMemo(() => {
    const q = stripDiacritics(query.trim());
    if (!q) return VISA_SYMBOLS;
    return VISA_SYMBOLS.filter(
      (s) => stripDiacritics(s.code).includes(q) || stripDiacritics(s.description).includes(q)
    );
  }, [query]);

  useEffect(() => {
    if (!open) return undefined;
    const handleDocMouseDown = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleDocMouseDown);
    return () => document.removeEventListener('mousedown', handleDocMouseDown);
  }, [open]);

  useEffect(() => {
    if (open && searchRef.current) {
      setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((prev) => !prev);
          }
        }}
        className={`input ${className}`.trim()}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          cursor: 'pointer',
          minHeight: 38,
          background: '#ffffff',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
          {selectedObj ? (
            <>
              <span className="badge badge-foreigner" style={{ fontWeight: 800 }}>
                {selectedObj.code}
              </span>
              <span
                style={{
                  fontSize: 12.5,
                  color: '#415545',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {selectedObj.description}
              </span>
            </>
          ) : (
            <span style={{ color: '#7a8e7d', fontSize: 13.5 }}>{placeholder}</span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
          {value ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
              title="Bỏ chọn ký hiệu"
              style={{
                border: 'none',
                background: 'transparent',
                color: '#647868',
                cursor: 'pointer',
                padding: 2,
                display: 'flex',
              }}
            >
              <X size={14} />
            </button>
          ) : null}
          <ChevronDown size={15} color="#546858" />
        </div>
      </div>

      {open ? (
        <div
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            right: 0,
            marginTop: 4,
            background: '#ffffff',
            border: '1px solid #bdd0bd',
            borderRadius: 10,
            boxShadow: '0 12px 30px rgba(16, 40, 20, 0.16)',
            zIndex: 90,
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: 8, borderBottom: '1px solid #e2ece2', background: '#f8fbf8' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={14} color="#647868" style={{ position: 'absolute', left: 10 }} />
              <input
                ref={searchRef}
                type="text"
                className={`input ${className}`.trim()}
                style={{ paddingLeft: 30, fontSize: 13 }}
                placeholder="Tìm nhanh theo mã (LĐ2, ĐT1, TT...) hoặc nội dung..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <div style={{ maxHeight: 240, overflowY: 'auto' }}>
            {filtered.length === 0 ? (
              <div style={{ padding: 14, textAlign: 'center', color: '#647868', fontSize: 12.5 }}>
                Không tìm thấy ký hiệu phù hợp.
              </div>
            ) : (
              filtered.map((sym) => {
                const isSelected = sym.code === value;
                return (
                  <button
                    key={sym.code}
                    type="button"
                    onClick={() => {
                      onChange(sym.code);
                      setOpen(false);
                      setQuery('');
                    }}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '8px 12px',
                      border: 'none',
                      borderBottom: '1px solid #eef4ee',
                      background: isSelected ? '#e8f5e9' : '#ffffff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                    }}
                  >
                    <span
                      className={`badge ${isSelected ? 'badge-valid' : 'badge-foreigner'}`}
                      style={{ minWidth: 46, justifyContent: 'center', fontWeight: 800 }}
                    >
                      {sym.code}
                    </span>
                    <span style={{ fontSize: 12.5, color: '#162619', lineHeight: 1.4 }}>
                      {sym.description}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}

      {selectedObj ? (
        <div
          style={{
            marginTop: 5,
            fontSize: 12,
            color: '#1B5E20',
            background: '#f1f8f1',
            border: '1px solid #cfe3cf',
            borderRadius: 6,
            padding: '6px 9px',
            lineHeight: 1.45,
          }}
        >
          <strong>Ý nghĩa ký hiệu {selectedObj.code}:</strong> {selectedObj.description}
        </div>
      ) : (
        <div style={{ marginTop: 4, fontSize: 11.5, color: '#647868' }}>
          Hỗ trợ tìm kiếm nhanh trong 26 ký hiệu chuẩn (NG1–NG4, LV1–LV2, LS, ĐT1–ĐT4, DN1–DN2, NN1–NN3, DH, HN, PV1–PV2, LĐ1–LĐ2, DL, TT, VR, SQ).
        </div>
      )}
    </div>
  );
}
