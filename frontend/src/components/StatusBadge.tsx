const STATUS_STYLES: Record<string, string> = {
  // Application statuses
  draft: 'bg-slate-100 text-slate-700 border-slate-200',
  pending_utility_clearance: 'bg-amber-50 text-amber-800 border-amber-200',
  pending_municipal_review: 'bg-blue-50 text-blue-800 border-blue-200',
  corrections_requested: 'bg-orange-50 text-orange-800 border-orange-200',
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  in_progress: 'bg-sky-50 text-sky-800 border-sky-200',
  discrepancy_flagged: 'bg-red-50 text-red-800 border-red-200',
  restoration_submitted: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  restoration_verified: 'bg-teal-50 text-teal-800 border-teal-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  closed: 'bg-slate-100 text-slate-700 border-slate-300',
  rejected: 'bg-rose-50 text-rose-800 border-rose-200',

  // Clearances
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  cleared: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cleared_with_conditions: 'bg-teal-50 text-teal-800 border-teal-200',
  additional_info_requested: 'bg-orange-50 text-orange-800 border-orange-200',
  site_inspection_requested: 'bg-purple-50 text-purple-800 border-purple-200',

  // Utility verification confidence
  verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  unverified: 'bg-amber-50 text-amber-800 border-amber-200',
  unknown: 'bg-slate-100 text-slate-700 border-slate-300',

  // Discrepancies & Severity
  open_for_review: 'bg-red-50 text-red-800 border-red-200',
  inspector_assigned: 'bg-blue-50 text-blue-800 border-blue-200',
  inspected: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  resolved_with_amendment: 'bg-teal-50 text-teal-800 border-teal-200',
  penalty_recommended: 'bg-rose-50 text-rose-800 border-rose-200',
  dismissed: 'bg-slate-100 text-slate-600 border-slate-200',

  high: 'bg-red-50 text-red-800 border-red-200',
  critical: 'bg-red-100 text-red-900 border-red-300',
  medium: 'bg-amber-50 text-amber-800 border-amber-200',
  moderate: 'bg-amber-50 text-amber-800 border-amber-200',
  low: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  urgent: 'bg-red-100 text-red-900 border-red-300',
  normal: 'bg-slate-100 text-slate-700 border-slate-200',

  // Complaints & Inspections
  submitted: 'bg-amber-50 text-amber-800 border-amber-200',
  under_review: 'bg-blue-50 text-blue-800 border-blue-200',
  resolved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  assigned: 'bg-blue-50 text-blue-800 border-blue-200',
  compliant: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  restoration_passed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  minor_deviation: 'bg-amber-50 text-amber-800 border-amber-200',
  major_deviation: 'bg-red-50 text-red-800 border-red-200',
  restoration_failed: 'bg-red-50 text-red-800 border-red-200',

  // Phases
  planned: 'bg-blue-50 text-blue-800 border-blue-200',
  active: 'bg-amber-50 text-amber-800 border-amber-200',
}

export function formatLabel(value: string): string {
  return value
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const cls = STATUS_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200'
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium border whitespace-nowrap ${cls}`}>
      {label || formatLabel(status)}
    </span>
  )
}
