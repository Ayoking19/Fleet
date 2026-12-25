import React, { useEffect, useState } from 'react';
import {
  Building2,
  CalendarClock,
  CheckCircle2,
  Lock,
  Mail,
  MapPin,
  Phone,
  Save,
  ShieldCheck,
  Truck,
  UserCheck,
  UserCircle2,
} from 'lucide-react';
import { api, formatDateTime } from '../lib/api.ts';
import type { ProfileData } from '../types.ts';

interface Props {
  onToast: (msg: string, tone?: 'info' | 'success' | 'error') => void;
  onProfileUpdated?: (name: string) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'FT';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const ProfilePanel: React.FC<Props> = ({ onToast, onProfileUpdated }) => {
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Admin-editable fields
  const [name, setName] = useState('');
  const [staffId, setStaffId] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [department, setDepartment] = useState('');
  const [region, setRegion] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const data = await api<ProfileData>('/api/profile');
      setProfile(data);
      setName(data.name || '');
      setStaffId(data.staffId || '');
      setJobTitle(data.jobTitle || '');
      setDepartment(data.department || '');
      setRegion(data.region || '');
      setPhone(data.phone || '');
      setEmail(data.email || '');
      setEmergencyContact(data.emergencyContact || '');
    } catch (err: any) {
      onToast(err.message || 'Could not load profile.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const handleSaveAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile?.canEditFull) return;
    if (!name.trim()) {
      onToast('Full name is required.', 'error');
      return;
    }
    if (newPassword) {
      if (newPassword.length < 8) {
        onToast('New password must be at least 8 characters.', 'error');
        return;
      }
      if (!profile.isPrimary && !currentPassword) {
        onToast('Enter your current password to set a new one.', 'error');
        return;
      }
    }
    setSaving(true);
    try {
      const res = await api<{ ok: boolean; name: string }>('/api/profile', {
        method: 'PUT',
        body: {
          name: name.trim(),
          staffId: staffId.trim(),
          jobTitle: jobTitle.trim(),
          department: department.trim(),
          region: region.trim(),
          phone: phone.trim(),
          email: email.trim(),
          ...(newPassword && !profile.isPrimary ? { currentPassword, newPassword } : {}),
        },
      });
      setCurrentPassword('');
      setNewPassword('');
      onToast('Your administrator profile has been updated.', 'success');
      if (onProfileUpdated) onProfileUpdated(res.name);
      load();
    } catch (err: any) {
      onToast(err.message || 'Could not save profile changes.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSelfService = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || profile.canEditFull) return;

    const isDriver = profile.role === 'driver';
    if (isDriver) {
      if (newPin.trim()) {
        if (!currentPin.trim()) {
          onToast('Enter your current PIN to set a new one.', 'error');
          return;
        }
        if (!/^\d{4,12}$/.test(newPin.trim())) {
          onToast('New Driver PIN must be 4 to 12 digits.', 'error');
          return;
        }
      }
    } else if (newPassword) {
      if (!currentPassword) {
        onToast('Enter your current password to set a new one.', 'error');
        return;
      }
      if (newPassword.length < 8) {
        onToast('New password must be at least 8 characters.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      const body: Record<string, string> = {
        phone: phone.trim(),
        email: email.trim(),
      };
      if (isDriver) {
        body.emergencyContact = emergencyContact.trim();
        if (newPin.trim()) {
          body.currentPin = currentPin.trim();
          body.newPin = newPin.trim();
        }
      } else if (newPassword) {
        body.currentPassword = currentPassword;
        body.newPassword = newPassword;
      }

      const res = await api<{ ok: boolean; changedPassword?: boolean; changedPin?: boolean }>('/api/profile', {
        method: 'PUT',
        body,
      });

      setCurrentPassword('');
      setNewPassword('');
      setCurrentPin('');
      setNewPin('');

      if (res.changedPin) {
        onToast('Contact details and Driver PIN updated.', 'success');
      } else if (res.changedPassword) {
        onToast('Contact details and password updated.', 'success');
      } else {
        onToast('Your contact details have been updated.', 'success');
      }
      load();
    } catch (err: any) {
      onToast(err.message || 'Could not update your details.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3 animate-pulse">
        <div className="h-28 rounded-2xl border border-[#e2e8f0] bg-white" />
        <div className="h-56 rounded-2xl border border-[#e2e8f0] bg-white" />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="rounded-2xl border border-dashed border-[#cbd5e1] bg-white p-8 text-center text-xs text-[#526072]">
        Unable to load your profile right now.
      </div>
    );
  }

  const isFullAdmin = Boolean(profile.canEditFull);
  const roleLabel =
    profile.role === 'admin'
      ? profile.isPrimary
        ? 'Primary Administrator'
        : 'Administrator'
      : profile.role === 'driver'
        ? 'Driver'
        : 'Company Official';

  const badgeLabel = isFullAdmin
    ? 'Editable by you'
    : profile.role === 'driver'
      ? 'Contact & PIN editable'
      : 'Contact & Password editable';

  const FieldRow: React.FC<{ icon: React.ReactNode; label: string; value?: string | number | null }> = ({
    icon,
    label,
    value,
  }) => (
    <div className="flex items-start gap-2.5 rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-3">
      <div className="mt-0.5 text-[#526072] shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748b]">{label}</p>
        <p className="mt-0.5 text-xs font-semibold text-[#0f2238] break-words">
          {value !== null && value !== undefined && String(value).trim() !== '' ? String(value) : 'Not set'}
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Header identity card */}
      <section className="rounded-2xl border border-[#e2e8f0] bg-[#0f2238] p-4 sm:p-5 text-white">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#f57c1f] text-lg font-bold tracking-tight text-white shadow-sm">
              {getInitials(profile.name)}
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold truncate">{profile.name}</h3>
              <p className="text-xs text-slate-300 truncate">
                {roleLabel}
                {profile.jobTitle ? ` · ${profile.jobTitle}` : ''}
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-300">
                {profile.staffId && (
                  <span className="font-mono-num text-white">ID: {profile.staffId}</span>
                )}
                {profile.username && (
                  <span className="font-mono-num">@{profile.username}</span>
                )}
                {profile.plate && (
                  <span className="font-mono-num text-white">Plate: {profile.plate}</span>
                )}
              </div>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f]/20 px-3 py-1.5 text-[11px] font-semibold text-[#fdba74]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>{badgeLabel}</span>
          </div>
        </div>
      </section>

      {/* Administrator full editable form */}
      {isFullAdmin ? (
        <form
          onSubmit={handleSaveAdmin}
          className="rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-4 text-xs"
        >
          <div className="border-b border-[#e2e8f0] pb-2.5">
            <h4 className="text-sm font-bold text-[#0f2238]">Administrator Profile Details</h4>
            <p className="mt-0.5 text-[11px] text-[#526072]">
              Keep your contact details and Staff ID up to date.
              {profile.isPrimary
                ? ' Primary admin username ("admin") and password are protected by server settings.'
                : ' You can sign in using your username or Staff ID.'}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 font-medium text-[#0f2238]">
              Full Name
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>
            <label className="block space-y-1 font-medium text-[#0f2238]">
              Staff ID
              <input
                value={staffId}
                onChange={(e) => setStaffId(e.target.value)}
                placeholder="e.g. ADM-0001"
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 font-mono-num text-xs text-[#0f2238]"
              />
            </label>
            <label className="block space-y-1 font-medium text-[#0f2238]">
              Job Title
              <input
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                placeholder="e.g. Fleet Administrator"
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>
            <label className="block space-y-1 font-medium text-[#0f2238]">
              Department
              <input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>
            <label className="block space-y-1 font-medium text-[#0f2238]">
              Region / Location
              <input
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>
            <label className="block space-y-1 font-medium text-[#0f2238]">
              Phone Number
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+234…"
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>
            <label className="block space-y-1 font-medium text-[#0f2238] sm:col-span-2">
              Email Address
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
              />
            </label>
            {!profile.isPrimary ? (
              <>
                <label className="block space-y-1 font-medium text-[#0f2238]">
                  Current Password
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Required to change password"
                    autoComplete="current-password"
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  />
                </label>
                <label className="block space-y-1 font-medium text-[#0f2238]">
                  New Password (optional)
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="8+ characters"
                    autoComplete="new-password"
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  />
                </label>
              </>
            ) : (
              <div className="sm:col-span-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] text-amber-900">
                <span className="font-semibold">Primary Administrator Password:</span> Controlled by the{' '}
                <code className="rounded bg-amber-100 px-1 py-0.5 font-mono-num">ADMIN_PASSWORD</code> environment
                variable on the server.
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e8f0] pt-3">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#64748b]">
              <span>Last login: {profile.lastLoginAt ? formatDateTime(profile.lastLoginAt) : 'Just now'}</span>
              <span>
                Policy:{' '}
                {profile.policyAcceptedAt ? (
                  <span className="font-semibold text-[#15803d]">Accepted</span>
                ) : (
                  <span className="font-semibold text-[#b45309]">Pending</span>
                )}
              </span>
            </div>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-60 min-h-[40px] cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              <span>{saving ? 'Saving…' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      ) : (
        /* Scoped self-service for Officials (contact + password) and Drivers (contact + emergency + PIN) */
        <div className="space-y-4">
          <form
            onSubmit={handleSaveSelfService}
            className="rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-4 text-xs"
          >
            <div className="border-b border-[#e2e8f0] pb-2.5">
              <h4 className="text-sm font-bold text-[#0f2238]">
                {profile.role === 'driver' ? 'Your Contact Info & Driver PIN' : 'Your Contact Info & Password'}
              </h4>
              <p className="mt-0.5 text-[11px] text-[#526072]">
                {profile.role === 'driver'
                  ? 'You can update your contact details and change your Driver PIN below (enter your current PIN to change it).'
                  : 'You can update your contact details and change your password below (enter your current password to change it).'}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 font-medium text-[#0f2238]">
                Phone Number
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+234…"
                  className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                />
              </label>
              <label className="block space-y-1 font-medium text-[#0f2238]">
                Email Address
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                />
              </label>
              {profile.role === 'driver' && (
                <label className="block space-y-1 font-medium text-[#0f2238] sm:col-span-2">
                  Emergency Contact
                  <input
                    value={emergencyContact}
                    onChange={(e) => setEmergencyContact(e.target.value)}
                    placeholder="Name & phone number"
                    className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                  />
                </label>
              )}
            </div>

            <div className="border-t border-[#eef2f6] pt-3 space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[#526072]">
                {profile.role === 'driver' ? 'Change Driver PIN (optional)' : 'Change Password (optional)'}
              </p>
              {profile.role === 'driver' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1 font-medium text-[#0f2238]">
                    Current PIN
                    <input
                      type="password"
                      inputMode="numeric"
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value)}
                      placeholder="Enter current PIN"
                      autoComplete="off"
                      className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 font-mono-num text-xs text-[#0f2238]"
                    />
                  </label>
                  <label className="block space-y-1 font-medium text-[#0f2238]">
                    New PIN (4–12 digits)
                    <input
                      type="password"
                      inputMode="numeric"
                      value={newPin}
                      onChange={(e) => setNewPin(e.target.value)}
                      placeholder="Enter new PIN"
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 font-mono-num text-xs text-[#0f2238]"
                    />
                  </label>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1 font-medium text-[#0f2238]">
                    Current Password
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      placeholder="Enter current password"
                      autoComplete="current-password"
                      className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                    />
                  </label>
                  <label className="block space-y-1 font-medium text-[#0f2238]">
                    New Password (8+ chars)
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      autoComplete="new-password"
                      className="w-full rounded-lg border border-[#cbd5e1] bg-white px-3 py-2 text-xs text-[#0f2238]"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex justify-end border-t border-[#e2e8f0] pt-3">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#f57c1f] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#de6c15] disabled:opacity-60 min-h-[40px] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Saving…' : 'Save Updates'}</span>
              </button>
            </div>
          </form>

          {/* Locked company & compliance records */}
          <section className="rounded-2xl border border-[#e2e8f0] bg-white p-4 sm:p-5 space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-[#334155]">
              <Lock className="h-4 w-4 text-[#0f2238] shrink-0 mt-0.5" />
              <p>
                Work, role, and compliance details below are managed by your Fleet Administrator. Contact an
                Administrator if any of them need correcting.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <FieldRow icon={<UserCircle2 className="h-4 w-4" />} label="Full Name" value={profile.name} />
              <FieldRow icon={<UserCheck className="h-4 w-4" />} label="Staff ID" value={profile.staffId} />
              {profile.username && (
                <FieldRow icon={<ShieldCheck className="h-4 w-4" />} label="Username" value={profile.username} />
              )}
              {profile.jobTitle && (
                <FieldRow icon={<Building2 className="h-4 w-4" />} label="Job Title" value={profile.jobTitle} />
              )}
              <FieldRow icon={<Building2 className="h-4 w-4" />} label="Department" value={profile.department} />
              <FieldRow icon={<MapPin className="h-4 w-4" />} label="Region" value={profile.region} />

              {profile.role === 'user' && (
                <>
                  <FieldRow icon={<UserCheck className="h-4 w-4" />} label="Staff Category" value={profile.userCategory} />
                  <FieldRow icon={<ShieldCheck className="h-4 w-4" />} label="System Role" value={profile.enterpriseRole} />
                </>
              )}

              {profile.role === 'driver' && (
                <>
                  <FieldRow
                    icon={<Truck className="h-4 w-4" />}
                    label="Assigned Vehicle"
                    value={profile.plate ? `${profile.plate} ${profile.vehicleName || ''}`.trim() : 'Unassigned'}
                  />
                  <FieldRow icon={<UserCheck className="h-4 w-4" />} label="Employment Type" value={profile.employment} />
                  <FieldRow
                    icon={<ShieldCheck className="h-4 w-4" />}
                    label="Driver Licence"
                    value={
                      profile.licenceNumber
                        ? `${profile.licenceNumber} (Class ${profile.licenceCategory || 'B'})`
                        : 'Not recorded'
                    }
                  />
                  <FieldRow
                    icon={<CalendarClock className="h-4 w-4" />}
                    label="Licence Expiry"
                    value={profile.licenceExpiry}
                  />
                  <FieldRow icon={<MapPin className="h-4 w-4" />} label="Home Address" value={profile.address} />
                </>
              )}

              <FieldRow
                icon={<CalendarClock className="h-4 w-4" />}
                label="Last Login"
                value={profile.lastLoginAt ? formatDateTime(profile.lastLoginAt) : 'Not recorded'}
              />
              <FieldRow
                icon={<CheckCircle2 className="h-4 w-4" />}
                label="Vehicle Policy"
                value={profile.policyAcceptedAt ? `Accepted ${formatDateTime(profile.policyAcceptedAt)}` : 'Not yet accepted'}
              />
            </div>

            {profile.role === 'driver' && profile.punctualityScore !== null && profile.punctualityScore !== undefined && (
              <div className="border-t border-[#e2e8f0] pt-3">
                <p className="mb-2 text-xs font-bold text-[#0f2238]">Performance Scores</p>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {[
                    ['Punctuality', profile.punctualityScore],
                    ['Fuel Efficiency', profile.fuelEfficiencyScore],
                    ['Conduct', profile.conductScore],
                  ].map(([label, score]) => (
                    <div key={label as string} className="rounded-xl border border-[#e2e8f0] bg-[#f8fafc] p-2.5">
                      <p className="font-mono-num text-base font-bold text-[#0f2238]">{score ?? '—'}%</p>
                      <p className="mt-0.5 text-[10.5px] text-[#526072]">{label}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
