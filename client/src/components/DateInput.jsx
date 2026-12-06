import React, { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';

function isoToDisplay(iso) {
  if (!iso) return '';
  const clean = String(iso).slice(0, 10);
  const m = clean.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function parseDisplayToIso(displayStr) {
  const clean = String(displayStr || '').trim();
  if (!clean) return { valid: true, iso: '' };

  // Cho phép nhập dd/mm/yyyy hoặc dd-mm-yyyy hoặc d/m/yyyy
  let match = clean.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (!match) {
    // Hoặc 8 chữ số liền ddmmyyyy
    const digits = clean.replace(/\D/g, '');
    if (digits.length === 8) {
      match = [clean, digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)];
    } else {
      return { valid: false, iso: '' };
    }
  }

  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);

  if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return { valid: false, iso: '' };
  }

  const dt = new Date(year, month - 1, day);
  if (dt.getFullYear() !== year || dt.getMonth() !== month - 1 || dt.getDate() !== day) {
    return { valid: false, iso: '' };
  }

  const dd = String(day).padStart(2, '0');
  const mm = String(month).padStart(2, '0');
  return { valid: true, iso: `${year}-${mm}-${dd}` };
}

export default function DateInput({
  value = '',
  onChange,
  required = false,
  disabled = false,
  placeholder = 'dd/mm/yyyy',
  className = '',
  id,
  name,
}) {
  const [display, setDisplay] = useState(() => isoToDisplay(value));
  const textRef = useRef(null);
  const pickerRef = useRef(null);

  useEffect(() => {
    const nextDisplay = isoToDisplay(value);
    setDisplay((prev) => {
      const parsedPrev = parseDisplayToIso(prev);
      if (parsedPrev.valid && parsedPrev.iso === (value || '')) {
        return prev;
      }
      return nextDisplay;
    });
    if (textRef.current) {
      textRef.current.setCustomValidity('');
    }
  }, [value]);

  const validateAndSync = (rawText) => {
    const trimmed = rawText.trim();
    if (!trimmed) {
      if (textRef.current) textRef.current.setCustomValidity('');
      if (onChange) onChange('');
      return;
    }

    const parsed = parseDisplayToIso(trimmed);
    if (parsed.valid && parsed.iso) {
      if (textRef.current) textRef.current.setCustomValidity('');
      if (onChange) onChange(parsed.iso);
    } else if (textRef.current) {
      textRef.current.setCustomValidity('Vui lòng nhập đúng định dạng ngày/tháng/năm (vd: 15/04/1995)');
    }
  };

  const handleTextChange = (e) => {
    const nextRaw = e.target.value;
    let formatted = nextRaw.replace(/[^\d\/\-]/g, '');

    // Tự động chèn dấu '/' khi người dùng gõ nối tiếp chữ số
    if (formatted.length > display.length && !formatted.includes('-')) {
      const digits = formatted.replace(/\D/g, '').slice(0, 8);
      if (digits.length >= 5) {
        formatted = `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
      } else if (digits.length >= 3) {
        formatted = `${digits.slice(0, 2)}/${digits.slice(2)}`;
      } else if (digits.length === 2 && !formatted.endsWith('/')) {
        formatted = `${digits}/`;
      }
    }

    setDisplay(formatted);
    validateAndSync(formatted);
  };

  const handleBlur = () => {
    const parsed = parseDisplayToIso(display);
    if (display.trim() && parsed.valid && parsed.iso) {
      setDisplay(isoToDisplay(parsed.iso));
      if (textRef.current) textRef.current.setCustomValidity('');
      if (onChange) onChange(parsed.iso);
    } else if (!display.trim()) {
      if (textRef.current) textRef.current.setCustomValidity('');
      if (onChange) onChange('');
    } else if (textRef.current) {
      textRef.current.setCustomValidity('Ngày không hợp lệ. Vui lòng nhập theo định dạng ngày/tháng/năm (dd/mm/yyyy)');
    }
  };

  const openPicker = () => {
    if (disabled || !pickerRef.current) return;
    if (typeof pickerRef.current.showPicker === 'function') {
      try {
        pickerRef.current.showPicker();
        return;
      } catch {
        // fallback below
      }
    }
    pickerRef.current.focus();
    pickerRef.current.click();
  };

  const handlePickerChange = (e) => {
    const iso = e.target.value;
    setDisplay(isoToDisplay(iso));
    if (textRef.current) textRef.current.setCustomValidity('');
    if (onChange) onChange(iso);
  };

  return (
    <div className="date-input-wrap">
      <input
        ref={textRef}
        id={id}
        name={name}
        type="text"
        inputMode="numeric"
        className={`input date-input-text ${className}`.trim()}
        value={display}
        onChange={handleTextChange}
        onBlur={handleBlur}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        maxLength={10}
        autoComplete="off"
      />
      <button
        type="button"
        className="date-picker-btn"
        onClick={openPicker}
        disabled={disabled}
        title="Chọn từ lịch"
        aria-label="Mở lịch chọn ngày"
      >
        <Calendar size={15} />
      </button>
      <input
        ref={pickerRef}
        type="date"
        tabIndex={-1}
        aria-hidden="true"
        className="date-picker-hidden"
        value={value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : ''}
        onChange={handlePickerChange}
      />
    </div>
  );
}
