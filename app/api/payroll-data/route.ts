import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getPortalSession } from '@/lib/portal-auth';
import { normalizePortalSettings } from '@/lib/portal-settings';

export async function GET() {
  const session = await getPortalSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized. Please log in.' }, { status: 401 });
  }
  if (session.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden. Admin access required.' }, { status: 403 });
  }

  const supabase = createAdminClient();

  const [
    { data: employees, error: empError },
    { data: otRequests, error: otError },
    { data: absenceRows },
    { data: memoRows },
    { data: payslipRows },
    { data: portalSettingsRow },
  ] = await Promise.all([
    supabase.from('employees').select('*'),
    supabase.from('overtime_requests').select('*'),
    supabase.from('absence_requests').select('*').eq('status', 'approved'),
    supabase.from('employee_memos').select('*'),
    supabase.from('payslips').select('employee_id, date_range, daily_logs'),
    supabase
      .from('portal_settings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle()
      .then((r) => (r.error ? { data: null } : r)),
  ]);

  if (empError) return NextResponse.json({ error: empError.message }, { status: 500 });
  if (otError) return NextResponse.json({ error: otError.message }, { status: 500 });

  const approvedAbsences = absenceRows || [];
  const suspensions = ((memoRows || []) as Record<string, unknown>[]).filter(
    (m) =>
      Boolean(m.suspension_start_date) ||
      String(m.offense_level || '').toLowerCase().includes('suspension')
  );

  const activeEmployees = ((employees || []) as Record<string, unknown>[]).filter(
    (e) => e.is_active !== false
  );

  return NextResponse.json({
    employees: activeEmployees,
    otRequests,
    approvedAbsences,
    suspensions,
    publishedPayslips: payslipRows || [],
    portalSettings: normalizePortalSettings(
      portalSettingsRow as Record<string, unknown> | null
    ),
  });
}