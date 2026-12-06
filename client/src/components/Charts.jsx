import React from 'react';

export function ResidenceTypeDonut({ data = [], onSelectType }) {
  const total = data.reduce((acc, item) => acc + item.count, 0);
  const size = 152;
  const strokeWidth = 24;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#e8efe8"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          data.map((item) => {
            const pct = item.count / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            return (
              <circle
                key={item.name}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                style={{ cursor: onSelectType ? 'pointer' : 'default' }}
                onClick={() => onSelectType && onSelectType(item.name)}
              />
            );
          })}
        <text x="50%" y="48%" textAnchor="middle" fontSize="22" fontWeight="700" fill="#1b5e20">
          {total}
        </text>
        <text x="50%" y="62%" textAnchor="middle" fontSize="11" fill="#546858">
          nhân khẩu
        </text>
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 165 }}>
        {data.map((item) => {
          const pct = total ? Math.round((item.count / total) * 100) : 0;
          return (
            <button
              key={item.name}
              type="button"
              onClick={() => onSelectType && onSelectType(item.name)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                background: '#f8fbf8',
                border: '1px solid #e1ebe1',
                borderRadius: 8,
                padding: '7px 10px',
                cursor: onSelectType ? 'pointer' : 'default',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13 }}>
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 3,
                    background: item.color,
                    display: 'inline-block',
                  }}
                />
                {item.name}
              </span>
              <span style={{ fontWeight: 700, color: '#162619', fontSize: 13 }}>
                {item.count} <span style={{ color: '#647868', fontWeight: 500 }}>({pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SubjectTypeDonut({ data = [], onSelectSubject }) {
  const total = data.reduce((acc, item) => acc + item.count, 0);
  const size = 152;
  const strokeWidth = 24;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 18, flexWrap: 'wrap', justifyContent: 'center' }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#e8efe8"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          data.map((item) => {
            const pct = item.count / total;
            const dash = pct * circumference;
            const offset = -cumulative * circumference;
            cumulative += pct;
            return (
              <circle
                key={item.key}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference}`}
                strokeDashoffset={offset}
                transform={`rotate(-90 ${size / 2} ${size / 2})`}
                style={{ cursor: onSelectSubject ? 'pointer' : 'default' }}
                onClick={() => onSelectSubject && onSelectSubject(item.key)}
              />
            );
          })}
        <text x="50%" y="48%" textAnchor="middle" fontSize="22" fontWeight="700" fill="#1b5e20">
          {total}
        </text>
        <text x="50%" y="62%" textAnchor="middle" fontSize="11" fill="#546858">
          tổng hồ sơ
        </text>
      </svg>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, minWidth: 165 }}>
        {data.map((item) => {
          const pct = total ? Math.round((item.count / total) * 100) : 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => onSelectSubject && onSelectSubject(item.key)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                background: '#f8fbf8',
                border: '1px solid #e1ebe1',
                borderRadius: 8,
                padding: '9px 10px',
                cursor: onSelectSubject ? 'pointer' : 'default',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13 }}>
                <span
                  style={{
                    width: 11,
                    height: 11,
                    borderRadius: 3,
                    background: item.color,
                    display: 'inline-block',
                  }}
                />
                {item.name}
              </span>
              <span style={{ fontWeight: 700, color: '#162619', fontSize: 13 }}>
                {item.count} <span style={{ color: '#647868', fontWeight: 500 }}>({pct}%)</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AreaBarChart({ data = [], onSelectArea }) {
  const maxVal = Math.max(1, ...data.map((d) => d.total));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {data.length === 0 ? (
        <div style={{ color: '#647868', fontSize: 13 }}>Chưa có dữ liệu địa bàn.</div>
      ) : (
        data.map((row) => {
          const wVn = (row.vietnamese / maxVal) * 100;
          const wForeign = (row.foreigner / maxVal) * 100;
          return (
            <div
              key={row.area_id || row.area}
              onClick={() => onSelectArea && onSelectArea(row.area_id)}
              style={{ cursor: onSelectArea ? 'pointer' : 'default' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 4 }}>
                <span style={{ fontWeight: 600 }}>{row.area}</span>
                <span style={{ color: '#415545' }}>
                  <strong>{row.total}</strong> ({row.vietnamese} VN • {row.foreigner} NNN)
                  {row.expired + row.expiring > 0 ? (
                    <span style={{ color: '#f57f17', fontWeight: 600 }}>
                      {' '}
                      • {row.expired + row.expiring} cảnh báo
                    </span>
                  ) : null}
                </span>
              </div>
              <div
                style={{
                  height: 13,
                  background: '#edf3ed',
                  borderRadius: 999,
                  overflow: 'hidden',
                  display: 'flex',
                }}
              >
                <div
                  style={{ width: `${wVn}%`, background: '#1B5E20' }}
                  title={`Công dân Việt Nam: ${row.vietnamese}`}
                />
                <div
                  style={{ width: `${wForeign}%`, background: '#F57F17' }}
                  title={`Người nước ngoài: ${row.foreigner}`}
                />
              </div>
            </div>
          );
        })
      )}
      <div style={{ display: 'flex', gap: 14, fontSize: 11.5, color: '#546858', marginTop: 4, flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#1B5E20' }} /> Công dân Việt Nam
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#F57F17' }} /> Người nước ngoài
        </span>
      </div>
    </div>
  );
}

export function MonthlyTrendChart({ data = [] }) {
  const maxVal = Math.max(1, ...data.flatMap((d) => [d.register, d.renew, d.leave]));

  return (
    <div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(0, 1fr))`,
          gap: 10,
          alignItems: 'end',
          height: 165,
          padding: '12px 6px 4px',
          borderBottom: '1px solid #d9e4d9',
        }}
      >
        {data.map((m) => (
          <div
            key={m.month}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              height: '100%',
              justifyContent: 'flex-end',
              gap: 6,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: '100%' }}>
              <div
                style={{
                  width: 12,
                  height: `${Math.max(4, (m.register / maxVal) * 120)}px`,
                  background: '#1B5E20',
                  borderRadius: '4px 4px 0 0',
                }}
                title={`Đăng ký mới / Trở lại: ${m.register}`}
              />
              <div
                style={{
                  width: 12,
                  height: `${Math.max(4, (m.renew / maxVal) * 120)}px`,
                  background: '#FBC02D',
                  borderRadius: '4px 4px 0 0',
                }}
                title={`Gia hạn: ${m.renew}`}
              />
              <div
                style={{
                  width: 12,
                  height: `${Math.max(4, (m.leave / maxVal) * 120)}px`,
                  background: '#E65100',
                  borderRadius: '4px 4px 0 0',
                }}
                title={`Tạm vắng / Chuyển đi: ${m.leave}`}
              />
            </div>
            <span style={{ fontSize: 11.5, fontWeight: 600, color: '#415545' }}>{m.label}</span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: 16, fontSize: 11.5, color: '#546858', marginTop: 10, flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#1B5E20' }} /> Đăng ký mới
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#FBC02D' }} /> Gia hạn
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: '#E65100' }} /> Tạm vắng / Chuyển đi
        </span>
      </div>
    </div>
  );
}

