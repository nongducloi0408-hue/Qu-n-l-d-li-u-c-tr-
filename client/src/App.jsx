import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './api/client.js';
import { useAuth } from './context/AuthContext.jsx';
import Sidebar from './components/Sidebar.jsx';
import TopBar from './components/TopBar.jsx';
import ResidentDrawer from './components/ResidentDrawer.jsx';
import HouseholdDrawer from './components/HouseholdDrawer.jsx';
import ResidentFormModal from './components/ResidentFormModal.jsx';
import HouseholdFormModal from './components/HouseholdFormModal.jsx';
import AuthPage from './pages/AuthPage.jsx';
import PendingPage from './pages/PendingPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import ResidentsPage from './pages/ResidentsPage.jsx';
import HouseholdsPage from './pages/HouseholdsPage.jsx';
import EventsPage from './pages/EventsPage.jsx';
import ReportsPage from './pages/ReportsPage.jsx';
import ForeignerCategoriesPage from './pages/ForeignerCategoriesPage.jsx';
import ExcelImportPage from './pages/ExcelImportPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import { hasPerm } from './utils/format.js';

const DEFAULT_RESIDENT_FILTERS = {
  search: '',
  subject_type: 'ALL',
  nationality: 'ALL',
  gender: 'ALL',
  household_id: 'ALL',
  foreigner_category: 'ALL',
  visa_symbol: 'ALL',
  entry_doc_type: 'ALL',
  work_permit_status: 'ALL',
  residence_type: 'ALL',
  residence_status: 'ALL',
  area_id: 'ALL',
  validity_status: 'ALL',
  validation_filter: 'ALL',
  stay_duration_group: 'ALL',
  min_days: '',
  stay_60_plus: false,
  has_children: 'ALL',
  child_nationality: '',
  sortBy: 'created_at',
  sortDir: 'desc',
  page: 1,
  limit: 15,
};

