import React, { useEffect, useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Trash2,
  Eye,
  UserX,
  UserCheck,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  deleteEnrolledBiometrics,
  listAllUsers,
  listEnrolledPeople,
  listUserAttendance,
  updateUserRoleAndStatus,
  upsertUserProfile,
  writeAuditLog,
} from '../services/dataService';
import { downloadCsvReport } from '../services/exportService';
import type { AttendanceRecord, PersonRecord, UserProfile, UserRole } from '../types';
import { useApp } from '../context/AppContext';

interface MergedUserRow {
  uid: string;
  name: string;
  email: string;
  idNumber: string;
  department: string;
  college: string;
  phone: string;
  address: string;
  role: UserRole;
  status: 'active' | 'deactivated';
  enrolled: boolean;
  sampleCount: number;
  personDocId?: string;
  hasUserDoc: boolean;
}

const PAGE_SIZE = 12;

export const UsersView: React.FC = () => {
  const { user, role, globalSearch, confirm, pushToast } = useApp();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [people, setPeople] = useState<PersonRecord[]>([]);

  const [localSearch, setLocalSearch] = useState('');
  const [enrollFilter, setEnrollFilter] = useState<'all' | 'enrolled' | 'unenrolled'>('all');
  const [sortBy, setSortBy] = useState<'name' | 'idNumber' | 'enrolled'>('name');
  const [page, setPage] = useState(1);

  const [selectedUser, setSelectedUser] = useState<MergedUserRow | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<AttendanceRecord[]>([]);
  const [editName, setEditName] = useState('');
  const [editDept, setEditDept] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editPhone, setEditPhone] = useState('');

  const isAdmin = role === 'super_admin' || role === 'admin';
  const isSuperAdmin = role === 'super_admin';

  const loadDirectory = async () => {
    setLoading(true);
    try {
      const [u, p] = await Promise.all([
        listAllUsers().catch(() => []),
        listEnrolledPeople(),
      ]);
      setUsers(u);
      setPeople(p);
    } catch (err) {
      pushToast({
        title: 'Could not load members',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadDirectory();
  }, []);

  const mergedRows = useMemo<MergedUserRow[]>(() => {
    const map = new Map<string, MergedUserRow>();

    for (const u of users) {
      map.set(u.uid, {
        uid: u.uid,
        name: u.name,
        email: u.email,
        idNumber: u.idNumber,
        department: u.department || u.course,
        college: u.college,
        phone: u.phone,
        address: u.address,
        role: u.role,
        status: u.status,
        enrolled: false,
        sampleCount: 0,
        hasUserDoc: true,
      });
    }

    for (const p of people) {
      const key = p.userUid && map.has(p.userUid) ? p.userUid : p.uid;
      const sampleCount = p.descriptors
        ? Array.isArray(p.descriptors)
          ? p.descriptors.length
          : Object.keys(p.descriptors).length
        : p.descriptor
          ? 1
          : 0;

      const existing = map.get(key);
      if (existing) {
        existing.enrolled = sampleCount > 0;
        existing.sampleCount = sampleCount;
        existing.personDocId = p.uid;
        if (!existing.idNumber && p.idNumber) existing.idNumber = p.idNumber;
      } else {
        map.set(key, {
          uid: p.uid,
          name: p.name,
          email: '',
          idNumber: p.idNumber,
          department: p.department || p.course,
          college: p.college,
          phone: p.phone,
          address: p.address,
          role: 'user',
          status: p.active === false ? 'deactivated' : 'active',
          enrolled: sampleCount > 0,
          sampleCount,
          personDocId: p.uid,
          hasUserDoc: false,
        });
      }
    }

    return Array.from(map.values());
  }, [users, people]);

  const filteredRows = useMemo(() => {
    const q = (localSearch || globalSearch).trim().toLowerCase();
    const list = mergedRows.filter((row) => {
      if (enrollFilter === 'enrolled' && !row.enrolled) return false;
      if (enrollFilter === 'unenrolled' && row.enrolled) return false;
      if (
        q &&
        !row.name.toLowerCase().includes(q) &&
        !row.idNumber.toLowerCase().includes(q) &&
        !row.email.toLowerCase().includes(q) &&
        !row.department.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'idNumber') return a.idNumber.localeCompare(b.idNumber);
      if (sortBy === 'enrolled') return Number(b.enrolled) - Number(a.enrolled);
      return a.name.localeCompare(b.name);
    });
    return list;
  }, [mergedRows, localSearch, globalSearch, enrollFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const pagedRows = filteredRows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const openProfileDrawer = async (row: MergedUserRow) => {
    setSelectedUser(row);
    setEditName(row.name);
    setEditDept(row.department);
    setEditCollege(row.college);
    setEditPhone(row.phone);
    const att = await listUserAttendance(row.personDocId || row.uid);
    setSelectedHistory(att.slice(0, 10));
  };

  const handleSaveDetails = async () => {
    if (!user || !selectedUser || !isAdmin) return;
    try {
      await upsertUserProfile(selectedUser.uid, {
        name: editName.trim(),
        course: editDept.trim(),
        department: editDept.trim(),
        college: editCollege.trim(),
        phone: editPhone.trim(),
      });
      await writeAuditLog({
        action: 'MEMBER_UPDATED',
        category: 'user_management',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        targetId: selectedUser.uid,
        targetLabel: editName.trim(),
        details: 'Updated member profile details',
        severity: 'info',
      });
      pushToast({ title: 'Member details saved', variant: 'success' });
      setSelectedUser(null);
      await loadDirectory();
    } catch (err) {
      pushToast({
        title: 'Could not save changes',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleToggleStatus = async (row: MergedUserRow) => {
    if (!user || !isAdmin) return;
    const nextStatus = row.status === 'active' ? 'deactivated' : 'active';
    const ok = await confirm({
      title: `${nextStatus === 'deactivated' ? 'Pause' : 'Activate'} ${row.name}?`,
      description:
        nextStatus === 'deactivated'
          ? 'Paused members will be skipped by the camera scanner until turned back on.'
          : 'Turning this member back on allows camera attendance again.',
      confirmLabel: nextStatus === 'deactivated' ? 'Pause Member' : 'Turn Back On',
      danger: nextStatus === 'deactivated',
    });
    if (!ok) return;

    try {
      await updateUserRoleAndStatus({ uid: row.uid, status: nextStatus });
      await writeAuditLog({
        action: `USER_${nextStatus.toUpperCase()}`,
        category: 'user_management',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        targetId: row.uid,
        targetLabel: row.name,
        details: `Account status changed to ${nextStatus}`,
        severity: 'warning',
      });
      await loadDirectory();
      pushToast({ title: nextStatus === 'active' ? 'Member activated' : 'Member paused', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Could not update status',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleDeleteBiometrics = async (row: MergedUserRow) => {
    if (!user || !isAdmin || !row.personDocId) return;
    const ok = await confirm({
      title: `Remove face data for ${row.name}?`,
      description:
        'This deletes their saved face photos. They will need to add their face again before scanning.',
      confirmLabel: 'Remove Face Data',
      danger: true,
    });
    if (!ok) return;

    try {
      await deleteEnrolledBiometrics(row.personDocId);
      await writeAuditLog({
        action: 'FACE_DATA_DELETED',
        category: 'user_management',
        actorUid: user.uid,
        actorEmail: user.email || 'admin',
        actorRole: role,
        targetId: row.personDocId,
        targetLabel: row.name,
        details: 'Admin removed saved face data',
        severity: 'critical',
      });
      await loadDirectory();
      pushToast({ title: 'Face data removed', variant: 'info' });
    } catch (err) {
      pushToast({
        title: 'Could not remove face data',
        description: err instanceof Error ? err.message : 'Check admin access.',
        variant: 'error',
      });
    }
  };

  const handleRoleChange = async (row: MergedUserRow, nextRole: UserRole) => {
    if (!user || !isSuperAdmin) return;
    try {
      await updateUserRoleAndStatus({ uid: row.uid, role: nextRole });
      await writeAuditLog({
        action: 'ROLE_CHANGED',
        category: 'security',
        actorUid: user.uid,
        actorEmail: user.email || 'super_admin',
        actorRole: role,
        targetId: row.uid,
        targetLabel: row.name,
        details: `Assigned role ${nextRole}`,
        severity: 'warning',
      });
      await loadDirectory();
      pushToast({ title: 'Role updated', variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Could not update role',
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    }
  };

  const handleBulkExport = () => {
    downloadCsvReport(
      'members-list.csv',
      ['Name', 'ID Number', 'Email', 'Department', 'Organization', 'Role', 'Status', 'Face Ready', 'Photos'],
      filteredRows.map((r) => [
        r.name,
        r.idNumber,
        r.email,
        r.department,
        r.college,
        r.role,
        r.status,
        r.enrolled ? 'Yes' : 'No',
        r.sampleCount,
      ]),
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Members</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Search members, check who has added their face, and manage roles.
          </p>
        </div>

        <button
          type="button"
          onClick={handleBulkExport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-[#0D1628] dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <FileSpreadsheet className="h-3.5 w-3.5" />
          Download CSV
        </button>
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1628]">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={localSearch}
            onChange={(e) => {
              setLocalSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name, ID, email, or department..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-8 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={enrollFilter}
            onChange={(e) => {
              setEnrollFilter(e.target.value as 'all' | 'enrolled' | 'unenrolled');
              setPage(1);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
          >
            <option value="all">All Members</option>
            <option value="enrolled">Face Ready</option>
            <option value="unenrolled">Face Needed</option>
          </select>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'name' | 'idNumber' | 'enrolled')}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
          >
            <option value="name">Sort: Name</option>
            <option value="idNumber">Sort: ID Number</option>
            <option value="enrolled">Sort: Face Status</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1628]">
        {loading ? (
          <div className="space-y-2.5 p-5">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-11 animate-pulse rounded bg-slate-100 dark:bg-slate-800/60" />
            ))}
          </div>
        ) : pagedRows.length === 0 ? (
          <p className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No members match your search.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="px-5 py-3.5 font-medium">Member</th>
                  <th className="px-5 py-3.5 font-medium">ID Number</th>
                  <th className="px-5 py-3.5 font-medium">Department</th>
                  <th className="px-5 py-3.5 font-medium">Face Setup</th>
                  <th className="px-5 py-3.5 font-medium">Access</th>
                  <th className="px-5 py-3.5 font-medium">Status</th>
                  <th className="px-5 py-3.5 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pagedRows.map((row) => (
                  <tr key={row.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-3.5">
                      <p className="font-medium">{row.name}</p>
                      {row.email && <p className="text-[11px] text-slate-400">{row.email}</p>}
                    </td>
                    <td className="px-5 py-3.5 font-mono tabular-nums">{row.idNumber || '—'}</td>
                    <td className="px-5 py-3.5">{row.department || '—'}</td>
                    <td className="px-5 py-3.5">
                      {row.enrolled ? (
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                          Face Ready ({row.sampleCount})
                        </span>
                      ) : (
                        <span className="text-slate-400">Pending</span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      {isSuperAdmin && row.hasUserDoc ? (
                        <select
                          value={row.role}
                          onChange={(e) => handleRoleChange(row, e.target.value as UserRole)}
                          className="rounded border border-slate-200 bg-transparent px-2 py-1 text-xs dark:border-slate-700"
                        >
                          <option value="user">Member</option>
                          <option value="operator">Operator</option>
                          <option value="admin">Admin</option>
                          <option value="super_admin">Owner</option>
                        </select>
                      ) : (
                        <span className="capitalize">
                          {row.role === 'super_admin'
                            ? 'Owner'
                            : row.role === 'user'
                              ? 'Member'
                              : row.role}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`font-semibold uppercase ${
                          row.status === 'active'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {row.status === 'active' ? 'Active' : 'Paused'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openProfileDrawer(row)}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                          title="View details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        {isAdmin && row.hasUserDoc && (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(row)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-amber-600 dark:text-slate-400 dark:hover:bg-slate-800"
                            title={row.status === 'active' ? 'Pause member' : 'Turn member back on'}
                          >
                            {row.status === 'active' ? (
                              <UserX className="h-3.5 w-3.5" />
                            ) : (
                              <UserCheck className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        {isAdmin && row.personDocId && (
                          <button
                            type="button"
                            onClick={() => handleDeleteBiometrics(row)}
                            className="rounded p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30"
                            title="Remove saved face photos"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            Showing {pagedRows.length} of {filteredRows.length} members
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => p - 1)}
              className="rounded border border-slate-200 p-1 disabled:opacity-40 dark:border-slate-700"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="font-mono tabular-nums">
              {page} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="rounded border border-slate-200 p-1 disabled:opacity-40 dark:border-slate-700"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Member Details Modal */}
      {selectedUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#0D1628]">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold">{selectedUser.name}</h3>
                <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                  ID: {selectedUser.idNumber || '—'} · Role: {selectedUser.role}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUser(null)}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                Close
              </button>
            </div>

            {isAdmin && (
              <div className="mt-4 space-y-3 border-t border-slate-200 pt-4 dark:border-slate-800">
                <p className="text-xs font-semibold">Edit Details</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Full name"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
                  />
                  <input
                    value={editDept}
                    onChange={(e) => setEditDept(e.target.value)}
                    placeholder="Department"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
                  />
                  <input
                    value={editCollege}
                    onChange={(e) => setEditCollege(e.target.value)}
                    placeholder="Organization"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
                  />
                  <input
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="Phone"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#070D1A]"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleSaveDetails}
                  className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
                >
                  Save Changes
                </button>
              </div>
            )}

            <div className="mt-5 border-t border-slate-200 pt-4 dark:border-slate-800">
              <p className="mb-2 text-xs font-semibold">Recent Attendance</p>
              {selectedHistory.length === 0 ? (
                <p className="text-xs text-slate-400">No attendance marked yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {selectedHistory.map((h) => (
                    <div
                      key={h.id}
                      className="flex items-center justify-between rounded bg-slate-50 px-3 py-2 dark:bg-[#070D1A]"
                    >
                      <span className="font-mono tabular-nums">{h.dateKey}</span>
                      <span>{h.sessionName}</span>
                      <span className="font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                        {h.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
