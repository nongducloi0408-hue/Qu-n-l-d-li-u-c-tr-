import React, { useCallback, useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import UnitEmblem from '../components/UnitEmblem.jsx';
import { SUBJECT_TYPES } from '../utils/constants.js';
import { formatDateTime, getEditableAreas, hasPerm } from '../utils/format.js';

export default function ReportsPage({ user, areas = [], syncVersion }) {
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/reports', {
        params: { area_id: areaFilter, subject_type: subjectFilter },
      });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [areaFilter, subjectFilter]);

  useEffect(() => {
    loadReports();
  }, [loadReports, syncVersion]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsv(
        '/reports/export',
        { area_id: areaFilter, subject_type: subjectFilter },
        'bao-cao-tong-hop-cu-tru.csv'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const selectedAreaName =
    areaFilter === 'ALL'
      ? 'Toàn bộ khu vực địa bàn thuộc quyền'
      : accessibleAreas.find((a) => String(a.id) === areaFilter)?.name || '';

  return (
    <div>
      {/* Đầu đề trang trọng chỉ hiển thị khi In báo cáo */}
      <div className="print-only-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <UnitEmblem size={50} />
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#1B5E20' }}>
              CÔNG AN TỈNH THÁI NGUYÊN
            </div>
            <div style={{ fontSize: 15, fontWeight: 800, color: '#1B5E20', textDecoration: 'underline' }}>
              CÔNG AN PHƯỜNG QUYẾT THẮNG
            </div>
            <div style={{ fontSize: 11.5, color: '#415545', marginTop: 4 }}>
              Hệ thống Quản lý Cư trú — Báo cáo tổng hợp số liệu
            </div>
          </div>
        </div>
        <div style={{ textAlign: 'right', fontSize: 12 }}>
          <div style={{ fontWeight: 700 }}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
          <div style={{ fontWeight: 600 }}>Độc lập - Tự do - Hạnh phúc</div>
          <div style={{ marginTop: 4, color: '#546858', fontSize: 11.5 }}>
            Ngày in: {formatDateTime(new Date().toISOString())}
          </div>
        </div>
      </div>

      <div className="page-header">
        <div>
          <h1 className="page-title">Báo cáo &amp; Tổng hợp đa chiều</h1>
          <p className="page-subtitle">
            Phân tích theo địa bàn, loại hình cư trú, đối tượng Việt Nam / Nước ngoài, quốc tịch, hạn giấy tờ và độ tuổi.
          </p>
        </div>

        <div className="header-actions no-print">
          <select
            className="select"
            style={{ width: 185 }}
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
          >
            <option value="ALL">Tất cả đối tượng</option>
            {SUBJECT_TYPES.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>

          <select
            className="select"
            style={{ width: 200 }}
            value={areaFilter}
            onChange={(e) => setAreaFilter(e.target.value)}
          >
            <option value="ALL">Tất cả địa bàn được giao</option>
            {accessibleAreas.map((a) => (
              <option key={a.id} value={String(a.id)}>
                {a.name}
              </option>
            ))}
          </select>

          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer size={16} /> In báo cáo
          </button>

          {hasPerm(user, 'export') ? (
            <button type="button" className="btn btn-primary" onClick={handleExport} disabled={exporting}>
              <Download size={16} /> {exporting ? 'Đang xuất...' : 'Xuất CSV'}
            </button>
          ) : null}
        </div>
      </div>

      {error ? <div className="alert-box alert-error">{error}</div> : null}

      {loading || !data ? (
        <div className="card card-body">Đang tổng hợp số liệu báo cáo...</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <div className="card card-body" style={{ background: '#f8fbf8' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <strong>Phạm vi thống kê:</strong> {selectedAreaName}
              </div>
              <div>
                <strong>Tổng hộ / cơ sở:</strong> {data.summary.totalHouseholds} •{' '}
                <strong>Hộ có trẻ em ở cùng:</strong> {data.summary.householdsWithChildren || 0} (
                {data.summary.totalChildrenInHouseholds || 0} trẻ em) •{' '}
                <strong>Nhân khẩu có trẻ em ở cùng:</strong> {data.summary.residentsWithChildren || 0} (
                {data.summary.totalChildrenWithResidents || 0} trẻ em) •{' '}
                <strong>Đang quản lý:</strong> {data.summary.totalActiveResidents} (
                {data.summary.totalVietnamese} VN / {data.summary.totalForeigners} NNN) •{' '}
                <strong>Đã chuyển đi:</strong> {data.summary.totalDeparted} •{' '}
                <strong style={{ color: '#F57F17' }}>Cần xử lý hạn:</strong> {data.summary.totalAlerts}
              </div>
              <div style={{ fontSize: 12, color: '#647868' }}>
                Cập nhật lúc: {formatDateTime(data.generatedAt)}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">1. Thống kê theo Khu vực địa bàn</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Khu vực địa bàn</th>
                    <th>Hộ / cơ sở</th>
                    <th>Tổng nhân khẩu</th>
                    <th>Công dân VN</th>
                    <th>Người nước ngoài</th>
                    <th>Thường trú</th>
                    <th>Tạm trú</th>
                    <th>Lưu trú</th>
                    <th>Còn hạn</th>
                    <th>Sắp hết hạn</th>
                    <th>Quá hạn</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byArea.map((row) => (
                    <tr key={row.area_id}>
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.area}</td>
                      <td>{row.households}</td>
                      <td style={{ fontWeight: 700 }}>{row.total}</td>
                      <td>{row.vietnamese}</td>
                      <td>{row.foreigner}</td>
                      <td>{row.permanent}</td>
                      <td>{row.temporary}</td>
                      <td>{row.stay}</td>
                      <td>
                        <span className="badge badge-valid">{row.valid}</span>
                      </td>
                      <td>
                        <span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                          {row.expiring}
                        </span>
                      </td>
                      <td>
                        <span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                          {row.expired}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">1b. Phân loại Hộ / Cơ sở lưu trú &amp; Trẻ em ở cùng</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Loại hình hộ / cơ sở</th>
                    <th>Tổng số hộ / cơ sở</th>
                    <th>Hộ có trẻ em ở cùng</th>
                    <th>Tổng số trẻ em</th>
                    <th>Nhân khẩu đang quản lý</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.byHouseholdType || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: '#647868' }}>
                        Chưa có dữ liệu hộ / cơ sở lưu trú.
                      </td>
                    </tr>
                  ) : (
                    (data.byHouseholdType || []).map((row) => (
                      <tr key={row.type}>
                        <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.type}</td>
                        <td style={{ fontWeight: 700 }}>{row.total}</td>
                        <td>{row.with_children}</td>
                        <td>
                          <span className={row.total_children > 0 ? 'badge badge-valid' : 'badge badge-neutral'}>
                            {row.total_children}
                          </span>
                        </td>
                        <td>{row.residents}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="charts-grid" style={{ marginBottom: 0 }}>
            <div className="card chart-col-6">
              <div className="card-header">
                <h2 className="card-title">2. Phân tích theo Đối tượng (Việt Nam / Nước ngoài)</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Đối tượng</th>
                      <th>Tổng</th>
                      <th>Thường trú</th>
                      <th>Tạm trú</th>
                      <th>Lưu trú</th>
                      <th>Sắp hết hạn</th>
                      <th>Quá hạn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.bySubjectType.map((row) => (
                      <tr key={row.subject_type}>
                        <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.subject_type}</td>
                        <td style={{ fontWeight: 700 }}>{row.total}</td>
                        <td>{row.permanent}</td>
                        <td>{row.temporary}</td>
                        <td>{row.stay}</td>
                        <td>
                          <span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                            {row.expiring}
                          </span>
                        </td>
                        <td>
                          <span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                            {row.expired}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card chart-col-6">
              <div className="card-header">
                <h2 className="card-title">3. Thống kê Người nước ngoài theo Quốc tịch</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Quốc tịch</th>
                      <th>Tổng số</th>
                      <th>Còn hạn</th>
                      <th>Sắp hết hạn</th>
                      <th>Quá hạn</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byNationality.length === 0 ? (
                      <tr>
                        <td colSpan={5} style={{ textAlign: 'center', color: '#647868' }}>
                          Không có dữ liệu người nước ngoài trong phạm vi lọc.
                        </td>
                      </tr>
                    ) : (
                      data.byNationality.map((row) => (
                        <tr key={row.nationality}>
                          <td style={{ fontWeight: 600, color: '#1B5E20' }}>{row.nationality}</td>
                          <td style={{ fontWeight: 700 }}>{row.total}</td>
                          <td>
                            <span className="badge badge-valid">{row.valid}</span>
                          </td>
                          <td>
                            <span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                              {row.expiring}
                            </span>
                          </td>
                          <td>
                            <span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                              {row.expired}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">3b. Thống kê Người nước ngoài theo 04 Diện (Tầng 4) &amp; GPLĐ</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Diện quản lý</th>
                    <th>Tổng NNN</th>
                    <th>Có GPLĐ</th>
                    <th>Miễn GPLĐ</th>
                    <th>Không có GPLĐ</th>
                    <th>Sắp hết hạn</th>
                    <th>Quá hạn</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.byForeignerCategory || []).map((row) => (
                    <tr key={row.code}>
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.title}</td>
                      <td style={{ fontWeight: 700 }}>{row.total}</td>
                      <td>{row.has_wp}</td>
                      <td>{row.exempt_wp}</td>
                      <td>{row.no_wp}</td>
                      <td>
                        <span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                          {row.expiring}
                        </span>
                      </td>
                      <td>
                        <span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                          {row.expired}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">3c. Thống kê Trẻ em ở cùng trong Hồ sơ cư trú theo Quốc tịch</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Quốc tịch trẻ em</th>
                    <th>Tổng số trẻ em ở cùng</th>
                    <th>Số hồ sơ có trẻ em</th>
                    <th>Thuộc Công dân VN</th>
                    <th>Thuộc Người nước ngoài</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.byChildNationality || []).length === 0 ? (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: '#647868' }}>
                        Chưa có dữ liệu trẻ em ở cùng trong hồ sơ cư trú.
                      </td>
                    </tr>
                  ) : (
                    (data.byChildNationality || []).map((row) => (
                      <tr key={row.nationality}>
                        <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.nationality}</td>
                        <td>
                          <span className="badge badge-valid">{row.children_count}</span>
                        </td>
                        <td style={{ fontWeight: 700 }}>{row.parent_residents}</td>
                        <td>{row.vietnamese_parents}</td>
                        <td>{row.foreigner_parents}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">4. Phân tích theo Loại hình cư trú &amp; Tình trạng hạn giấy tờ</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Loại hình cư trú</th>
                    <th>Tổng số</th>
                    <th>Không thời hạn</th>
                    <th>Còn hạn (&gt;30 ngày)</th>
                    <th>Sắp hết hạn (≤30 ngày)</th>
                    <th>Đã quá hạn</th>
                    <th>Đang tạm vắng</th>
                  </tr>
                </thead>
                <tbody>
                  {data.byTypeAndValidity.map((row) => (
                    <tr key={row.residence_type}>
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.residence_type}</td>
                      <td style={{ fontWeight: 700 }}>{row.total}</td>
                      <td>{row.no_expiry}</td>
                      <td>{row.valid}</td>
                      <td>
                        <span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                          {row.expiring}
                        </span>
                      </td>
                      <td>
                        <span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                          {row.expired}
                        </span>
                      </td>
                      <td>{row.absent}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="charts-grid" style={{ marginBottom: 0 }}>
            <div className="card chart-col-6">
              <div className="card-header">
                <h2 className="card-title">5. Cơ cấu Độ tuổi &amp; Giới tính</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Nhóm tuổi</th>
                      <th>Tổng</th>
                      <th>Nam</th>
                      <th>Nữ</th>
                      <th>Tỷ lệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byAgeAndGender.map((g) => (
                      <tr key={g.label}>
                        <td style={{ fontWeight: 600 }}>{g.label}</td>
                        <td style={{ fontWeight: 700 }}>{g.total}</td>
                        <td>{g.male}</td>
                        <td>{g.female}</td>
                        <td>{g.percentage}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="card chart-col-6">
              <div className="card-header">
                <h2 className="card-title">6. Tổng hợp Biến động cư trú đã ghi nhận</h2>
              </div>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Loại biến động</th>
                      <th>Số lượt ghi nhận</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byEventType.map((ev) => (
                      <tr key={ev.event_type}>
                        <td style={{ fontWeight: 600 }}>{ev.event_type}</td>
                        <td style={{ fontWeight: 700, color: '#1B5E20' }}>{ev.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
