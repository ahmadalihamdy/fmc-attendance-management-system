import { useEffect, useMemo, useState } from 'react';
import { auth, type AuthUser } from '@appdeploy/client';
import { api } from '@appdeploy/client';
import QRCode from 'qrcode';
import {
  Activity,
  Building2,
  CalendarDays,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  QrCode,
  Settings,
  ShieldCheck,
  Users,
  X,
  AlertTriangle,
  Sparkles,
  Search,
  Plus,
  RefreshCw,
  ClipboardList,
  UserRound,
  Stethoscope,
  Trash2,
} from 'lucide-react';
import './App.css';

type Department = { id: string; name: string; active: boolean };
type Unit = { id: string; departmentId: string; name: string; active: boolean };
type Staff = {
  id: string;
  fullName: string;
  staffId: string;
  email: string;
  phone: string;
  departmentId: string;
  unitId: string;
  designation: string;
  active: boolean;
};
type Attendance = {
  id: string;
  staffId: string;
  staffName: string;
  departmentName: string;
  unitName: string;
  date: string;
  checkIn: string;
  checkOut?: string;
  hours?: number;
  status: string;
};
type Settings = {
  openingTime: string;
  resumptionTime: string;
  closingTime: string;
  graceMinutes: number;
  qrValiditySeconds: number;
};
type Summary = {
  totalStaff: number;
  activeStaff: number;
  departments: number;
  units: number;
  present: number;
  late: number;
  pending: number;
  noRecord: number;
  rate: number;
};
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Lagos',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [role, setRole] = useState('');
  const [profile, setProfile] = useState<any>(null);
  const [page, setPage] = useState('Overview');
  const [mobileNav, setMobileNav] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [attendance, setAttendance] = useState<Attendance[]>([]);
  const [summary, setSummary] = useState<Summary>({
    totalStaff: 0,
    activeStaff: 0,
    departments: 0,
    units: 0,
    present: 0,
    late: 0,
    pending: 0,
    noRecord: 0,
    rate: 0,
  });
  const [settings, setSettings] = useState<Settings>({
    openingTime: '07:00',
    resumptionTime: '08:00',
    closingTime: '16:00',
    graceMinutes: 15,
    qrValiditySeconds: 30,
  });
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [modal, setModal] = useState('');
  const [draft, setDraft] = useState<any>({});
  const [qr, setQr] = useState<{
    token: string;
    expiresAt: string;
    image: string;
  } | null>(null);
  const [insight, setInsight] = useState('');
  const [report, setReport] = useState('');

  useEffect(() => {
    auth
      .getUser()
      .then(async current => {
        setUser(current);
        if (current) {
          const hashQuery = window.location.hash.split('?')[1] || '';
          const inviteCode = new URLSearchParams(hashQuery).get('appdeploy_invite');
          if (inviteCode) {
            try {
              await api.post('/api/join', { code: inviteCode });
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
              setNotice('Your FMC staff access invitation has been accepted.');
            } catch (inviteError: any) {
              setError(inviteError?.response?.data?.error || 'Could not accept the staff invitation.');
            }
          }
          await loadSession(current);
        }
        setBooting(false);
      })
      .catch(() => {
        setError(
          'Unable to restore your secure session. Please reload and try again.'
        );
        setBooting(false);
      });
  }, []);

  async function loadSession(current: AuthUser) {
    try {
      const { data } = await api.get('/api/me');
      setRole(data.role || '');
      setProfile(data.profile || null);
      if (data.role === 'owner' || data.role === 'admin') await loadAdmin();
      else if (data.role === 'staff') await loadStaffHome();
      else
        setNotice(
          'Your account is signed in but has not been assigned an FMC attendance role. Contact the IT Unit.'
        );
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Could not load your account.');
    }
  }

  async function loadAdmin() {
    const [d, u, s, a, st, cfg] = await Promise.all([
      api.get('/api/departments'),
      api.get('/api/units'),
      api.get('/api/staff'),
      api.get('/api/attendance', {
        params: { date: selectedDate, departmentId: selectedDepartment },
      }),
      api.get('/api/dashboard', {
        params: { date: selectedDate, departmentId: selectedDepartment },
      }),
      api.get('/api/settings'),
    ]);
    setDepartments(d.data.items);
    setUnits(u.data.items);
    setStaff(s.data.items);
    setAttendance(a.data.items);
    setSummary(st.data.summary);
    setSettings(cfg.data.settings);
  }

  async function loadStaffHome() {
    const { data } = await api.get('/api/my-attendance');
    setAttendance(data.items || []);
    setProfile(data.profile || null);
  }
  useEffect(() => {
    if (user && (role === 'owner' || role === 'admin'))
      loadAdmin().catch(e =>
        setError(e?.response?.data?.error || 'Unable to refresh dashboard.')
      );
  }, [selectedDate, selectedDepartment]);

  async function signIn() {
    setError('');
    try {
      await auth.signInWithRedirect();
    } catch (e: any) {
      setError(
        e?.message ||
          'Sign-in could not start. Enable browser storage and retry.'
      );
    }
  }
  async function signOut() {
    await auth.signOut();
    setUser(null);
    setRole('');
    setProfile(null);
    setPage('Overview');
  }

  async function saveEntity(kind: string) {
    setBusy(true);
    setError('');
    try {
      if (kind === 'department') await api.post('/api/departments', draft);
      if (kind === 'unit') await api.post('/api/units', draft);
      if (kind === 'staff') await api.post('/api/staff', draft);
      if (kind === 'settings') await api.put('/api/settings', draft);
      setModal('');
      setDraft({});
      setNotice('Changes saved successfully.');
      await loadAdmin();
    } catch (e: any) {
      setError(
        e?.response?.data?.error || 'The operation could not be completed.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleEntity(kind: string, item: any) {
    try {
      await api.put('/api/' + kind + '/' + item.id, {
        ...item,
        active: !item.active,
      });
      await loadAdmin();
      setNotice('Record status updated.');
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Unable to update record.');
    }
  }

  async function deleteEntity(kind: 'departments' | 'units' | 'staff', item: any) {
    const label = kind === 'departments'
      ? 'department'
      : kind === 'units'
        ? 'unit'
        : 'staff record';
    const warning = kind === 'staff'
      ? ' If attendance history exists, the record will be archived instead of permanently deleted.'
      : ' Records linked to this item must be reassigned or removed first. Attendance history will never be deleted.';
    if (!window.confirm('Delete ' + label + ' "' + (item.name || item.fullName) + '"?' + warning)) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.delete('/api/' + kind + '/' + item.id);
      await loadAdmin();
      setNotice(data.message || 'Record deleted successfully.');
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Unable to delete this record.');
    } finally {
      setBusy(false);
    }
  }

  async function makeQr() {
    try {
      const { data } = await api.post('/api/qr/session', {});
      const image = await QRCode.toDataURL(data.token, {
        width: 360,
        margin: 2,
        color: { dark: '#102a43', light: '#ffffff' },
      });
      setQr({ token: data.token, expiresAt: data.expiresAt, image });
    } catch (e: any) {
      setError(
        e?.response?.data?.error || 'Could not generate attendance QR code.'
      );
    }
  }

  useEffect(() => {
    if (page !== 'QR Display' || role !== 'owner') return;
    makeQr();
    const timer = window.setInterval(
      makeQr,
      Math.max(10, settings.qrValiditySeconds) * 1000
    );
    return () => window.clearInterval(timer);
  }, [page, role, settings.qrValiditySeconds]);

  async function scanQr(token: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post('/api/attendance/scan', { token });
      setNotice(data.message);
      await loadStaffHome();
    } catch (e: any) {
      setError(e?.response?.data?.error || 'Attendance could not be recorded.');
    } finally {
      setBusy(false);
    }
  }

  async function runAi(kind: 'insights' | 'report') {
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post('/api/ai/' + kind, {
        date: selectedDate,
        departmentId: selectedDepartment,
      });
      if (kind === 'insights') setInsight(data.text);
      else setReport(data.text);
    } catch (e: any) {
      setError(
        e?.response?.data?.error || 'AI analysis is temporarily unavailable.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function exportReport(format: 'csv' | 'print') {
    const rows = attendance.map(a => [
      a.staffName,
      a.staffId,
      a.departmentName,
      a.unitName,
      a.date,
      a.checkIn,
      a.checkOut || '',
      a.hours ?? '',
      a.status,
    ]);
    if (format === 'csv') {
      const csv = [
        [
          'Staff name',
          'Staff ID',
          'Department',
          'Unit',
          'Date',
          'Check-in',
          'Check-out',
          'Hours',
          'Status',
        ],
        ...rows,
      ]
        .map(r =>
          r
            .map(v => '"' + String(v ?? '').replaceAll('"', '""') + '"')
            .join(',')
        )
        .join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'FMC-attendance-' + selectedDate + '.csv';
      a.click();
      URL.revokeObjectURL(url);
    } else window.print();
  }

  const filteredStaff = useMemo(
    () =>
      staff.filter(
        s =>
          (selectedDepartment === 'all' ||
            s.departmentId === selectedDepartment) &&
          [s.fullName, s.staffId, s.email]
            .join(' ')
            .toLowerCase()
            .includes(search.toLowerCase())
      ),
    [staff, selectedDepartment, search]
  );  const nav = [
    { label: 'Overview', icon: LayoutDashboard },
    { label: 'Departments & Units', icon: Building2 },
    { label: 'Staff Management', icon: Users },
    { label: 'Attendance Records', icon: ClipboardList },
    { label: 'QR Display', icon: QrCode },
    { label: 'Reports & Analytics', icon: ChartNoAxesCombined },
    { label: 'AI Insights', icon: Sparkles },
    { label: 'Settings', icon: Settings },
  ];

  if (booting)
    return (
      <div className="splash">
        <div className="brand-mark">
          <Stethoscope />
        </div>
        <p>Securing your FMC workspace…</p>
      </div>
    );
  if (!user)
    return (
      <main className="login-shell">
        <section className="login-panel">
          <div className="brand-mark">
            <Stethoscope />
          </div>
          <p className="eyebrow">FEDERAL MEDICAL CENTRE · BIRNIN KUDU</p>
          <h1>
            Attendance,
            <br />
            <em>made accountable.</em>
          </h1>
          <p className="login-copy">
            A single, secure attendance platform for every department and unit
            across the Centre.
          </p>
          <div className="login-points">
            <span>
              <ShieldCheck size={17} /> Protected staff records
            </span>
            <span>
              <QrCode size={17} /> Rotating QR attendance
            </span>
            <span>
              <ChartNoAxesCombined size={17} /> Hospital-wide reporting
            </span>
          </div>
          <button className="primary wide" onClick={signIn}>
            Sign in securely <span>→</span>
          </button>
          <small>Access is restricted to authorised FMC accounts.</small>
          {error && <p className="error">{error}</p>}
        </section>
        <aside className="login-art">
          <div className="art-grid"></div>
          <div className="art-content">
            <span className="art-kicker">INFORMATION TECHNOLOGY UNIT</span>
            <div className="orbit">
              <div className="orbit-core">
                <Stethoscope size={42} />
              </div>
              <span className="orbit-dot one"></span>
              <span className="orbit-dot two"></span>
              <span className="orbit-dot three"></span>
            </div>
            <h2>
              One Centre.
              <br />
              One attendance record.
            </h2>
            <p>Reliable records. Clear insights. Better coordination.</p>
            <div className="art-footer">
              FMC BIRNIN KUDU <span>·</span> JIGAWA STATE
            </div>
          </div>
        </aside>
      </main>
    );
  if (!role)
    return (
      <main className="access-shell">
        <ShieldCheck size={42} />
        <h2>Account access pending</h2>
        <p>
          {notice ||
            'Your signed-in account is not yet assigned to an FMC attendance role.'}
        </p>
        <button className="secondary" onClick={signOut}>
          Sign out
        </button>
      </main>
    );

  return (
    <div className="app-shell">
      <aside className={'sidebar ' + (mobileNav ? 'open' : '')}>
        <div className="sidebar-brand">
          <div className="mini-mark">
            <Stethoscope size={18} />
          </div>
          <div>
            <strong>
              FMC <span>BK</span>
            </strong>
            <small>ATTENDANCE SYSTEM</small>
          </div>
          <button className="close-nav" onClick={() => setMobileNav(false)}>
            <X />
          </button>
        </div>
        <div className="nav-caption">WORKSPACE</div>
        <nav>
          {(role === 'staff'
            ? [
                { label: 'My Dashboard', icon: LayoutDashboard },
                { label: 'My Attendance', icon: CalendarDays },
              ]
            : nav
          ).map(item => (
            <button
              key={item.label}
              className={
                'nav-link ' +
                (page === item.label ||
                (page === 'Overview' && item.label === 'My Dashboard')
                  ? 'active'
                  : '')
              }
              onClick={() => {
                setPage(
                  item.label === 'My Dashboard' ? 'Overview' : item.label
                );
                setMobileNav(false);
              }}
            >
              <item.icon size={18} />
              <span>{item.label}</span>
              {item.label === 'QR Display' && <i className="live-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="unit-chip">
            <span className="online-dot"></span>
            <div>
              <strong>IT UNIT</strong>
              <small>FMC Birnin Kudu</small>
            </div>
          </div>
          <button className="nav-link logout" onClick={signOut}>
            <LogOut size={18} /> Sign out
          </button>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="menu-toggle" onClick={() => setMobileNav(true)}>
            <Menu />
          </button>
          <div className="crumb">
            FMC / <strong>{page}</strong>
          </div>
          <div className="top-actions">
            <span className="today">
              <CalendarDays size={15} />
              {selectedDate}
            </span>
            <div className="user-pill">
              <div className="avatar">
                {(user.name || user.email || 'F').slice(0, 1).toUpperCase()}
              </div>
              <div>
                <strong>{user.name || user.email}</strong>
                <small>
                  {role === 'owner' ? 'SUPERADMIN' : role.toUpperCase()}
                </small>
              </div>
              <ChevronDown size={14} />
            </div>
          </div>
        </header>
        <div className="content">
          {notice && (
            <div className="notice">
              <CheckCircle2 size={17} />
              {notice}
              <button onClick={() => setNotice('')}>
                <X size={15} />
              </button>
            </div>
          )}
          {error && (
            <div className="error-banner">
              <AlertTriangle size={17} />
              {error}
              <button onClick={() => setError('')}>
                <X size={15} />
              </button>
            </div>          )}
          {role !== 'staff' && (
            <div className="page-heading">
              <div>
                <p className="eyebrow">FEDERAL MEDICAL CENTRE, BIRNIN KUDU</p>
                <h1>{page}</h1>
                <p className="muted">
                  {page === 'Overview'
                    ? 'A live view of attendance across the Centre.'
                    : 'Manage and review hospital-wide attendance operations.'}
                </p>
              </div>
              <div className="heading-actions">
                <label className="date-control">
                  <CalendarDays size={16} />
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={e => setSelectedDate(e.target.value)}
                  />
                </label>
                <button
                  className="icon-button"
                  onClick={() => loadAdmin()}
                  title="Refresh"
                >
                  <RefreshCw size={17} />
                </button>
              </div>
            </div>
          )}
          {role === 'staff' && (
            <div className="page-heading">
              <div>
                <p className="eyebrow">STAFF WORKSPACE</p>
                <h1>
                  Welcome{user.name ? ', ' + user.name.split(' ')[0] : ''}
                </h1>
                <p className="muted">Your attendance record at a glance.</p>
              </div>
            </div>
          )}

          {(page === 'Overview' || page === 'My Dashboard') &&
            (role === 'staff' ? (
              <>
                <div className="staff-welcome">
                  <div>
                    <span className="eyebrow">YOUR ASSIGNMENT</span>
                    <h2>
                      {profile?.departmentName || 'Department'} <span>/</span>{' '}
                      {profile?.unitName || 'Unit'}
                    </h2>
                    <p>
                      {profile?.designation || 'Staff member'} ·{' '}
                      {profile?.staffId || ''}
                    </p>
                  </div>
                  <div className="staff-icon">
                    <UserRound size={30} />
                  </div>
                </div>
                <section className="section-head">
                  <h3>Recent attendance</h3>
                </section>
                <AttendanceTable items={attendance} />
                <div className="scan-card">
                  <div>
                    <span className="eyebrow">DAILY ATTENDANCE</span>
                    <h2>Check in or check out</h2>
                    <p>
                      Scan the official QR code displayed at the Centre to
                      record your attendance.
                    </p>
                  </div>
                  <QrCode size={54} />
                  <label className="scan-input">
                    QR token
                    <input
                      value={draft.token || ''}
                      onChange={e =>
                        setDraft({ ...draft, token: e.target.value })
                      }
                      placeholder="Enter scanned QR token"
                    />
                  </label>
                  <button
                    className="primary"
                    disabled={busy || !draft.token}
                    onClick={() => scanQr(draft.token)}
                  >
                    Submit attendance
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="filter-row">
                  <label className="select-control">
                    <Building2 size={16} />
                    <select
                      value={selectedDepartment}
                      onChange={e => setSelectedDepartment(e.target.value)}
                    >
                      <option value="all">All departments</option>
                      {departments.map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <span className="updated-label">
                    <span className="online-dot" /> Data from central records
                  </span>
                </div>
                <div className="metric-grid">
                  <Metric
                    label="Registered staff"
                    value={summary.totalStaff}
                    icon={Users}
                    tone="blue"
                  />
                  <Metric
                    label="Present today"
                    value={summary.present}
                    icon={CheckCircle2}
                    tone="green"
                  />
                  <Metric
                    label="Late arrivals"
                    value={summary.late}
                    icon={Clock3}
                    tone="amber"
                  />
                  <Metric
                    label="Pending check-outs"
                    value={summary.pending}
                    icon={Activity}
                    tone="violet"
                  />
                </div>
                <div className="metric-grid secondary-metrics">
                  <Metric
                    label="Active staff"
                    value={summary.activeStaff}
                    icon={ShieldCheck}
                  />
                  <Metric
                    label="Departments"
                    value={summary.departments}
                    icon={Building2}
                  />
                  <Metric
                    label="Units"
                    value={summary.units}
                    icon={Stethoscope}
                  />
                  <Metric
                    label="No record today"
                    value={summary.noRecord}
                    icon={AlertTriangle}
                  />
                </div>
                <div className="overview-grid">
                  <section className="panel attendance-panel">
                    <div className="panel-head">
                      <div>
                        <h3>Attendance activity</h3>
                        <p>Recorded check-ins for {selectedDate}</p>
                      </div>
                      <button
                        className="text-action"
                        onClick={() => setPage('Attendance Records')}
                      >
                        View all →
                      </button>
                    </div>
                    <AttendanceTable items={attendance.slice(0, 7)} />
                  </section>
                  <section className="panel rate-panel">
                    <div className="panel-head">
                      <div>
                        <h3>Attendance rate</h3>
                        <p>Based on active staff records</p>
                      </div>
                    </div>
                    <div
                      className="rate-ring"
                      style={
                        { '--rate': summary.rate + '%' } as React.CSSProperties
                      }
                    >
                      <div>
                        <strong>{summary.rate}%</strong>
                        <small>Attendance</small>
                      </div>
                    </div>
                    <div className="rate-legend">
                      <span>                        <i className="legend-present" />
                        Present: {summary.present}
                      </span>
                      <span>
                        <i className="legend-late" />
                        Late: {summary.late}
                      </span>
                      <span>
                        <i className="legend-missing" />
                        No record: {summary.noRecord}
                      </span>
                    </div>
                    <p className="small-note">
                      Missing records are not treated as confirmed absences.
                      Approved leave and duty schedules require separate
                      validation.
                    </p>
                  </section>
                </div>
              </>
            ))}

          {page === 'Departments & Units' && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Hospital structure</h3>
                  <p>Create and maintain departments and their units.</p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setDraft({ name: '', active: true });
                    setModal('department');
                  }}
                >
                  <Plus size={16} /> Add department
                </button>
              </div>
              <div className="structure-list">
                {departments.map(d => (
                  <div className="structure-card" key={d.id}>
                    <div className="structure-main">
                      <div className="table-icon">
                        <Building2 />
                      </div>
                      <div>
                        <strong>{d.name}</strong>
                        <small>
                          {units.filter(u => u.departmentId === d.id).length}{' '}
                          units
                        </small>
                      </div>
                    </div>
                    <span className={'status ' + (d.active ? 'good' : 'off')}>
                      {d.active ? 'Active' : 'Inactive'}
                    </span>
                    <button
                      className="secondary small-btn"
                      onClick={() => {
                        setDraft({
                          departmentId: d.id,
                          name: '',
                          active: true,
                        });
                        setModal('unit');
                      }}
                    >
                      Add unit
                    </button>
                    <button
                      className="ghost small-btn"
                      onClick={() => toggleEntity('departments', d)}
                    >
                      {d.active ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      className="danger small-btn"
                      disabled={busy}
                      onClick={() => deleteEntity('departments', d)}
                    >
                      <Trash2 size={13} /> Delete
                    </button>
                    <div className="nested-units">
                      {units
                        .filter(u => u.departmentId === d.id)
                        .map(u => (
                          <div key={u.id}>
                            <span>{u.name}</span>
                            <span
                              className={
                                'status ' + (u.active ? 'good' : 'off')
                              }
                            >
                              {u.active ? 'Active' : 'Inactive'}
                            </span>
                            <button
                              className="ghost small-btn"
                              onClick={() => toggleEntity('units', u)}
                            >
                              {u.active ? 'Deactivate' : 'Activate'}
                            </button>
                            <button
                              className="danger small-btn"
                              disabled={busy}
                              onClick={() => deleteEntity('units', u)}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        ))}
                    </div>
                  </div>
                ))}
              </div>
              {departments.length === 0 && (
                <Empty text="No departments have been added yet. Create the hospital structure to get started." />
              )}
            </section>
          )}

          {page === 'Staff Management' && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Staff directory</h3>
                  <p>Register staff and assign their department and unit.</p>
                </div>
                <button
                  className="primary"
                  onClick={() => {
                    setDraft({
                      fullName: '',
                      staffId: '',
                      email: '',
                      phone: '',
                      departmentId: '',
                      unitId: '',
                      designation: '',
                      active: true,
                    });
                    setModal('staff');
                  }}
                >
                  <Plus size={16} /> Register staff
                </button>
              </div>
              <div className="table-tools">
                <label className="search-box">
                  <Search size={16} />
                  <input
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    placeholder="Search name, staff ID or email"
                  />
                </label>
                <span>{filteredStaff.length} staff records</span>
              </div>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>STAFF MEMBER</th>
                      <th>STAFF ID</th>
                      <th>DEPARTMENT / UNIT</th>
                      <th>DESIGNATION</th>
                      <th>STATUS</th>
                      <th>ACTION</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredStaff.map(s => (
                      <tr key={s.id}>
                        <td>
                          <strong>{s.fullName}</strong>
                          <small>{s.email}</small>
                        </td>
                        <td>{s.staffId}</td>
                        <td>
                          {departments.find(d => d.id === s.departmentId)
                            ?.name || '—'}
                          <small>
                            {units.find(u => u.id === s.unitId)?.name || '—'}
                          </small>
                        </td>
                        <td>{s.designation}</td>
                        <td>
                          <span
                            className={'status ' + (s.active ? 'good' : 'off')}
                          >
                            {s.active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <button
                            className="ghost small-btn"
                            onClick={() => toggleEntity('staff', s)}
                          >
                            {s.active ? 'Deactivate' : 'Activate'}
                          </button>                          <button
                            className="danger small-btn"
                            disabled={busy}
                            onClick={() => deleteEntity('staff', s)}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredStaff.length === 0 && (
                  <Empty text="No staff match this search." />
                )}
              </div>
            </section>
          )}

          {page === 'Attendance Records' && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Attendance register</h3>
                  <p>
                    Filter and review recorded check-in and check-out events.
                  </p>
                </div>
                <div className="inline-actions">
                  <button
                    className="secondary"
                    onClick={() => exportReport('csv')}
                  >
                    <Download size={15} /> Export CSV
                  </button>
                  <button
                    className="secondary"
                    onClick={() => exportReport('print')}
                  >
                    Print / PDF
                  </button>
                </div>
              </div>
              <div className="table-tools">
                <label className="select-control">
                  <Building2 size={16} />
                  <select
                    value={selectedDepartment}
                    onChange={e => setSelectedDepartment(e.target.value)}
                  >
                    <option value="all">All departments</option>
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <span>
                  {attendance.length} records · {selectedDate}
                </span>
              </div>
              <AttendanceTable items={attendance} />
            </section>
          )}

          {page === 'QR Display' && (
            <section className="qr-layout">
              <div className="qr-instructions panel">
                <span className="eyebrow">LIVE ATTENDANCE GATEWAY</span>
                <h2>Official attendance QR</h2>
                <p>
                  Display this code at the designated attendance point. It
                  refreshes automatically using a short-lived server-issued
                  token.
                </p>
                <div className="qr-meta">
                  <div>
                    <small>VALIDITY</small>
                    <strong>{settings.qrValiditySeconds} seconds</strong>
                  </div>
                  <div>
                    <small>TIME ZONE</small>
                    <strong>West Africa Time</strong>
                  </div>
                </div>
                <button className="secondary" onClick={makeQr}>
                  <RefreshCw size={16} /> Refresh now
                </button>
                <p className="small-note">
                  Staff must sign in to their own account before submitting a
                  scan. A QR token alone does not identify a staff member.
                </p>
              </div>
              <div className="qr-display panel">
                <div className="qr-topline">
                  <span className="live-dot" /> ROTATING QR SESSION
                </div>
                {qr ? (
                  <>
                    <img src={qr.image} alt="Current attendance QR code" />
                    <strong>Scan to record attendance</strong>
                    <small>
                      Session expires:{' '}
                      {new Date(qr.expiresAt).toLocaleTimeString('en-NG', {
                        timeZone: 'Africa/Lagos',
                      })}{' '}
                      WAT
                    </small>
                  </>
                ) : (
                  <p>Preparing secure QR session…</p>
                )}
              </div>
            </section>
          )}

          {page === 'Reports & Analytics' && (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h3>Attendance reports</h3>
                  <p>
                    Export the currently selected reporting date and department
                    scope.
                  </p>
                </div>
                <div className="inline-actions">
                  <button
                    className="secondary"
                    onClick={() => exportReport('csv')}
                  >
                    <Download size={15} /> Excel-compatible CSV
                  </button>
                  <button
                    className="secondary"
                    onClick={() => exportReport('print')}
                  >
                    Print / PDF
                  </button>
                </div>
              </div>
              <div className="report-summary">
                <div>
                  <small>REPORTING PERIOD</small>
                  <strong>{selectedDate}</strong>
                </div>
                <div>
                  <small>REPORTING SCOPE</small>
                  <strong>
                    {selectedDepartment === 'all'
                      ? 'Hospital-wide'
                      : departments.find(d => d.id === selectedDepartment)
                          ?.name}
                  </strong>
                </div>
                <div>
                  <small>RECORDS INCLUDED</small>
                  <strong>{attendance.length}</strong>
                </div>
              </div>
              <AttendanceTable items={attendance} />
              <p className="small-note">
                CSV can be opened in Excel. Use Print / PDF to save a formatted
                report. Full XLSX and server-generated PDF are not yet enabled.
              </p>
            </section>
          )}

          {page === 'AI Insights' && (
            <div className="ai-grid">
              <section className="panel ai-panel">
                <div className="ai-icon">
                  <Sparkles />
                </div>
                <span className="eyebrow">RESPONSIBLE AI ANALYSIS</span>
                <h2>Understand attendance patterns.</h2>
                <p>
                  Generate observations from real attendance records for the
                  selected date and department. Insights are operational
                  guidance, not disciplinary findings.
                </p>
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => runAi('insights')}
                >
                  {busy ? 'Analysing…' : 'Generate attendance insights'}
                </button>
                {insight && <div className="ai-output">{insight}</div>}
              </section>
              <section className="panel ai-panel">
                <div className="ai-icon">
                  <FileText />
                </div>
                <span className="eyebrow">MANAGEMENT REPORT WRITER</span>
                <h2>Prepare a management draft.</h2>
                <p>
                  Create an editable report with scope, statistics, trends,
                  limitations and practical recommendations.                </p>
                <button
                  className="secondary"
                  disabled={busy}
                  onClick={() => runAi('report')}
                >
                  {busy ? 'Preparing…' : 'Generate management report'}
                </button>
                {report && (
                  <div className="ai-output">
                    <textarea
                      value={report}
                      onChange={e => setReport(e.target.value)}
                      rows={16}
                    />
                    <button
                      className="text-action"
                      onClick={() => navigator.clipboard.writeText(report)}
                    >
                      Copy report
                    </button>
                  </div>
                )}
              </section>
              <p className="small-note span-all">
                AI-generated content must be reviewed and approved by authorised
                management before official use. The system does not infer
                reasons for lateness or make disciplinary recommendations.
              </p>
            </div>
          )}

          {page === 'Settings' && (
            <section className="panel settings-panel">
              <div className="panel-head">
                <div>
                  <h3>Attendance rules</h3>
                  <p>Changes apply to subsequent attendance operations.</p>
                </div>
              </div>
              <div className="settings-grid">
                <Field
                  label="Check-in opening time"
                  type="time"
                  value={settings.openingTime}
                  onChange={v => setSettings({ ...settings, openingTime: v })}
                />
                <Field
                  label="Official resumption time"
                  type="time"
                  value={settings.resumptionTime}
                  onChange={v =>
                    setSettings({ ...settings, resumptionTime: v })
                  }
                />
                <Field
                  label="Closing time"
                  type="time"
                  value={settings.closingTime}
                  onChange={v => setSettings({ ...settings, closingTime: v })}
                />
                <Field
                  label="Grace period (minutes)"
                  type="number"
                  value={String(settings.graceMinutes)}
                  onChange={v =>
                    setSettings({ ...settings, graceMinutes: Number(v) })
                  }
                />
                <Field
                  label="QR validity / rotation (seconds)"
                  type="number"
                  value={String(settings.qrValiditySeconds)}
                  onChange={v =>
                    setSettings({ ...settings, qrValiditySeconds: Number(v) })
                  }
                />
              </div>
              <button
                className="primary"
                onClick={() => saveEntity('settings')}
                disabled={busy}
              >
                Save attendance settings
              </button>
            </section>
          )}
        </div>
        <footer className="app-footer">
          FEDERAL MEDICAL CENTRE, BIRNIN KUDU <span>·</span> INFORMATION
          TECHNOLOGY UNIT
        </footer>
      </main>

      {modal && (
        <div className="modal-backdrop">
          <div className="modal">
            <div className="modal-head">
              <div>
                <span className="eyebrow">FMC ADMINISTRATION</span>
                <h2>
                  {modal === 'department'
                    ? 'Add department'
                    : modal === 'unit'
                      ? 'Add unit'
                      : 'Register staff member'}
                </h2>
              </div>
              <button className="icon-button" onClick={() => setModal('')}>
                <X />
              </button>
            </div>
            {modal === 'department' && (
              <Field
                label="Department name"
                value={draft.name || ''}
                onChange={v => setDraft({ ...draft, name: v })}
              />
            )}
            {modal === 'unit' && (
              <>
                <Field
                  label="Unit name"
                  value={draft.name || ''}
                  onChange={v => setDraft({ ...draft, name: v })}
                />
                <label className="field">
                  <span>Department</span>
                  <select
                    value={draft.departmentId || ''}
                    onChange={e =>
                      setDraft({ ...draft, departmentId: e.target.value })
                    }
                  >
                    {departments.map(d => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            )}
            {modal === 'staff' && (
              <>
                <Field
                  label="Full name"
                  value={draft.fullName || ''}
                  onChange={v => setDraft({ ...draft, fullName: v })}
                />
                <Field
                  label="Staff ID / employee number"
                  value={draft.staffId || ''}
                  onChange={v => setDraft({ ...draft, staffId: v })}
                />
                <Field
                  label="Email address"
                  type="email"
                  value={draft.email || ''}
                  onChange={v => setDraft({ ...draft, email: v })}
                />
                <Field
                  label="Phone number"
                  value={draft.phone || ''}
                  onChange={v => setDraft({ ...draft, phone: v })}
                />
                <label className="field">
                  <span>Department</span>
                  <select
                    value={draft.departmentId || ''}
                    onChange={e =>
                      setDraft({
                        ...draft,
                        departmentId: e.target.value,
                        unitId: '',
                      })
                    }
                  >
                    <option value="">Select department</option>
                    {departments
                      .filter(d => d.active)
                      .map(d => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field">
                  <span>Unit</span>
                  <select
                    disabled={!draft.departmentId}
                    value={draft.unitId || ''}
                    onChange={e =>
                      setDraft({ ...draft, unitId: e.target.value })
                    }
                  >
                    <option value="">Select unit</option>
                    {units
                      .filter(                        u => u.active && u.departmentId === draft.departmentId
                      )
                      .map(u => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                  </select>
                </label>
                <Field
                  label="Designation"
                  value={draft.designation || ''}
                  onChange={v => setDraft({ ...draft, designation: v })}
                />
                <p className="small-note">
                  A staff access invitation will be sent to the registered email
                  where available.
                </p>
              </>
            )}
            <div className="modal-actions">
              <button className="secondary" onClick={() => setModal('')}>
                Cancel
              </button>
              <button
                className="primary"
                disabled={busy}
                onClick={() => saveEntity(modal)}
              >
                {busy ? 'Saving…' : 'Save record'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Metric({ label, value, icon: Icon, tone = '' }: any) {
  return (
    <div className="metric-card">
      <div className={'metric-icon ' + tone}>
        <Icon size={19} />
      </div>
      <div>
        <span>{label}</span>
        <strong>{value.toLocaleString()}</strong>
      </div>
    </div>
  );
}
function AttendanceTable({ items }: { items: Attendance[] }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>STAFF MEMBER</th>
            <th>DEPARTMENT / UNIT</th>
            <th>CHECK-IN</th>
            <th>CHECK-OUT</th>
            <th>HOURS</th>
            <th>STATUS</th>
          </tr>
        </thead>
        <tbody>
          {items.map(a => (
            <tr key={a.id}>
              <td>
                <strong>{a.staffName}</strong>
                <small>{a.staffId}</small>
              </td>
              <td>
                {a.departmentName}
                <small>{a.unitName}</small>
              </td>
              <td>{a.checkIn || '—'}</td>
              <td>{a.checkOut || 'Pending'}</td>
              <td>{a.hours == null ? '—' : a.hours.toFixed(2) + 'h'}</td>
              <td>
                <span
                  className={
                    'status ' +
                    (a.status === 'Late'
                      ? 'warn'
                      : a.status === 'Present'
                        ? 'good'
                        : 'off')
                  }
                >
                  {a.status}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {items.length === 0 && (
        <Empty text="No attendance records found for this reporting scope." />
      )}
    </div>
  );
}
function Empty({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <ClipboardList size={26} />
      <p>{text}</p>
    </div>
  );
}
function Field({
  label,
  value,
  onChange,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </label>
  );
}
export default App;
