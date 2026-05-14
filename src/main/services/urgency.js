function parseDateOnly(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysUntil(targetIso, todayIso) {
  const target = parseDateOnly(targetIso);
  const today = parseDateOnly(todayIso);
  const ms = target.getTime() - today.getTime();
  return Math.round(ms / 86_400_000);
}

export function calcUrgency(deadlineIso, todayIso, thresholds) {
  if (!deadlineIso) return 'none';
  const d = daysUntil(deadlineIso, todayIso);
  if (d < 0) return 'overdue';
  if (d <= thresholds.red) return 'red';
  if (d <= thresholds.yellow) return 'yellow';
  if (d <= thresholds.green) return 'green';
  return 'none';
}

export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}