export default function App() {
  const { user, loading, logout } = useAuth();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileOpen, setMobileOpen] = useState(false);

  const [residentFilters, setResidentFilters] = useState(DEFAULT_RESIDENT_FILTERS);
  const [foreignerCatFilter, setForeignerCatFilter] = useState('ALL');
  const [foreignerNavFilter, setForeignerNavFilter] = useState({
    category: 'ALL',
    stay_60_plus: false,
    area_id: 'ALL',
    seq: 0,
  });
  const [excelImportSubject, setExcelImportSubject] = useState('');
  const [quickArea, setQuickArea] = useState('ALL');
  const [syncVersion, setSyncVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const [openResidentId, setOpenResidentId] = useState(null);
  const [openHouseholdId, setOpenHouseholdId] = useState(null);
  const [residentFormState, setResidentFormState] = useState(null); // { resident, defaultHousehold, defaultSubjectType }
  const [householdFormState, setHouseholdFormState] = useState(null); // { household }
  const [areas, setAreas] = useState([]);
  const [householdOptions, setHouseholdOptions] = useState([]);
  const [pendingUsersCount, setPendingUsersCount] = useState(0);

  const triggerSync = useCallback(() => {
    setSyncVersion((v) => v + 1);
  }, []);

  const loadAreas = useCallback(async () => {
    if (!user || user.status !== 'active') return;
    try {
      const res = await apiRequest('/areas');
      setAreas(res.items || []);
    } catch {
      // ignore
    }
  }, [user]);

  const loadHouseholdOptions = useCallback(async () => {
    if (!user || user.status !== 'active') return;
    try {
      const res = await apiRequest('/households/all-options');
      setHouseholdOptions(res.items || []);
    } catch {
      // ignore
    }
  }, [user]);

  const loadPendingCount = useCallback(async () => {
    if (!user || user.status !== 'active') return;
    if (!user.isAdmin) return;
    try {
      const res = await apiRequest('/admin/users');
      setPendingUsersCount(res.pendingCount || 0);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    loadAreas();
    loadHouseholdOptions();
    loadPendingCount();
  }, [loadAreas, loadHouseholdOptions, loadPendingCount, syncVersion]);

  // Tự động đồng bộ định kỳ mỗi 20 giây để nhiều người dùng cùng thấy dữ liệu mới
  useEffect(() => {
    if (!user || user.status !== 'active') return undefined;
    const timer = setInterval(() => {
      setSyncVersion((v) => v + 1);
    }, 20000);
    return () => clearInterval(timer);
  }, [user]);

  const handleRefreshAll = () => {
    setRefreshing(true);
    triggerSync();
    setTimeout(() => setRefreshing(false), 350);
  };

  const handleNavigateResidents = (filterPatch = {}) => {
    setResidentFilters({
      ...DEFAULT_RESIDENT_FILTERS,
      ...filterPatch,
      page: 1,
    });
    setActiveTab('residents');
  };

  const handleNavigateForeignerCategories = (target = 'ALL') => {
    if (target && typeof target === 'object') {
      const nextCat = target.category || 'ALL';
      setForeignerCatFilter(nextCat);
      setForeignerNavFilter((prev) => ({
        category: nextCat,
        stay_60_plus: Boolean(target.stay_60_plus),
        area_id: target.area_id || 'ALL',
        seq: prev.seq + 1,
      }));
    } else {
      const nextCat = target || 'ALL';
      setForeignerCatFilter(nextCat);
      setForeignerNavFilter((prev) => ({
        category: nextCat,
        stay_60_plus: false,
        area_id: 'ALL',
        seq: prev.seq + 1,
      }));
    }
    setActiveTab('foreigner_categories');
  };

  const handleOpenExcelImport = (defaultSubject = '') => {
    setExcelImportSubject(defaultSubject);
    setActiveTab('excel_import');
  };

  const handleQuickSearch = (keyword, areaId) => {
    handleNavigateResidents({
      search: keyword,
      area_id: areaId || 'ALL',
    });
  };

  const handleQuickAreaChange = (areaId) => {
    setQuickArea(areaId);
    setResidentFilters((prev) => ({ ...prev, area_id: areaId, page: 1 }));
  };

  if (loading) {
    return (
      <div className="auth-page">
        <div className="card card-body">Đang khởi tạo phiên làm việc...</div>
      </div>
    );
  }

  if (!user) {
    return <AuthPage />;
  }

  if (user.status !== 'active' || !user.role_id) {
    return <PendingPage />;
  }

  const canAdmin = Boolean(user.isAdmin || hasPerm(user, 'manage_areas'));

  return (
    <div className="app-shell">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        onLogout={logout}
        pendingUsersCount={pendingUsersCount}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="main-area">
        <TopBar
          user={user}
          areas={areas}
          onOpenMobile={() => setMobileOpen(true)}
          onQuickSearch={handleQuickSearch}
          quickArea={quickArea}
          onQuickAreaChange={handleQuickAreaChange}
          onRefreshAll={handleRefreshAll}
          refreshing={refreshing}
        />

        <main className="page-content">
          {activeTab === 'dashboard' ? (
            <DashboardPage
              syncVersion={syncVersion}
              quickArea={quickArea}
              onNavigateResidents={handleNavigateResidents}
              onNavigateForeignerCategories={handleNavigateForeignerCategories}
              onNavigateHouseholds={() => setActiveTab('households')}
              onOpenResident={(id) => setOpenResidentId(id)}
            />
          ) : null}

          {activeTab === 'residents' ? (
            <ResidentsPage
              user={user}
              areas={areas}
              households={householdOptions}
              syncVersion={syncVersion}
              filters={residentFilters}
              onFiltersChange={setResidentFilters}
              onOpenResident={(id) => setOpenResidentId(id)}
              onEditResident={(resident) =>
                setResidentFormState({
                  resident,
                  defaultHousehold: null,
                  defaultSubjectType: resident.subject_type,
                })
              }
              onMutated={triggerSync}
              onOpenExcelImport={() => handleOpenExcelImport('')}
              onAddResident={(defaultHh, defaultSubjectType = 'vietnamese') =>
                setResidentFormState({
                  resident: null,
                  defaultHousehold: defaultHh,
                  defaultSubjectType,
                })
              }
            />
          ) : null}

          {activeTab === 'households' ? (
            <HouseholdsPage
              user={user}
              areas={areas}
              syncVersion={syncVersion}
              onOpenHousehold={(id) => setOpenHouseholdId(id)}
              onAddHousehold={() => setHouseholdFormState({ household: null })}
              onOpenExcelImport={() => handleOpenExcelImport('accommodations')}
              onMutated={triggerSync}
            />
          ) : null}

          {activeTab === 'events' ? (
            <EventsPage
              user={user}
              areas={areas}
              syncVersion={syncVersion}
              onOpenResident={(id) => setOpenResidentId(id)}
            />
          ) : null}

          {activeTab === 'foreigner_categories' ? (
            <ForeignerCategoriesPage
              user={user}
              areas={areas}
              households={householdOptions}
              syncVersion={syncVersion}
              initialCategory={foreignerCatFilter}
              initialFilter={foreignerNavFilter}
              onOpenResident={(id) => setOpenResidentId(id)}
              onEditResident={(resident) =>
                setResidentFormState({
                  resident,
                  defaultHousehold: null,
                  defaultSubjectType: resident.subject_type,
                })
              }
              onMutated={triggerSync}
              onOpenExcelImport={() => handleOpenExcelImport('foreigner')}
              onAddForeigner={(catCode) =>
                setResidentFormState({
                  resident: null,
                  defaultHousehold: null,
                  defaultSubjectType: 'foreigner',
                  defaultForeignerCategory: catCode,
                })
              }
            />
          ) : null}

          {activeTab === 'excel_import' ? (
            <ExcelImportPage
              user={user}
              areas={areas}
              defaultImportKind={excelImportSubject}
              onImported={triggerSync}
              onNavigateResidents={() => setActiveTab('residents')}
              onNavigateHouseholds={() => setActiveTab('households')}
              onNavigateAdminAreas={() => setActiveTab('admin')}
            />
          ) : null}

          {activeTab === 'reports' ? (
            <ReportsPage
              user={user}
              areas={areas}
              syncVersion={syncVersion}
              onOpenResident={(id) => setOpenResidentId(id)}
            />
          ) : null}

          {activeTab === 'admin' && canAdmin ? (
            <AdminPage
              user={user}
              syncVersion={syncVersion}
              onUsersChanged={setPendingUsersCount}
              onAreasChanged={triggerSync}
              onOpenExcelImport={() => handleOpenExcelImport('areas')}
            />
          ) : null}
        </main>
      </div>

      {openResidentId ? (
        <ResidentDrawer
          residentId={openResidentId}
          syncVersion={syncVersion}
          user={user}
          onClose={() => setOpenResidentId(null)}
          onEdit={(resident) => {
            setResidentFormState({
              resident,
              defaultHousehold: null,
              defaultSubjectType: resident.subject_type,
            });
          }}
          onOpenHousehold={(hhId) => {
            setOpenResidentId(null);
            setOpenHouseholdId(hhId);
          }}
          onMutated={triggerSync}
        />
      ) : null}

      {openHouseholdId ? (
        <HouseholdDrawer
          householdId={openHouseholdId}
          syncVersion={syncVersion}
          user={user}
          onClose={() => setOpenHouseholdId(null)}
          onEdit={(household) => setHouseholdFormState({ household })}
          onAddMember={(household) =>
            setResidentFormState({
              resident: null,
              defaultHousehold: household,
              defaultSubjectType: 'vietnamese',
            })
          }
          onOpenResident={(resId) => {
            setOpenHouseholdId(null);
            setOpenResidentId(resId);
          }}
          onMutated={triggerSync}
        />
      ) : null}

      {residentFormState ? (
        <ResidentFormModal
          user={user}
          areas={areas}
          resident={residentFormState.resident}
          defaultHousehold={residentFormState.defaultHousehold}
          defaultSubjectType={residentFormState.defaultSubjectType}
          defaultForeignerCategory={residentFormState.defaultForeignerCategory}
          households={householdOptions}
          onClose={() => setResidentFormState(null)}
          onSaved={() => {
            setResidentFormState(null);
            triggerSync();
          }}
        />
      ) : null}

      {householdFormState ? (
        <HouseholdFormModal
          user={user}
          areas={areas}
          household={householdFormState.household}
          onClose={() => setHouseholdFormState(null)}
          onSaved={() => {
            setHouseholdFormState(null);
            triggerSync();
          }}
        />
      ) : null}
    </div>
  );
}