export function ForeignerStayDurationChart({ data = [], onSelectGroup }) {
  const maxVal = Math.max(1, ...data.map((d) => d.count));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
      {data.map((row) => {
        const widthPct = (row.count / maxVal) * 100;
        return (
          <div
            key={row.key}
            onClick={() => onSelectGroup && onSelectGroup(row)}
            style={{
              cursor: onSelectGroup ? 'pointer' : 'default',
              padding: '4px 6px',
              borderRadius: 8,
              transition: 'background 0.12s ease',
            }}
            title={onSelectGroup ? `Bấm để xem danh sách: ${row.label}` : row.label}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
                fontSize: 12.5,
                marginBottom: 4,
              }}
            >
              <span style={{ fontWeight: 600, color: '#162619' }}>{row.label}</span>
              <span style={{ color: '#415545', whiteSpace: 'nowrap' }}>
                <strong style={{ color: '#1B5E20' }}>{row.count}</strong> người ({row.percentage ?? 0}%)
                {row.expired + row.expiring > 0 ? (
                  <span style={{ color: '#c62828', fontWeight: 600 }}>
                    {' '}
                    • {row.expired + row.expiring} cảnh báo
                  </span>
                ) : null}
              </span>
            </div>
            <div
              style={{
                height: 13,
                background: '#edf3ed',
                borderRadius: 999,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${row.count > 0 ? Math.max(4, widthPct) : 0}%`,
                  height: '100%',
                  background: row.color || '#2E7D32',
                  borderRadius: 999,
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
