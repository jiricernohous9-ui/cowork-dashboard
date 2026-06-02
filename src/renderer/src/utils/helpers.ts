export function escapeHtml(s: string) {
  if (!s) return '';
  return s.replace(/[&<>'"]/g, 
    tag => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      "'": '&#39;',
      '"': '&quot;'
    }[tag] || tag)
  );
}

export function daysUntil(iso: string, todayIso: string) {
  if (!iso || !todayIso) return 0;
  const isoDate = iso.length > 10 ? iso : iso + 'T12:00:00';
  const d1 = new Date(todayIso + 'T12:00:00');
  const d2 = new Date(isoDate);
  return Math.round((d2.getTime() - d1.getTime()) / 86400000);
}

export function formatDeadline(deadline: string, today: string) {
  if (!deadline) return '';
  const d = daysUntil(deadline, today);
  if (d === 0) return 'Dnes';
  if (d === 1) return 'Zítra';
  if (d === -1) return 'Včera';
  const parts = deadline.slice(0, 10).split('-');
  let timeStr = '';
  if (deadline.length > 10) {
    timeStr = ' ' + deadline.slice(11, 16);
  }
  return `${parts[2]}. ${parts[1]}.${timeStr}`;
}

export function fmtDate(iso: string) {
  if (!iso) return '';
  const parts = iso.slice(0,10).split('-');
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}
