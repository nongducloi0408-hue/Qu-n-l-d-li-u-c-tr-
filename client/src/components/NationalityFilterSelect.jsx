import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Globe, Search, X } from 'lucide-react';
import { normalizeNameKey } from '../utils/normalization.js';

export default function NationalityFilterSelect({
  value = 'ALL',
  onChange,
  options = [],
  totalCount = 0,
  loading = false,
  placeholder = 'Tất cả quốc tịch',
  minWidth = 210,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef(null);
  const searchRef = useRef(null);

  const selectedOption = useMemo(() => {
    if (!value || value === 'ALL') return null;
    const normVal = normalizeNameKey(value);
    return (
      options.find((o) => o.key === value || o.label === value || normalizeNameKey(o.label) === normVal) || {
        key: value,
        label: value,
        count: null,
      }
    );
  }, [value, options]);

  const filtered = useMemo(() => {
    const q = normalizeNameKey(query);
    if (!q) return options;
    return options.filter(
      (o) => normalizeNameKey(o.label).includes(q) || normalizeNameKey(o.key).includes(q)
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return undefined;
    const handleOutside = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  useEffect(() => {
    if (open && searchRef.current) {
      setTimeout(() => searchRef.current?.focus(), 20);
    }
  }, [open]);

  return (
    <div ref={wrapRef} style={{ position: 'relative', minWidth }}>
      <div
        role="button"
        tabIndex={0}
        onClick={() => setOpen((p) => !p)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setOpen((p) => !p);
          }
        }}
        className="select"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 6,
          cursor: 'pointer',
          backgroundImage: 'none',
          paddingRight: 8,
          minHeight: 35,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, overflow: 'hidden' }}>
          <Globe size={14} color="#2e7d32" style={{ flexShrink: 0 }} />
          <span
            style={{
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              fontWeight: selectedOption ? 600 : 400,
              color: selectedOption ? '#1b5e20' : '#415545',
            }}
          >
            {selectedOption
              ? `${selectedOption.label}${selectedOption.count !== null && selectedOption.count !== undefined ? ` (${selectedOption.count})` : ''}`
              : loading
              ? 'Đang tải quốc tịch...'
              : `${placeholder}${totalCount > 0 ? ` (${totalCount})` : ''}`}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 3, flexShrink: 0 }}>
          {selectedOption ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onChange('ALL');
              }}
              title="Bỏ lọc quốc tịch"
              style={{
                border: 'none',
                background: 'transparent',
                color: '#647868',
                cursor: 'pointer',
                padding: 2,
                display: 'flex',
              }}
            >
              <X size={13} />
            </button>
          ) : null}
          <ChevronDown size={14} color="#546858" />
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
            minWidth: Math.max(260, minWidth),
            maxWidth: 340,
            marginTop: 4,
            background: '#ffffff',
            border: '1px solid #bdd0bd',
            borderRadius: 10,
            boxShadow: '0 12px 30px rgba(16, 40, 20, 0.16)',
            zIndex: 95,
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: 8, borderBottom: '1px solid #e2ece2', background: '#f8fbf8' }}>
            <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
              <Search size={13} color="#647868" style={{ position: 'absolute', left: 9 }} />
              <input
                ref={searchRef}
                type="text"
                className="input"
                style={{ paddingLeft: 28, fontSize: 12.5 }}
                placeholder="Gõ tìm nhanh tên quốc tịch..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
          </div>

          <div style={{ maxHeight: 260, overflowY: 'auto' }}>
            <button
              type="button"
              onClick={() => {
                onChange('ALL');
                setOpen(false);
                setQuery('');
              }}
              style={{
                width: '100%',
                textAlign: 'left',
                padding: '8px 12px',
                border: 'none',
                borderBottom: '1px solid #eef4ee',
                background: !selectedOption ? '#e8f5e9' : '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                fontSize: 12.5,
                fontWeight: !selectedOption ? 700 : 500,
                color: '#1b5e20',
              }}
            >
              <span>{placeholder}</span>
              <span className="badge badge-neutral">{totalCount}</span>
            </button>

            {filtered.length === 0 ? (
              <div style={{ padding: 14, textAlign: 'center', color: '#647868', fontSize: 12.5 }}>
                Không tìm thấy quốc tịch phù hợp.
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected = selectedOption && selectedOption.key === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      onChange(opt.key === 'CHUA_RO' ? 'CHUA_RO' : opt.label);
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
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      fontSize: 12.5,
                      fontWeight: isSelected ? 700 : 500,
                      color: '#162619',
                    }}
                  >
                    <span>{opt.label}</span>
                    <span className={`badge ${isSelected ? 'badge-valid' : 'badge-neutral'}`}>
                      {opt.count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
