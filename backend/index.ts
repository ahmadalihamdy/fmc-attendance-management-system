import {
  router,
  json,
  error,
  requireAuth,
  requireRole,
  roles,
  db,
  ai,
} from '@appdeploy/sdk';

type Department = {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
};
type Unit = {
  id: string;
  departmentId: string;
  name: string;
  active: boolean;
  createdAt: string;
};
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
  authUserId?: string;
  createdAt: string;
};
type Attendance = {
  id: string;
  staffRecordId: string;
  staffId: string;
  staffName: string;
  email: string;
  departmentId: string;
  unitId: string;
  departmentName: string;
  unitName: string;
  date: string;
  checkIn: string;
  checkOut?: string;
  hours?: number;
  status: string;
  createdAt: string;
};
type Settings = {
  openingTime: string;
  resumptionTime: string;
  closingTime: string;
  graceMinutes: number;
  qrValiditySeconds: number;
};
const now = () => new Date();
const id = () => crypto.randomUUID();
const watParts = (date = now()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value]));
};
const dateKey = () => {
  const p = watParts();
  return p.year + '-' + p.month + '-' + p.day;
};
const timeKey = () => {
  const p = watParts();
  return p.hour + ':' + p.minute + ':' + p.second;
};
const sha = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
};
const readAll = async <T>(table: string, limit = 250) => {
  const page = await db.list<T>(table, { limit, appdeploy_system_id: true });
  return page.items as (T & { __appdeploy_ddb_id?: string })[];
};
const getSettings = async (): Promise<Settings> => {
  const [saved] = await db.get<Settings>('system_settings', ['global']);
  return (
    saved || {
      openingTime: '07:00',
      resumptionTime: '08:00',
      closingTime: '16:00',
      graceMinutes: 15,
      qrValiditySeconds: 30,
    }
  );
};
const isOwner = (ctx: any) =>
  ctx.role?.role === 'owner' || ctx.role?.role === 'admin';

