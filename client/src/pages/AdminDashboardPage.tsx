import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  MessageSquare,
  ShieldCheck,
  Users,
  XCircle,
} from 'lucide-react';
import type { UserFeedback, UserRole, VerificationStatus } from '../types';
import { AppShell } from '../components/layout/AppShell';
import { Badge, Button, Card, Input } from '../components/ui/Primitives';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';

export function AdminDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [adminNote, setAdminNote] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<'REPORTS' | 'FACILITIES' | 'USERS' | 'FEEDBACK'>('REPORTS');

  const adminQuery = useQuery({
    queryKey: ['admin-stats'],
    queryFn: () => api.admin.stats(),
    enabled: user?.role === 'ADMIN',
  });

  if (!user || user.role !== 'ADMIN') {
    return (
      <AppShell
        title="Admin Dashboard"
        subtitle="Role-protected moderation, user management, and analytics."
      >
        <Card className="max-w-lg mx-auto text-center space-y-4 py-10">
          <ShieldCheck className="h-10 w-10 mx-auto text-[#2563EB]" aria-hidden="true" />
          <h2 className="text-xl font-bold">Administrator Access Required</h2>
          <p className="text-sm text-[var(--text-secondary)]">
            Sign in with an administrator account to verify reports, manage facilities, review feedback, and manage users.
          </p>
          <Button onClick={() => navigate('/auth', { state: { from: '/admin' } })}>
            Sign In as Admin
          </Button>
        </Card>
      </AppShell>
    );
  }

  async function moderateReport(id: string, status: VerificationStatus) {
    await api.admin.moderateReport(id, {
      status,
      adminNote: adminNote[id] || undefined,
    });
    void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
  }

  async function moderateFacility(id: string, status: VerificationStatus) {
    await api.admin.moderateFacility(id, { status });
    void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
    void queryClient.invalidateQueries({ queryKey: ['facilities'] });
  }

  async function toggleUserRole(targetId: string, currentRole: UserRole) {
    const nextRole: UserRole = currentRole === 'ADMIN' ? 'USER' : 'ADMIN';
    await api.admin.updateUserRole(targetId, nextRole);
    void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
  }

  async function moderateFeedback(id: string, status: UserFeedback['status']) {
    await api.admin.moderateFeedback(id, {
      status,
      adminNote: adminNote[id] || undefined,
    });
    void queryClient.invalidateQueries({ queryKey: ['admin-stats'] });
  }

  const stats = adminQuery.data?.stats;

  return (
    <AppShell
      title="Admin Moderation & Analytics"
      subtitle="Verify community barrier reports, manage facilities & users, and review user feedback."
    >
      <div className="space-y-6">
        {stats && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Registered Users</span>
                <Users className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold">{stats.registeredUsers}</p>
            </Card>
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Total Reports</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold">{stats.totalReports}</p>
            </Card>
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Verified Reports</span>
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold">{stats.verifiedReports}</p>
            </Card>
            <Card className="space-y-1">
              <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                <span>Unresolved Obstacles</span>
                <XCircle className="h-4 w-4 text-red-600" aria-hidden="true" />
              </div>
              <p className="text-2xl font-extrabold">{stats.unresolvedObstacles}</p>
            </Card>
          </div>
        )}

        {/* Section Tabs */}
        <div className="flex flex-wrap gap-2" role="tablist">
          {(
            [
              { id: 'REPORTS', label: `Obstacle Reports (${adminQuery.data?.reports.length ?? 0})` },
              { id: 'FACILITIES', label: `Facilities (${adminQuery.data?.facilities.length ?? 0})` },
              { id: 'USERS', label: `User Management (${adminQuery.data?.users?.length ?? 0})` },
              { id: 'FEEDBACK', label: `User Feedback (${adminQuery.data?.feedback?.length ?? 0})` },
            ] as const
          ).map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={tab === t.id ? 'primary' : 'outline'}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </Button>
          ))}
        </div>

        <div className="grid lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-4">
            {tab === 'REPORTS' && (
              <Card className="space-y-4">
                <h2 className="text-lg font-bold">Community Reports Moderation</h2>
                <div className="space-y-3">
                  {(adminQuery.data?.reports ?? []).map((rep) => (
                    <div key={rep.id} className="elevated-card rounded-xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <strong className="text-sm">
                            {rep.category.replace(/_/g, ' ')}
                          </strong>
                          <p className="text-xs text-[var(--text-secondary)]">
                            {rep.address || `${rep.latitude.toFixed(4)}, ${rep.longitude.toFixed(4)}`} &bull; Reported by {rep.reporterName}
                          </p>
                        </div>
                        <Badge
                          tone={
                            rep.verificationStatus === 'VERIFIED'
                              ? 'red'
                              : rep.verificationStatus === 'RESOLVED'
                                ? 'green'
                                : rep.verificationStatus === 'PENDING'
                                  ? 'amber'
                                  : 'slate'
                          }
                        >
                          {rep.verificationStatus}
                        </Badge>
                      </div>
                      <p className="text-sm">{rep.description}</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          value={adminNote[rep.id] ?? rep.adminNote ?? ''}
                          onChange={(e) =>
                            setAdminNote((prev) => ({ ...prev, [rep.id]: e.target.value }))
                          }
                          placeholder="Optional admin verification note..."
                          className="flex-1 min-w-[200px]"
                        />
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => moderateReport(rep.id, 'VERIFIED')}
                        >
                          Verify
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => moderateReport(rep.id, 'RESOLVED')}
                        >
                          Resolve
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => moderateReport(rep.id, 'REJECTED')}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {tab === 'FACILITIES' && (
              <Card className="space-y-4">
                <h2 className="text-lg font-bold">Accessibility Facility Management</h2>
                <div className="space-y-3">
                  {(adminQuery.data?.facilities ?? []).map((f) => (
                    <div key={f.id} className="elevated-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold">{f.name}</p>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {f.category.replace(/_/g, ' ')} &bull; {f.address}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge
                          tone={
                            f.verificationStatus === 'VERIFIED'
                              ? 'green'
                              : f.verificationStatus === 'PENDING'
                                ? 'amber'
                                : 'red'
                          }
                        >
                          {f.verificationStatus}
                        </Badge>
                        <Button size="sm" onClick={() => moderateFacility(f.id, 'VERIFIED')}>
                          Verify
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          onClick={() => moderateFacility(f.id, 'REJECTED')}
                        >
                          Reject
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {tab === 'USERS' && (
              <Card className="space-y-4">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <Users className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
                  User Management
                </h2>
                <div className="space-y-3">
                  {(adminQuery.data?.users ?? []).map((u) => (
                    <div key={u.id} className="elevated-card rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold">
                          {u.fullName}{' '}
                          <span className="text-xs font-normal text-[var(--text-secondary)]">
                            ({u.email})
                          </span>
                        </p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {u.preferences.modes.map((m) => (
                            <Badge key={m} tone="slate">
                              {m}
                            </Badge>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={u.role === 'ADMIN' ? 'blue' : 'green'}>
                          {u.role}
                        </Badge>
                        {u.id !== user.id && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => toggleUserRole(u.id, u.role)}
                          >
                            {u.role === 'ADMIN' ? 'Set USER' : 'Set ADMIN'}
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {tab === 'FEEDBACK' && (
              <Card className="space-y-4">
                <h2 className="text-lg font-bold flex items-center gap-2">
                  <MessageSquare className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
                  User Feedback Review
                </h2>
                {(adminQuery.data?.feedback?.length ?? 0) === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">
                    No user feedback submitted yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {(adminQuery.data?.feedback ?? []).map((fb) => (
                      <div key={fb.id} className="elevated-card rounded-xl p-3.5 space-y-2">
                        <div className="flex items-center justify-between">
                          <p className="text-sm font-bold">
                            {fb.authorName} &bull; {fb.category} ({fb.rating}/5 ★)
                          </p>
                          <Badge tone={fb.status === 'RESOLVED' ? 'green' : 'amber'}>
                            {fb.status}
                          </Badge>
                        </div>
                        <p className="text-sm">{fb.message}</p>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => moderateFeedback(fb.id, 'REVIEWED')}
                          >
                            Mark Reviewed
                          </Button>
                          <Button
                            size="sm"
                            onClick={() => moderateFeedback(fb.id, 'RESOLVED')}
                          >
                            Resolve
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            )}
          </div>

          {/* Right Column: Most Reported Areas, Facility Stats, Audit Log */}
          <div className="space-y-5">
            <Card className="space-y-3">
              <h2 className="text-base font-bold">Most Reported Areas</h2>
              <ul className="space-y-2 text-sm">
                {(stats?.mostReportedAreas ?? []).map((area) => (
                  <li
                    key={area.area}
                    className="flex items-center justify-between elevated-card rounded-xl px-3 py-2"
                  >
                    <span className="truncate">{area.area}</span>
                    <Badge tone="amber">{area.count}</Badge>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="space-y-3">
              <h2 className="text-base font-bold">
                Facility Statistics ({stats?.verifiedFacilities ?? 0}/{stats?.totalFacilities ?? 0} Verified)
              </h2>
              <ul className="space-y-2 text-xs">
                {(stats?.facilityByCategory ?? []).map((cat) => (
                  <li key={cat.category} className="flex justify-between">
                    <span>{cat.category.replace(/_/g, ' ')}</span>
                    <strong>{cat.count}</strong>
                  </li>
                ))}
              </ul>
            </Card>

            <Card className="space-y-3">
              <h2 className="text-base font-bold">Recent Admin Activity</h2>
              {(stats?.recentActivity.length ?? 0) === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No moderation actions logged yet.
                </p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {stats!.recentActivity.slice(0, 8).map((act) => (
                    <li key={act.id} className="elevated-card rounded-xl p-2.5">
                      <strong>{act.action}</strong> ({act.targetType})
                      {act.note && <p className="text-[var(--text-secondary)]">{act.note}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
