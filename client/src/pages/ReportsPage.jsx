import React, { useCallback, useEffect, useState } from 'react';
import { Download, Eye, Printer } from 'lucide-react';
import { apiRequest, downloadCsv } from '../api/client.js';
import { ForeignerStayDurationChart } from '../components/Charts.jsx';
import Modal from '../components/Modal.jsx';
import NationalityFilterSelect from '../components/NationalityFilterSelect.jsx';
import UnitEmblem from '../components/UnitEmblem.jsx';
import { SUBJECT_TYPES } from '../utils/constants.js';
import {
  formatDate,
  formatDateTime,
  getEditableAreas,
  getValidityBadgeClass,
  hasPerm,
} from '../utils/format.js';

export default function ReportsPage({ user, areas = [], syncVersion, onOpenResident }) {
  const [areaFilter, setAreaFilter] = useState('ALL');
  const [subjectFilter, setSubjectFilter] = useState('ALL');
  const [nationalityFilter, setNationalityFilter] = useState('ALL');
  const [genderFilter, setGenderFilter] = useState('ALL');
  const [nationalityOptions, setNationalityOptions] = useState({ items: [], total: 0 });
  const [natLoading, setNatLoading] = useState(false);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [exporting, setExporting] = useState(false);

  const [drilldownMeta, setDrilldownMeta] = useState(null);
  const [drilldownItems, setDrilldownItems] = useState([]);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [showAllVisaSymbols, setShowAllVisaSymbols] = useState(false);

  const accessibleAreas = getEditableAreas(user, areas);

  const loadReports = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/reports', {
        params: {
          area_id: areaFilter,
          subject_type: subjectFilter,
          nationality: nationalityFilter,
          gender: genderFilter,
        },
      });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [areaFilter, subjectFilter, nationalityFilter, genderFilter]);

  useEffect(() => {
    loadReports();
  }, [loadReports, syncVersion]);

  useEffect(() => {
    let active = true;
    if (subjectFilter === 'vietnamese') {
      setNationalityOptions({ items: [], total: 0 });
      return undefined;
    }
    setNatLoading(true);
    apiRequest('/residents/nationalities', {
      params: {
        subject_type: subjectFilter === 'ALL' ? 'foreigner' : subjectFilter,
        area_id: areaFilter || 'ALL',
      },
    })
      .then((res) => {
        if (active) setNationalityOptions({ items: res?.items || [], total: res?.total || 0 });
      })
      .catch(() => {
        if (active) setNationalityOptions({ items: [], total: 0 });
      })
      .finally(() => {
        if (active) setNatLoading(false);
      });
    return () => {
      active = false;
    };
  }, [areaFilter, subjectFilter, syncVersion]);

  const handleExport = async () => {
    setExporting(true);
    try {
      await downloadCsv(
        '/reports/export',
        {
          area_id: areaFilter,
          subject_type: subjectFilter,
          nationality: nationalityFilter,
          gender: genderFilter,
        },
        'bao-cao-tong-hop-cu-tru.csv'
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleExportSummary = async (type, filename) => {
    setExporting(true);
    try {
      await downloadCsv(
        '/reports/export',
        {
          area_id: areaFilter,
          subject_type: subjectFilter,
          nationality: nationalityFilter,
          gender: genderFilter,
          type,
        },
        filename
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setExporting(false);
    }
  };

  const openDrilldown = async ({ title, subtitle, queryParams, exportFilename }) => {
    setDrilldownMeta({ title, subtitle, queryParams, exportFilename });
    setDrilldownLoading(true);
    setDrilldownItems([]);
    try {
      const res = await apiRequest('/residents', {
        params: {
          subject_type: 'foreigner',
          area_id: areaFilter,
          nationality: nationalityFilter,
          gender: genderFilter,
          exclude_departed: '1',
          sortBy: 'stay_duration_days',
          sortDir: 'desc',
          limit: 100,
          ...queryParams,
        },
      });
      setDrilldownItems(res.items || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setDrilldownLoading(false);
    }
  };

  const openStayDurationDrilldown = (grp) =>
    openDrilldown({
      title: `Danh sách Người nước ngoài — ${grp.label}`,
      subtitle: `nhóm thời hạn ${grp.label}`,
      queryParams: { stay_duration_group: grp.key },
      exportFilename: `danh-sach-nnn-${grp.key}.csv`,
    });

  const openStay60PlusDrilldown = ({ titleSuffix = 'từ 60 ngày trở lên (≥ 60 ngày)', extraQuery = {} } = {}) =>
    openDrilldown({
      title: `Danh sách Người nước ngoài — ${titleSuffix}`,
      subtitle: titleSuffix,
      queryParams: { stay_60_plus: 'true', min_days: 60, ...extraQuery },
      exportFilename: 'danh-sach-nnn-tu-60-ngay.csv',
    });

  const openVisaSymbolDrilldown = (sym) =>
    openDrilldown({
      title: `Danh sách Người nước ngoài — Ký hiệu ${sym.code === 'CHUA_GAN' ? 'Chưa gắn' : sym.code}`,
      subtitle: `ký hiệu thị thực ${sym.code === 'CHUA_GAN' ? 'Chưa gắn' : sym.code}`,
      queryParams: { visa_symbol: sym.code },
      exportFilename: `danh-sach-nnn-ky-hieu-${sym.code}.csv`,
    });

  const openEntryDocDrilldown = (doc) => {
    if (doc.doc_type === 'Chưa phân loại') return;
    openDrilldown({
      title: `Danh sách Người nước ngoài — ${doc.doc_type}`,
      subtitle: `loại giấy tờ ${doc.doc_type}`,
      queryParams: { entry_doc_type: doc.doc_type },
      exportFilename: `danh-sach-nnn-giay-to.csv`,
    });
  };

  const handleExportDrilldownList = async () => {
    if (!drilldownMeta) return;
    try {
      await downloadCsv(
        '/residents/export',
        {
          subject_type: 'foreigner',
          area_id: areaFilter,
          nationality: nationalityFilter,
          gender: genderFilter,
          exclude_departed: '1',
          ...drilldownMeta.queryParams,
        },
        drilldownMeta.exportFilename
      );
    } catch (err) {
      setError(err.message);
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

          {subjectFilter !== 'vietnamese' ? (
            <NationalityFilterSelect
              value={nationalityFilter}
              onChange={(val) => setNationalityFilter(val)}
              options={nationalityOptions.items}
              totalCount={nationalityOptions.total}
              loading={natLoading}
              minWidth={195}
            />
          ) : null}

          <select
            className="select"
            style={{ width: 135 }}
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value)}
            title="Lọc theo giới tính"
          >
            <option value="ALL">Mọi giới tính</option>
            <option value="Nam">Nam</option>
            <option value="Nữ">Nữ</option>
            <option value="Khác">Khác</option>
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
              <h2 className="card-title">
                3d. Thống kê Người nước ngoài theo 06 Mốc thời hạn cư trú (bấm từng mốc để xem chi tiết)
              </h2>
              {hasPerm(user, 'export') ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm no-print"
                  onClick={() => handleExportSummary('stay_duration', 'thong-ke-6-moc-cu-tru-nnn.csv')}
                  disabled={exporting}
                >
                  <Download size={14} /> Xuất CSV 6 mốc
                </button>
              ) : null}
            </div>
            <div className="card-body">
              <div className="charts-grid" style={{ marginBottom: 0 }}>
                <div className="chart-col-6">
                  <ForeignerStayDurationChart
                    data={data.byForeignerStayDuration || []}
                    onSelectGroup={openStayDurationDrilldown}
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
                          <th>Còn hạn</th>
                          <th>Sắp hết</th>
                          <th>Quá hạn</th>
                          <th className="no-print">Chi tiết</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.byForeignerStayDuration || []).map((row) => (
                          <tr
                            key={row.key}
                            className="clickable-row"
                            onClick={() => openStayDurationDrilldown(row)}
                          >
                            <td style={{ fontWeight: 700, color: '#1B5E20' }}>{row.label}</td>
                            <td style={{ fontWeight: 700 }}>{row.count}</td>
                            <td>{row.percentage}%</td>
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
                            <td className="no-print">
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openStayDurationDrilldown(row);
                                }}
                              >
                                <Eye size={13} /> Xem
                              </button>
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

          <div className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">
                  Phân tích chuyên biệt Người nước ngoài cư trú từ 60 ngày trở lên (≥ 60 ngày)
                </h2>
                <div style={{ fontSize: 12.5, color: '#546858', marginTop: 2 }}>
                  Tổng số: <strong style={{ color: '#c62828' }}>{data.stay60PlusAnalysis?.totalCount || 0}</strong> người nước ngoài (
                  <strong>{data.stay60PlusAnalysis?.percentage || 0}%</strong> trên tổng{' '}
                  <strong>{data.stay60PlusAnalysis?.totalForeigners || 0}</strong> NNN đang cư trú)
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="no-print">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openStay60PlusDrilldown()}
                >
                  <Eye size={14} /> Xem danh sách (≥ 60 ngày)
                </button>
                {hasPerm(user, 'export') ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleExportSummary('stay_60_plus', 'phan-tich-nnn-tu-60-ngay.csv')}
                    disabled={exporting}
                  >
                    <Download size={14} /> Xuất CSV nhóm ≥ 60 ngày
                  </button>
                ) : null}
                <button type="button" className="btn btn-primary btn-sm" onClick={() => window.print()}>
                  <Printer size={14} /> In báo cáo
                </button>
              </div>
            </div>
            <div className="card-body">
              <div className="charts-grid" style={{ marginBottom: 0 }}>
                <div className="chart-col-6">
                  <div style={{ fontWeight: 700, color: '#1B5E20', marginBottom: 8, fontSize: 13.5 }}>
                    Theo Khu vực địa bàn
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Khu vực địa bàn</th>
                          <th>Số NNN</th>
                          <th>Tỷ lệ</th>
                          <th>Còn hạn</th>
                          <th>Sắp hết</th>
                          <th>Quá hạn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.stay60PlusAnalysis?.byArea || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', color: '#647868', padding: 14 }}>
                              Không có dữ liệu ≥ 60 ngày.
                            </td>
                          </tr>
                        ) : (
                          data.stay60PlusAnalysis.byArea.map((row) => (
                            <tr
                              key={row.area_id || row.area}
                              className="clickable-row"
                              onClick={() =>
                                openStay60PlusDrilldown({
                                  titleSuffix: `≥ 60 ngày tại ${row.area}`,
                                  extraQuery: { area_id: row.area_id },
                                })
                              }
                            >
                              <td style={{ fontWeight: 600 }}>{row.area}</td>
                              <td style={{ fontWeight: 700, color: '#c62828' }}>{row.count}</td>
                              <td>{row.percentage}%</td>
                              <td><span className="badge badge-valid">{row.valid}</span></td>
                              <td><span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>{row.expiring}</span></td>
                              <td><span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>{row.expired}</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="chart-col-6">
                  <div style={{ fontWeight: 700, color: '#1B5E20', marginBottom: 8, fontSize: 13.5 }}>
                    Theo Quốc tịch
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Quốc tịch</th>
                          <th>Số NNN</th>
                          <th>Tỷ lệ</th>
                          <th>Còn hạn</th>
                          <th>Sắp hết</th>
                          <th>Quá hạn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.stay60PlusAnalysis?.byNationality || []).length === 0 ? (
                          <tr>
                            <td colSpan={6} style={{ textAlign: 'center', color: '#647868', padding: 14 }}>
                              Không có dữ liệu ≥ 60 ngày.
                            </td>
                          </tr>
                        ) : (
                          data.stay60PlusAnalysis.byNationality.map((row) => (
                            <tr
                              key={row.nationality}
                              className="clickable-row"
                              onClick={() =>
                                openStay60PlusDrilldown({
                                  titleSuffix: `≥ 60 ngày — Quốc tịch ${row.nationality}`,
                                  extraQuery: { nationality: row.nationality },
                                })
                              }
                            >
                              <td style={{ fontWeight: 600 }}>{row.nationality}</td>
                              <td style={{ fontWeight: 700, color: '#c62828' }}>{row.count}</td>
                              <td>{row.percentage}%</td>
                              <td><span className="badge badge-valid">{row.valid}</span></td>
                              <td><span className={row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>{row.expiring}</span></td>
                              <td><span className={row.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>{row.expired}</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="chart-col-6">
                  <div style={{ fontWeight: 700, color: '#1B5E20', marginBottom: 8, fontSize: 13.5 }}>
                    Theo Ký hiệu thị thực
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Ký hiệu</th>
                          <th>Mô tả</th>
                          <th>Số NNN</th>
                          <th>Tỷ lệ</th>
                          <th>Quá/Sắp hết</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.stay60PlusAnalysis?.byVisaSymbol || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', color: '#647868', padding: 14 }}>
                              Không có dữ liệu ≥ 60 ngày.
                            </td>
                          </tr>
                        ) : (
                          data.stay60PlusAnalysis.byVisaSymbol.map((row) => (
                            <tr
                              key={row.code}
                              className="clickable-row"
                              onClick={() =>
                                openStay60PlusDrilldown({
                                  titleSuffix: `≥ 60 ngày — Ký hiệu ${row.code === 'CHUA_GAN' ? 'Chưa gắn' : row.code}`,
                                  extraQuery: { visa_symbol: row.code },
                                })
                              }
                            >
                              <td>
                                <span className="badge badge-foreigner">
                                  {row.code === 'CHUA_GAN' ? 'Chưa gắn' : row.code}
                                </span>
                              </td>
                              <td style={{ fontSize: 12 }}>{row.description}</td>
                              <td style={{ fontWeight: 700, color: '#c62828' }}>{row.count}</td>
                              <td>{row.percentage}%</td>
                              <td>
                                <span className={row.expired + row.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                                  {row.expired + row.expiring}
                                </span>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="chart-col-6">
                  <div style={{ fontWeight: 700, color: '#1B5E20', marginBottom: 8, fontSize: 13.5 }}>
                    Theo Cơ sở lưu trú
                  </div>
                  <div className="table-wrap">
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Cơ sở lưu trú</th>
                          <th>Địa bàn</th>
                          <th>Số NNN</th>
                          <th>Tỷ lệ</th>
                          <th>Còn hạn</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(data.stay60PlusAnalysis?.byAccommodation || []).length === 0 ? (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', color: '#647868', padding: 14 }}>
                              Không có dữ liệu ≥ 60 ngày.
                            </td>
                          </tr>
                        ) : (
                          data.stay60PlusAnalysis.byAccommodation.map((row, idx) => (
                            <tr
                              key={`${row.accommodation_name}-${idx}`}
                              className="clickable-row"
                              onClick={() =>
                                openStay60PlusDrilldown({
                                  titleSuffix: `≥ 60 ngày tại ${row.accommodation_name}`,
                                  extraQuery: row.household_id
                                    ? { household_id: row.household_id }
                                    : { search: row.accommodation_name },
                                })
                              }
                            >
                              <td style={{ fontWeight: 600 }}>{row.accommodation_name}</td>
                              <td style={{ fontSize: 12 }}>{row.area}</td>
                              <td style={{ fontWeight: 700, color: '#c62828' }}>{row.count}</td>
                              <td>{row.percentage}%</td>
                              <td><span className="badge badge-valid">{row.valid}</span></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                3e. Thống kê Người nước ngoài theo Ký hiệu thị thực (bấm ký hiệu để xem danh sách)
              </h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }} className="no-print">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowAllVisaSymbols((prev) => !prev)}
                >
                  {showAllVisaSymbols ? 'Chỉ hiện ký hiệu có NNN' : 'Hiện đủ 26 ký hiệu'}
                </button>
                {hasPerm(user, 'export') ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => handleExportSummary('visa_symbol', 'thong-ke-ky-hieu-thi-thuc.csv')}
                    disabled={exporting}
                  >
                    <Download size={14} /> Xuất CSV ký hiệu
                  </button>
                ) : null}
              </div>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Ký hiệu thị thực</th>
                    <th>Ý nghĩa / Đối tượng cấp</th>
                    <th>Số NNN</th>
                    <th>Tỷ lệ</th>
                    <th>Còn hạn</th>
                    <th>Sắp hết hạn</th>
                    <th>Quá hạn</th>
                    <th className="no-print">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {(showAllVisaSymbols
                    ? data.byVisaSymbol || []
                    : (data.byVisaSymbol || []).filter((s) => s.count > 0)
                  ).length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: 18, color: '#647868' }}>
                        Chưa có dữ liệu ký hiệu thị thực trong phạm vi lọc.
                      </td>
                    </tr>
                  ) : (
                    (showAllVisaSymbols
                      ? data.byVisaSymbol || []
                      : (data.byVisaSymbol || []).filter((s) => s.count > 0)
                    ).map((sym) => (
                      <tr
                        key={sym.code}
                        className="clickable-row"
                        onClick={() => openVisaSymbolDrilldown(sym)}
                      >
                        <td>
                          <span className="badge badge-foreigner" style={{ fontWeight: 800 }}>
                            {sym.code === 'CHUA_GAN' ? 'Chưa gắn' : sym.code}
                          </span>
                        </td>
                        <td style={{ fontSize: 12, color: '#415545', maxWidth: 360 }}>{sym.description}</td>
                        <td style={{ fontWeight: 700 }}>{sym.count}</td>
                        <td>{sym.percentage}%</td>
                        <td>
                          <span className="badge badge-valid">{sym.valid}</span>
                        </td>
                        <td>
                          <span className={sym.expiring > 0 ? 'badge badge-warning' : 'badge badge-neutral'}>
                            {sym.expiring}
                          </span>
                        </td>
                        <td>
                          <span className={sym.expired > 0 ? 'badge badge-danger' : 'badge badge-neutral'}>
                            {sym.expired}
                          </span>
                        </td>
                        <td className="no-print">
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={(e) => {
                              e.stopPropagation();
                              openVisaSymbolDrilldown(sym);
                            }}
                          >
                            <Eye size={13} /> Xem
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h2 className="card-title">
                3f. Thống kê theo Loại &amp; Thời hạn Thẻ tạm trú / Thị thực / Miễn thị thực
              </h2>
              {hasPerm(user, 'export') ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm no-print"
                  onClick={() => handleExportSummary('entry_doc_type', 'thong-ke-loai-giay-to-nnn.csv')}
                  disabled={exporting}
                >
                  <Download size={14} /> Xuất CSV loại giấy tờ
                </button>
              ) : null}
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Loại giấy tờ nhập cảnh / cư trú</th>
                    <th>Số NNN</th>
                    <th>Tỷ lệ</th>
                    <th>Còn hạn</th>
                    <th>Sắp hết hạn (≤30 ngày)</th>
                    <th>Đã quá hạn</th>
                    <th className="no-print">Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {(data.byEntryDocType || [])
                    .filter((d) => d.doc_type !== 'Chưa phân loại' || d.count > 0)
                    .map((doc) => (
                      <tr
                        key={doc.doc_type}
                        className={doc.doc_type !== 'Chưa phân loại' ? 'clickable-row' : ''}
                        onClick={() => openEntryDocDrilldown(doc)}
                      >
                        <td style={{ fontWeight: 700, color: '#1B5E20' }}>{doc.doc_type}</td>
                        <td style={{ fontWeight: 700 }}>{doc.count}</td>
                        <td>{doc.percentage}%</td>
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
                        <td className="no-print">
                          {doc.doc_type !== 'Chưa phân loại' ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={(e) => {
                                e.stopPropagation();
                                openEntryDocDrilldown(doc);
                              }}
                            >
                              <Eye size={13} /> Xem
                            </button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    ))}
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
      {drilldownMeta ? (
        <Modal
          title={drilldownMeta.title}
          onClose={() => setDrilldownMeta(null)}
          maxWidth={960}
          footer={
            <>
              <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
                <Printer size={15} /> In báo cáo
              </button>
              {hasPerm(user, 'export') ? (
                <button type="button" className="btn btn-primary" onClick={handleExportDrilldownList}>
                  <Download size={15} /> Xuất CSV danh sách này
                </button>
              ) : null}
              <button type="button" className="btn btn-secondary" onClick={() => setDrilldownMeta(null)}>
                Đóng
              </button>
            </>
          }
        >
          <div style={{ marginBottom: 12, fontSize: 13, color: '#415545' }}>
            Phạm vi: <strong>{selectedAreaName}</strong> • Tìm thấy{' '}
            <strong>{drilldownItems.length}</strong> hồ sơ Người nước ngoài thuộc{' '}
            <strong>{drilldownMeta.subtitle}</strong>.
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Họ và tên</th>
                  <th>Quốc tịch / Hộ chiếu</th>
                  <th>Ký hiệu &amp; Giấy tờ NNN</th>
                  <th>Địa bàn / Cơ sở</th>
                  <th>Ngày nhập máy / Hạn</th>
                  <th>Số ngày cư trú</th>
                  <th>Tình trạng hạn</th>
                </tr>
              </thead>
              <tbody>
                {drilldownLoading ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                      Đang tải danh sách chi tiết...
                    </td>
                  </tr>
                ) : drilldownItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 24, color: '#647868' }}>
                      Không có hồ sơ Người nước ngoài nào phù hợp.
                    </td>
                  </tr>
                ) : (
                  drilldownItems.map((r) => (
                    <tr
                      key={r.id}
                      className="clickable-row"
                      onClick={() => {
                        setDrilldownMeta(null);
                        if (onOpenResident) onOpenResident(r.id);
                      }}
                    >
                      <td style={{ fontWeight: 700, color: '#1B5E20' }}>{r.full_name}</td>
                      <td>
                        <div>{r.nationality}</div>
                        <div style={{ fontSize: 11.5, color: '#647868' }}>{r.id_number}</div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                          {r.visa_symbol ? (
                            <span className="badge badge-foreigner">{r.visa_symbol}</span>
                          ) : null}
                          <span style={{ fontWeight: 600, fontSize: 12 }}>
                            {r.entry_doc_type || '—'}
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: '#647868', marginTop: 2 }}>
                          {r.visa_number || ''}
                          {r.visa_expiry_date ? ` • Hạn: ${formatDate(r.visa_expiry_date)}` : ''}
                        </div>
                      </td>
                      <td>
                        <div>{r.area}</div>
                        <div style={{ fontSize: 11.5, color: '#647868' }}>
                          {r.household_name || r.address}
                        </div>
                      </td>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12 }}>
                        <div>
                          <strong>Nhập máy:</strong>{' '}
                          {r.system_entry_date ? formatDate(r.system_entry_date) : '—'}
                        </div>
                        <div style={{ color: '#546858' }}>
                          Đến → Hạn: {formatDate(r.registration_date)} →{' '}
                          {r.expiry_date ? formatDate(r.expiry_date) : 'Hiện tại'}
                        </div>
                      </td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, color: '#1B5E20' }}>
                            {r.stay_duration_days} ngày
                          </span>
                          {(r.is_stay_60_plus || Number(r.stay_duration_days) >= 60) ? (
                            <span className="badge badge-danger" style={{ fontSize: 10.5, fontWeight: 700 }}>
                              ≥ 60 ngày
                            </span>
                          ) : null}
                        </div>
                        <div style={{ fontSize: 11, color: '#546858' }}>{r.stay_duration_ymd_label}</div>
                        {r.stay_duration_elapsed_days !== null && r.stay_duration_elapsed_days !== undefined ? (
                          <div style={{ fontSize: 10.5, color: '#2b4731' }}>
                            Đã ở thực tế: {r.stay_duration_elapsed_days} ngày
                          </div>
                        ) : null}
                      </td>
                      <td>
                        <span className={getValidityBadgeClass(r.validity_status)}>{r.validity_label}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