export const handler = router({
  'GET /api/_healthcheck': [
    async () => json({ ok: true, service: 'FMC Attendance Management System' }),
  ],
  'GET /api/me': [
    requireAuth(),
    async ctx => {
      const assignment = await roles.get();
      const email = (ctx.user!.email || '').toLowerCase();
      const staffRows = await readAll<Staff>('staff', 250);
      const profile =
        staffRows.find(
          s =>
            s.email.toLowerCase() === email || s.authUserId === ctx.user!.userId
        ) || null;
      return json({ role: assignment?.role || '', profile });
    },
  ],
  'POST /api/join': [
    requireAuth(),
    async ctx => {
      const body = ctx.body as { code?: string };
      if (!body.code) return error('Invitation code is required.', 400);
      try {
        const assignment = await roles.acceptInvite({ code: body.code });
        return json({ role: assignment?.role || 'staff' });
      } catch {
        return error(
          'This invitation is invalid, expired or does not match your signed-in email.',
          400
        );
      }
    },
  ],
  'GET /api/departments': [
    requireAuth(),
    requireRole('owner'),
    async () => json({ items: await readAll<Department>('departments') }),
  ],
  'POST /api/departments': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const body = ctx.body as { name?: string };
      const name = (body.name || '').trim();
      if (!name) return error('Department name is required.', 400);
      const rows = await readAll<Department>('departments');
      if (rows.some(d => d.name.toLowerCase() === name.toLowerCase()))
        return error('A department with this name already exists.', 409);
      const record = {
        id: id(),
        name,
        active: true,
        createdAt: now().toISOString(),
      };
      const [saved] = await db.tx.add('departments', [record]);
      if (!saved) return error('Could not save department.', 500);
      return json({ item: record }, 201);
    },
  ],
  'PUT /api/departments/:id': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const body = ctx.body as Department;
      const [ok] = await db.tx.update(
        'departments',
        [
          {
            id: ctx.params.id,
            record: { name: body.name, active: body.active },
          },
        ],
        { patch: true }
      );
      return ok
        ? json({ updated: true })
        : error('Department was not found.', 404);
    },
  ],
  'DELETE /api/departments/:id': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const [departments, units, staffRows, attendanceRows] = await Promise.all([
        readAll<Department>('departments'),
        readAll<Unit>('units'),
        readAll<Staff>('staff'),
        readAll<Attendance>('attendance'),
      ]);      const target = departments.find(d => d.id === ctx.params.id);
      if (!target) return error('Department was not found.', 404);
      const hasLinkedRecords =
        units.some(u => u.departmentId === target.id) ||
        staffRows.some(s => s.departmentId === target.id) ||
        attendanceRows.some(a => a.departmentId === target.id);
      if (hasLinkedRecords) {
        return error(
          'This department still has linked units, staff or attendance history. Reassign or remove its linked records before deleting it.',
          409
        );
      }
      if (!target.__appdeploy_ddb_id)
        return error('The department database key could not be verified.', 500);
      const [deleted] = await db.tx.delete('departments', [target.__appdeploy_ddb_id]);
      return deleted
        ? json({ deleted: true, message: 'Department deleted successfully.' })
        : error('Could not delete department.', 500);
    },
  ],
  'GET /api/units': [
    requireAuth(),
    requireRole('owner'),
    async () => json({ items: await readAll<Unit>('units') }),
  ],
  'POST /api/units': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const body = ctx.body as { name?: string; departmentId?: string };
      const name = (body.name || '').trim();
      if (!name || !body.departmentId)
        return error('Unit name and department are required.', 400);
      const departments = await readAll<Department>('departments');
      const parent = departments.find(
        d => d.id === body.departmentId && d.active
      );
      if (!parent) return error('Select an active department.', 400);
      const rows = await readAll<Unit>('units');
      if (
        rows.some(
          u =>
            u.departmentId === body.departmentId &&
            u.name.toLowerCase() === name.toLowerCase()
        )
      )
        return error(
          'This unit already exists in the selected department.',
          409
        );
      const record = {
        id: id(),
        departmentId: body.departmentId,
        name,
        active: true,
        createdAt: now().toISOString(),
      };
      const [saved] = await db.tx.add('units', [record]);
      return saved
        ? json({ item: record }, 201)
        : error('Could not save unit.', 500);
    },
  ],
  'PUT /api/units/:id': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const body = ctx.body as Unit;
      const [ok] = await db.tx.update(
        'units',
        [
          {
            id: ctx.params.id,
            record: { name: body.name, active: body.active },
          },
        ],
        { patch: true }
      );
      return ok ? json({ updated: true }) : error('Unit was not found.', 404);
    },
  ],
  'DELETE /api/units/:id': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const [units, staffRows, attendanceRows] = await Promise.all([
        readAll<Unit>('units'),
        readAll<Staff>('staff'),
        readAll<Attendance>('attendance'),
      ]);
      const target = units.find(u => u.id === ctx.params.id);
      if (!target) return error('Unit was not found.', 404);
      const hasLinkedRecords =
        staffRows.some(s => s.unitId === target.id) ||
        attendanceRows.some(a => a.unitId === target.id);
      if (hasLinkedRecords) {
        return error(
          'This unit is assigned to staff or appears in attendance history. Reassign staff before deleting it; historical attendance is preserved.',
          409
        );
      }
      if (!target.__appdeploy_ddb_id)
        return error('The unit database key could not be verified.', 500);
      const [deleted] = await db.tx.delete('units', [target.__appdeploy_ddb_id]);
      return deleted
        ? json({ deleted: true, message: 'Unit deleted successfully.' })
        : error('Could not delete unit.', 500);
    },
  ],
  'GET /api/staff': [
    requireAuth(),
    requireRole('owner'),
    async () => json({ items: await readAll<Staff>('staff') }),
  ],
  'POST /api/staff': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const b = ctx.body as Partial<Staff>;
      if (
        !b.fullName?.trim() ||
        !b.staffId?.trim() ||
        !b.email?.trim() ||
        !b.departmentId ||
        !b.unitId
      )
        return error(
          'Name, staff ID, email, department and unit are required.',
          400
        );
      const [departments, units, staffRows] = await Promise.all([
        readAll<Department>('departments'),
        readAll<Unit>('units'),
        readAll<Staff>('staff'),
      ]);
      const unit = units.find(
        u => u.id === b.unitId && u.departmentId === b.departmentId && u.active
      );
      if (!departments.some(d => d.id === b.departmentId && d.active) || !unit)
        return error('Select a valid active department and its unit.', 400);
      if (
        staffRows.some(
          s => s.staffId.toLowerCase() === b.staffId!.trim().toLowerCase()
        )
      )
        return error('Staff ID already exists.', 409);
      if (
        staffRows.some(
          s => s.email.toLowerCase() === b.email!.trim().toLowerCase()
        )
      )
        return error('Email address already exists.', 409);
      const record: Staff = {
        id: id(),
        fullName: b.fullName.trim(),
        staffId: b.staffId.trim(),
        email: b.email.trim().toLowerCase(),
        phone: b.phone || '',
        departmentId: b.departmentId,
        unitId: b.unitId,
        designation: b.designation || '',
        active: true,
        createdAt: now().toISOString(),
      };
      const [saved] = await db.tx.add('staff', [record]);
      if (!saved) return error('Could not save staff record.', 500);
      let invitation: { joinUrl?: string; emailed?: boolean } = {};
      try {
        invitation = await roles.invite({
          email: record.email,
          role: 'staff',
          joinPath: '#/join',
        });
      } catch {
        /* Staff record remains available for administrator review. */
      }
      return json(
        {
          item: record,
          invitation: {
            emailed: invitation.emailed || false,
            joinUrl: invitation.joinUrl || null,
          },
        },
        201
      );
    },
  ],
  'PUT /api/staff/:id': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const b = ctx.body as Partial<Staff>;
      const rows = await readAll<Staff>('staff');
      const existing = rows.find(s => s.id === ctx.params.id);
      if (!existing) return error('Staff record was not found.', 404);
      if (
        b.email &&
        rows.some(
          s =>            s.id !== existing.id &&
            s.email.toLowerCase() === b.email!.toLowerCase()
        )
      )
        return error('Email address already exists.', 409);
      if (
        b.staffId &&
        rows.some(
          s =>
            s.id !== existing.id &&
            s.staffId.toLowerCase() === b.staffId!.toLowerCase()
        )
      )
        return error('Staff ID already exists.', 409);
      const [ok] = await db.tx.update(
        'staff',
        [{ id: existing.id, record: { ...b, email: b.email?.toLowerCase() } }],
        { patch: true }
      );
      return ok
        ? json({ updated: true })
        : error('Could not update staff.', 500);
    },
  ],
  'DELETE /api/staff/:id': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const [staffRows, attendanceRows] = await Promise.all([
        readAll<Staff>('staff'),
        readAll<Attendance>('attendance'),
      ]);
      const target = staffRows.find(s => s.id === ctx.params.id);
      if (!target) return error('Staff record was not found.', 404);
      const hasAttendance = attendanceRows.some(
        a => a.staffRecordId === target.id
      );
      if (hasAttendance) {
        const [updated] = await db.tx.update(
          'staff',
          [{ id: target.__appdeploy_ddb_id || target.id, record: { active: false } }],
          { patch: true }
        );
        return updated
          ? json({
              deleted: false,
              archived: true,
              message: 'This staff member has attendance history and was archived (deactivated) to preserve all records.',
            })
          : error('Could not archive staff record.', 500);
      }
      if (!target.__appdeploy_ddb_id)
        return error('The staff database key could not be verified.', 500);
      const [deleted] = await db.tx.delete('staff', [target.__appdeploy_ddb_id]);
      return deleted
        ? json({ deleted: true, message: 'Staff record deleted successfully.' })
        : error('Could not delete staff record.', 500);
    },
  ],
  'GET /api/dashboard': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const date = ctx.query.date || dateKey();
      const departmentId = ctx.query.departmentId || 'all';
      const [staffRows, departments, units, records] = await Promise.all([
        readAll<Staff>('staff'),
        readAll<Department>('departments'),
        readAll<Unit>('units'),
        readAll<Attendance>('attendance'),
      ]);
      const active = staffRows.filter(
        s =>
          s.active &&
          (departmentId === 'all' || s.departmentId === departmentId)
      );
      const dayRecords = records.filter(
        a =>
          a.date === date &&
          (departmentId === 'all' || a.departmentId === departmentId)
      );
      const present = dayRecords.length;
      const late = dayRecords.filter(a => a.status === 'Late').length;
      const pending = dayRecords.filter(a => !a.checkOut).length;
      const summary = {
        totalStaff: staffRows.filter(
          s => departmentId === 'all' || s.departmentId === departmentId
        ).length,
        activeStaff: active.length,
        departments: departments.filter(
          d => d.active && (departmentId === 'all' || d.id === departmentId)
        ).length,
        units: units.filter(
          u =>
            u.active &&
            (departmentId === 'all' || u.departmentId === departmentId)
        ).length,
        present,
        late,
        pending,
        noRecord: Math.max(0, active.length - present),
        rate: active.length ? Math.round((present / active.length) * 100) : 0,
      };
      return json({ summary });
    },
  ],
  'GET /api/attendance': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const date = ctx.query.date || dateKey();
      const departmentId = ctx.query.departmentId || 'all';
      const rows = await readAll<Attendance>('attendance');
      return json({
        items: rows
          .filter(
            a =>
              a.date === date &&
              (departmentId === 'all' || a.departmentId === departmentId)
          )
          .sort((a, b) => b.checkIn.localeCompare(a.checkIn)),
      });
    },
  ],
  'GET /api/my-attendance': [
    requireAuth(),
    requireRole('staff'),
    async ctx => {
      const email = (ctx.user!.email || '').toLowerCase();
      const staffRows = await readAll<Staff>('staff');
      const profile = staffRows.find(
        s =>
          s.email.toLowerCase() === email || s.authUserId === ctx.user!.userId
      );
      if (!profile || !profile.active)
        return error(
          'No active FMC staff profile is linked to this account.',
          403
        );
      const rows = await readAll<Attendance>('attendance');
      return json({
        profile: {
          ...profile,
          departmentName:
            (await readAll<Department>('departments')).find(
              d => d.id === profile.departmentId
            )?.name || '',
          unitName:
            (await readAll<Unit>('units')).find(u => u.id === profile.unitId)
              ?.name || '',
        },
        items: rows
          .filter(a => a.staffRecordId === profile.id)
          .sort((a, b) => b.date.localeCompare(a.date))
          .slice(0, 100),
      });
    },
  ],
  'GET /api/settings': [
    requireAuth(),
    requireRole('owner'),
    async () => json({ settings: await getSettings() }),
  ],
  'PUT /api/settings': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const b = ctx.body as Settings;
      if (
        !b.openingTime ||
        !b.resumptionTime ||
        !b.closingTime ||
        b.graceMinutes < 0 ||
        b.qrValiditySeconds < 10 ||
        b.qrValiditySeconds > 300
      )
        return error(
          'Check the attendance times, grace period and QR validity values.',
          400
        );
      const [ok] = await db.tx.update(
        'system_settings',
        [{ id: 'global', record: b }],
        { patch: true }
      );
      if (!ok) {
        const [saved] = await db.tx.add('system_settings', [
          { id: 'global', ...b },
        ]);
        if (!saved) return error('Unable to save settings.', 500);
      }
      return json({ settings: b });
    },
  ],
  'POST /api/qr/session': [
    requireAuth(),
    requireRole('owner'),
    async () => {
      const settings = await getSettings();
      const token = crypto.randomUUID() + crypto.randomUUID();      const expiresAt = new Date(
        Date.now() + settings.qrValiditySeconds * 1000
      ).toISOString();
      const record = {
        id: id(),
        tokenHash: await sha(token),
        date: dateKey(),
        expiresAt,
        createdAt: now().toISOString(),
        active: true,
      };
      const [saved] = await db.tx.add('qr_sessions', [record]);
      if (!saved) return error('Unable to create QR session.', 500);
      return json({ token, expiresAt });
    },
  ],
  'POST /api/attendance/scan': [
    requireAuth(),
    requireRole('staff'),
    async ctx => {
      const body = ctx.body as { token?: string };
      if (!body.token || body.token.length < 40)
        return error('Scan a valid current FMC attendance QR code.', 400);
      const email = (ctx.user!.email || '').toLowerCase();
      const [staffRows, sessionRows, departments, units, attendanceRows] =
        await Promise.all([
          readAll<Staff>('staff'),
          readAll<any>('qr_sessions'),
          readAll<Department>('departments'),
          readAll<Unit>('units'),
          readAll<Attendance>('attendance'),
        ]);
      const person = staffRows.find(
        s =>
          s.email.toLowerCase() === email || s.authUserId === ctx.user!.userId
      );
      if (!person || !person.active)
        return error('Your staff profile is not active.', 403);
      const hash = await sha(body.token);
      const session = sessionRows.find(
        s =>
          s.tokenHash === hash &&
          s.active &&
          new Date(s.expiresAt).getTime() > Date.now() &&
          s.date === dateKey()
      );
      if (!session)
        return error(
          'This QR code has expired or is invalid. Scan the current display code.',
          400
        );
      const department = departments.find(d => d.id === person.departmentId);
      const unit = units.find(u => u.id === person.unitId);
      if (!department || !unit)
        return error(
          'Your department assignment is incomplete. Contact the IT Unit.',
          400
        );
      const date = dateKey();
      const time = timeKey();
      const existing = attendanceRows.find(
        a => a.staffRecordId === person.id && a.date === date
      );
      if (!existing) {
        const settings = await getSettings();
        if (
          time.slice(0, 5) < settings.openingTime ||
          time.slice(0, 5) > settings.closingTime
        )
          return error('The attendance check-in window is closed.', 400);
        const [hh, mm] = settings.resumptionTime.split(':').map(Number);
        const [ch, cm] = time.split(':').map(Number);
        const late = ch * 60 + cm > hh * 60 + mm + settings.graceMinutes;
        const record: Attendance = {
          id: id(),
          staffRecordId: person.id,
          staffId: person.staffId,
          staffName: person.fullName,
          email: person.email,
          departmentId: person.departmentId,
          unitId: person.unitId,
          departmentName: department.name,
          unitName: unit.name,
          date,
          checkIn: time,
          status: late ? 'Late' : 'Present',
          createdAt: now().toISOString(),
        };
        const [saved] = await db.tx.add('attendance', [record]);
        if (!saved)
          return error(
            'Attendance could not be saved. Please retry once and contact the IT Unit if this persists.',
            500
          );
        return json({
          message: 'Check-in recorded at ' + time + ' WAT.',
          record,
        });
      }
      if (existing.checkOut)
        return error(
          'Your check-out has already been recorded for today.',
          409
        );
      const start = new Date(
        date + 'T' + existing.checkIn + '+01:00'
      ).getTime();
      const end = now().getTime();
      const hours = Math.max(0, Math.round((end - start) / 36000) / 100);
      const [ok] = await db.tx.update(
        'attendance',
        [
          {
            id: existing.id,
            record: { checkOut: time, hours, status: existing.status },
          },
        ],
        { patch: true }
      );
      return ok
        ? json({
            message:
              'Check-out recorded at ' +
              time +
              ' WAT. Hours worked: ' +
              hours.toFixed(2) +
              '.',
            hours,
          })
        : error('Could not save check-out. Please retry.', 500);
    },
  ],
  'POST /api/ai/insights': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const date = (ctx.body as any)?.date || dateKey();
      const departmentId = (ctx.body as any)?.departmentId || 'all';
      const rows = await readAll<Attendance>('attendance');
      const scoped = rows
        .filter(
          a =>
            a.date <= date &&
            (departmentId === 'all' || a.departmentId === departmentId)
        )
        .slice(0, 500);
      const result = await ai.generate({
        system:
          'You are an operational attendance analyst for a hospital. Use only supplied aggregate facts. Do not infer causes, accuse individuals, rank staff, or recommend disciplinary action. State limitations and recommend human review.',
        prompt:
          'Analyse these attendance records for reporting date ' +
          date +
          '. Provide concise patterns and practical operational recommendations. Data: ' +
          JSON.stringify(
            scoped.map(a => ({
              date: a.date,
              department: a.departmentName,
              unit: a.unitName,
              status: a.status,
              checkIn: a.checkIn,
              checkOut: !!a.checkOut,
              hours: a.hours,
            }))
          ),
        maxTokens: 900,
      });
      return json({ text: result.text });
    },
  ],
  'POST /api/ai/report': [
    requireAuth(),
    requireRole('owner'),
    async ctx => {
      const date = (ctx.body as any)?.date || dateKey();
      const departmentId = (ctx.body as any)?.departmentId || 'all';
      const [rows, staffRows] = await Promise.all([
        readAll<Attendance>('attendance'),
        readAll<Staff>('staff'),
      ]);
      const scoped = rows
        .filter(
          a =>
            a.date <= date &&
            (departmentId === 'all' || a.departmentId === departmentId)
        )
        .slice(0, 500);
      const facts = {
        reportDate: date,
        scope: departmentId === 'all' ? 'Hospital-wide' : 'Selected department',
        activeStaffCount: staffRows.filter(
          s =>
            s.active &&
            (departmentId === 'all' || s.departmentId === departmentId)
        ).length,
        attendanceRecords: scoped.length,
        onTime: scoped.filter(a => a.status === 'Present').length,
        late: scoped.filter(a => a.status === 'Late').length,
        pendingCheckouts: scoped.filter(a => !a.checkOut).length,
      };
      const result = await ai.generate({        system:
          'Write a formal, editable management report. Use only the supplied facts; do not invent missing figures or causes. Include executive summary, scope, statistics, trends only when supported, operational concerns, practical recommendations, limitations and conclusion. Mark AI content as requiring management review.',
        prompt:
          'Prepare a management attendance report using these database-derived facts: ' +
          JSON.stringify(facts),
        maxTokens: 1600,
      });
      return json({ text: result.text });
    },
  ],
});
