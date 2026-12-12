import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building,
  Clock,
  Globe,
  Home,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import {
  AreaBarChart,
  ForeignerStayDurationChart,
  MonthlyTrendChart,
  ResidenceTypeDonut,
  SubjectTypeDonut,
} from '../components/Charts.jsx';
import { formatDate, getValidityBadgeClass } from '../utils/format.js';

export default function DashboardPage({
  syncVersion,
  quickArea = 'ALL',
  onNavigateResidents,
  onNavigateForeignerCategories,
  onNavigateHouseholds,
  onOpenResident,
}) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAllVisaSymbols, setShowAllVisaSymbols] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiRequest('/dashboard', { params: { area_id: quickArea } });
      setData(res);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [quickArea]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, syncVersion]);

  if (loading) {
    return <div className="card card-body">Đang tải số liệu tổng quan...</div>;
  }

  if (error) {
    return <div className="alert-box alert-error">{error}</div>;
  }

  const {
    kpis,
    byResidenceType,
    bySubjectType,
    byForeignerCategory = [],
    byForeignerStayDuration = [],
    byVisaSymbol = [],
    byEntryDocType = [],
    byArea,
    monthlyTrend,
    alerts,
  } = data;

  const visibleVisaSymbols = showAllVisaSymbols
    ? byVisaSymbol
    : byVisaSymbol.filter((s) => s.count > 0);

  const kpiCards = [
    {
      label: 'Tổng nhân khẩu',
      value: kpis.totalResidents,
      hint: `${kpis.vietnameseCount} VN • ${kpis.foreignerCount} Nước ngoài${
        kpis.totalChildrenWithResidents ? ` • ${kpis.totalChildrenWithResidents} trẻ ở cùng` : ''
      }`,
      icon: Users,
      tone: 'kpi-green',
      onClick: () => onNavigateResidents({ area_id: quickArea }),
    },
    {
      label: 'Hộ & Cơ sở lưu trú',
      value: kpis.totalHouseholds,
      hint: 'Xem danh sách hộ & cơ sở',
      icon: Home,
      tone: 'kpi-green',
      onClick: () => onNavigateHouseholds({}),
    },
    {
      label: 'VN — Thường trú',
      value: kpis.vnPermanentCount,
      hint: 'Công dân VN thường trú',
      icon: UserCheck,
      tone: 'kpi-green',
      onClick: () =>
        onNavigateResidents({ subject_type: 'vietnamese', residence_type: 'Thường trú', area_id: quickArea }),
    },
    {
      label: 'VN — Tạm trú',
      value: kpis.vnTemporaryCount,
      hint: 'Công dân VN tạm trú',
      icon: Building,
      tone: 'kpi-green',
      onClick: () =>
        onNavigateResidents({ subject_type: 'vietnamese', residence_type: 'Tạm trú', area_id: quickArea }),
    },
    {
      label: 'VN — Lưu trú',
      value: kpis.vnStayCount,
      hint: 'Công dân VN lưu trú',
      icon: Clock,
      tone: 'kpi-green',
      onClick: () =>
        onNavigateResidents({ subject_type: 'vietnamese', residence_type: 'Lưu trú', area_id: quickArea }),
    },
    {
      label: 'Người nước ngoài',
      value: kpis.foreignerCount,
      hint: 'Đang tạm trú / lưu trú',
      icon: Globe,
      tone: 'kpi-warning',
      onClick: () => onNavigateResidents({ subject_type: 'foreigner', area_id: quickArea }),
    },
    {
      label: 'Người nước ngoài cư trú ≥ 60 ngày',
      value: kpis.foreignerStay60PlusCount || 0,
      hint: `${kpis.foreignerStay60PlusPct || 0}% tổng số NNN • Bấm để xem danh sách`,
      icon: Clock,
      tone: 'kpi-danger',
      onClick: () =>
        onNavigateForeignerCategories
          ? onNavigateForeignerCategories({
              stay_60_plus: true,
              area_id: quickArea || 'ALL',
            })
          : onNavigateResidents({
              subject_type: 'foreigner',
              stay_60_plus: true,
              min_days: '60',
              area_id: quickArea,
            }),
    },
    {
      label: 'Sắp hết hạn (30 ngày)',
      value: kpis.expiringSoonCount,
      hint: 'Cư trú, Visa hoặc Hộ chiếu',
      icon: AlertTriangle,
      tone: 'kpi-warning',
      onClick: () => onNavigateResidents({ validity_status: 'expiring', area_id: quickArea }),
    },
    {
      label: 'Đã quá hạn',
      value: kpis.expiredCount,
      hint: 'Cần kiểm tra & xử lý ngay',
      icon: ShieldAlert,
      tone: 'kpi-danger',
      onClick: () => onNavigateResidents({ validity_status: 'expired', area_id: quickArea }),
    },
    {
      label: 'Hồ sơ có lỗi / Cần rà soát',
      value: kpis.validationIssuesCount || 0,
      hint: `${kpis.validationErrorCount || 0} lỗi đỏ • ${kpis.validationWarningCount || 0} cảnh báo vàng`,
      icon: AlertTriangle,
      tone: (kpis.validationErrorCount || 0) > 0 ? 'kpi-danger' : (kpis.validationIssuesCount || 0) > 0 ? 'kpi-warning' : 'kpi-green',
      onClick: () => onNavigateResidents({ validation_filter: 'all_issues', area_id: quickArea }),
    },
  ];

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Tổng quan Quản lý Cư trú (Tầng 1)</h1>
          <p className="page-subtitle">
            Công an phường Quyết Thắng — Bấm vào thẻ KPI, biểu đồ hoặc dòng cảnh báo để mở danh sách chi tiết đã lọc.
          </p>
        </div>
      </div>

      <div className="kpi-grid">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              className={`kpi-card ${card.tone}`}
              onClick={card.onClick}
            >
              <div className="kpi-top">
                <span className="kpi-label">{card.label}</span>
                <span className="kpi-icon">
                  <Icon size={17} />
                </span>
              </div>
              <div className="kpi-value">{card.value}</div>
              <div className="kpi-hint">
                <span>{card.hint}</span>
                <ArrowRight size={12} />
              </div>
            </button>
          );
        })}
      </div>

      <div className="charts-grid">
        <div className="card chart-col-6">
          <div className="card-header">
            <h2 className="card-title">Cơ cấu theo loại hình cư trú</h2>
          </div>
          <div className="card-body">
            <ResidenceTypeDonut
              data={byResidenceType}
              onSelectType={(type) => onNavigateResidents({ residence_type: type, area_id: quickArea })}
            />
          </div>
        </div>

        <div className="card chart-col-6">
          <div className="card-header">
            <h2 className="card-title">Tỷ lệ Công dân Việt Nam / Người nước ngoài</h2>
          </div>
          <div className="card-body">
            <SubjectTypeDonut
              data={bySubjectType}
              onSelectSubject={(subject) => onNavigateResidents({ subject_type: subject, area_id: quickArea })}
            />
          </div>
        </div>

        <div className="card chart-col-6">
          <div className="card-header">
            <h2 className="card-title">Phân bố theo Khu vực địa bàn</h2>
          </div>
          <div className="card-body">
            <AreaBarChart
              data={byArea}
              onSelectArea={(areaId) => onNavigateResidents({ area_id: String(areaId) })}
            />
          </div>
        </div>

        <div className="card chart-col-6">
          <div className="card-header">
            <h2 className="card-title">Biến động cư trú 6 tháng gần đây</h2>
          </div>
          <div className="card-body">
            <MonthlyTrendChart data={monthlyTrend} />
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h2 className="card-title">
            <Globe size={18} color="#F57F17" />
            Phân loại Người nước ngoài theo 04 Diện (Tầng 4)
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigateForeignerCategories && onNavigateForeignerCategories('ALL')}
          >
            Mở Tầng 4 chi tiết <ArrowRight size={14} />
          </button>
        </div>
        <div
          className="card-body"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: 12,
          }}
        >
          {byForeignerCategory.map((cat) => (
            <button
              key={cat.code}
              type="button"
              className={`kpi-card ${cat.expired > 0 ? 'kpi-danger' : cat.expiring > 0 ? 'kpi-warning' : 'kpi-green'}`}
              onClick={() => onNavigateForeignerCategories && onNavigateForeignerCategories(cat.code)}
            >
              <div className="kpi-top">
                <span style={{ fontWeight: 800, color: '#1B5E20', fontSize: 14 }}>{cat.code}</span>
                <span className="kpi-value" style={{ fontSize: 22 }}>{cat.total}</span>
              </div>
              <div style={{ fontSize: 12, color: '#415545', lineHeight: 1.4 }}>{cat.title.replace(`${cat.code} — `, '')}</div>
              <div className="kpi-hint">
                <span>Có GPLĐ: {cat.hasWorkPermit} • Miễn: {cat.exemptWorkPermit}</span>
                <ArrowRight size={12} />
              </div>
            </button>
          ))}
        </div>
      </div>

      <div className="card" style={{ marginBottom: 20 }}>
        <div className="card-header">
          <h2 className="card-title">
            <Clock size={18} color="#1B5E20" />
            Thống kê Người nước ngoài theo 06 Mốc thời hạn cư trú
          </h2>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => onNavigateResidents({ subject_type: 'foreigner', area_id: quickArea })}
          >
            Xem danh sách NNN <ArrowRight size={14} />
          </button>
        </div>
        <div className="card-body">
          <div className="charts-grid" style={{ marginBottom: 0 }}>
            <div className="chart-col-6">
              <ForeignerStayDurationChart
                data={byForeignerStayDuration}
                onSelectGroup={(grp) =>
                  onNavigateResidents({
                    subject_type: 'foreigner',
                    stay_duration_group: grp.key,
                    area_id: quickArea,
                  })
                }
              />
            </div>
            <div className="chart-col-6">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Mốc thời hạn cư trú</th>
                      <th>Số NNN</th>
                      <th>Tỷ lệ</th>
                      <th>Cảnh báo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byForeignerStayDuration.map((grp) => (
                      <tr
                        key={grp.key}
                        className="clickable-row"
                        onClick={() =>
                          onNavigateResidents({
                            subject_type: 'foreigner',
                            stay_duration_group: grp.key,
                            area_id: quickArea,
                          })
                        }
                      >
                        <td style={{ fontWeight: 600, color: '#1B5E20' }}>{grp.label}</td>
                        <td style={{ fontWeight: 700 }}>{grp.count}</td>
                        <td>{grp.percentage}%</td>
                        <td>
                          {grp.expired > 0 ? (
                            <span className="badge badge-danger">{grp.expired} quá hạn</span>
                          ) : grp.expiring > 0 ? (
                            <span className="badge badge-warning">{grp.expiring} sắp hết</span>
                          ) : (
                            <span className="badge badge-neutral">0</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="charts-grid" style={{ marginBottom: 20 }}>
        <div className="card chart-col-6">
          <div className="card-header">
            <h2 className="card-title">
              <Globe size={18} color="#1B5E20" />
              Người nước ngoài theo Ký hiệu thị thực
            </h2>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowAllVisaSymbols((prev) => !prev)}
            >
              {showAllVisaSymbols ? 'Chỉ hiện đang có NNN' : 'Xem đủ 26 ký hiệu'}
            </button>
          </div>
          <div className="table-wrap" style={{ maxHeight: 340, overflowY: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Ký hiệu</th>
                  <th>Ý nghĩa</th>
                  <th>Số NNN</th>
                  <th>Cảnh báo</th>
                </tr>
              </thead>
              <tbody>
                {visibleVisaSymbols.length === 0 ? (
                  <tr>
                    <td colSpan={4} style={{ textAlign: 'center', padding: 18, color: '#647868' }}>
                      Chưa có hồ sơ Người nước ngoài gắn ký hiệu thị thực.
                    </td>
                  </tr>
                ) : (
                  visibleVisaSymbols.map((sym) => (
                    <tr
                      key={sym.code}
                      className="clickable-row"
                      onClick={() =>
                        onNavigateResidents({
                          subject_type: 'foreigner',
                          visa_symbol: sym.code,
                          area_id: quickArea,
                        })
                      }
                    >
                      <td>
                        <span className="badge badge-foreigner" style={{ fontWeight: 800 }}>
                          {sym.code}
                        </span>
                      </td>
                      <td style={{ fontSize: 12, color: '#415545', maxWidth: 260 }}>{sym.description}</td>
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>{sym.count}</td>
                      <td>
                        {sym.expired > 0 ? (
                          <span className="badge badge-danger">{sym.expired} quá hạn</span>
                        ) : sym.expiring > 0 ? (
                          <span className="badge badge-warning">{sym.expiring} sắp hết</span>
                        ) : (
                          <span className="badge badge-neutral">0</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card chart-col-6">
          <div className="card-header">
            <h2 className="card-title">
              <Clock size={18} color="#F57F17" />
              Thời hạn Thẻ tạm trú / Thị thực / Miễn thị thực
            </h2>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Loại giấy tờ</th>
                  <th>Tổng NNN</th>
                  <th>Còn hạn</th>
                  <th>Sắp hết (≤30n)</th>
                  <th>Quá hạn</th>
                </tr>
              </thead>
              <tbody>
                {byEntryDocType
                  .filter((d) => d.doc_type !== 'Chưa phân loại' || d.count > 0)
                  .map((doc) => (
                    <tr
                      key={doc.doc_type}
                      className={doc.doc_type !== 'Chưa phân loại' ? 'clickable-row' : ''}
                      onClick={() => {
                        if (doc.doc_type !== 'Chưa phân loại') {
                          onNavigateResidents({
                            subject_type: 'foreigner',
                            entry_doc_type: doc.doc_type,
                            area_id: quickArea,
                          });
                        }
                      }}
                    >
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>{doc.doc_type}</td>
                      <td style={{ fontWeight: 700 }}>{doc.count}</td>
                      <td>
                        <span className="badge badge-valid">{doc.valid}</span>
                      </td>
                      <td>
                        <span className={doc.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                          {doc.expiring}
                        </span>
                      </td>
                      <td>
                        <span className={doc.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                          {doc.expired}
                        </span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <h2 className="card-title">
            <AlertTriangle size={18} color="#F57F17" />
            Cảnh báo hồ sơ sắp hết hạn hoặc quá hạn (Cư trú / Visa / Hộ chiếu) — {alerts.length} hồ sơ
          </h2>
          {alerts.length > 0 ? (
            <button
              type="button"
              className="btn btn-accent btn-sm"
              onClick={() => onNavigateResidents({ validity_status: 'all_alerts', area_id: quickArea })}
            >
              Xem toàn bộ hồ sơ cần xử lý <ArrowRight size={14} />
            </button>
          ) : null}
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Họ và tên</th>
                <th>Đối tượng / Quốc tịch</th>
                <th>CCCD / Hộ chiếu</th>
                <th>Địa bàn / Cơ sở lưu trú</th>
                <th>Mốc hạn gần nhất</th>
                <th>Tình trạng cảnh báo</th>
                <th>Thao tác nhanh</th>
              </tr>
            </thead>
            <tbody>
              {alerts.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#2E7D32' }}>
                    Tất cả hồ sơ trong phạm vi quản lý đều còn hạn hợp lệ.
                  </td>
                </tr>
              ) : (
                alerts.map((r) => (
                  <tr key={r.id} className="clickable-row" onClick={() => onOpenResident(r.id)}>
                    <td>
                      <div style={{ fontWeight: 600, color: '#1B5E20' }}>{r.full_name}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>{r.phone || 'Chưa có SĐT'}</div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          r.subject_type === 'foreigner' ? 'badge-foreigner' : 'badge-vietnamese'
                        }`}
                      >
                        {r.subject_type === 'foreigner'
                          ? `NNN • ${r.nationality}`
                          : `VN • ${r.residence_type}`}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{r.id_number}</div>
                      {r.subject_type === 'foreigner' && (r.visa_symbol || r.entry_doc_type || r.visa_number) ? (
                        <div style={{ fontSize: 11.5, color: '#647868' }}>
                          {r.visa_symbol ? `[${r.visa_symbol}] ` : ''}
                          {r.entry_doc_type || 'Giấy tờ'}: {r.visa_number || '—'}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{r.area}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>
                        {r.household_name || r.address}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{formatDate(r.nearest_expiry_date)}</div>
                      <div style={{ fontSize: 11.5, color: '#647868' }}>{r.nearest_expiry_kind}</div>
                    </td>
                    <td>
                      <span className={getValidityBadgeClass(r.validity_status)}>{r.validity_label}</span>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigateResidents({
                            validity_status: r.validity_status,
                            subject_type: r.subject_type,
                            area_id: String(r.area_id),
                          });
                        }}
                      >
                        Lọc nhóm này
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
