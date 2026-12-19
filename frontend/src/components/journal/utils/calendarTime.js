function getNewYorkOffsetMinutes(year, month, day) {
  const probe = new Date(Date.UTC(year, month - 1, day, 12, 0));
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    timeZoneName: 'shortOffset',
  }).formatToParts(probe);
  const tzName = parts.find((p) => p.type === 'timeZoneName')?.value || 'GMT-5';
  const match = tzName.match(/GMT([+-]\d+)(?::(\d+))?/);
  if (!match) return -300;
  const hours = parseInt(match[1], 10);
  const mins = parseInt(match[2] || '0', 10);
  return hours * 60 + (hours < 0 ? -mins : mins);
}

function parseClock24(timeStr) {
  if (!timeStr || timeStr.toLowerCase().trim() === 'all day') return null;
  const ampm = timeStr.match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);
  if (ampm) {
    let h = parseInt(ampm[1], 10) % 12;
    const m = parseInt(ampm[2], 10);
    if (ampm[3].toLowerCase() === 'pm') h += 12;
    return { h, m };
  }
  const h24 = timeStr.match(/^(\d{1,2}):(\d{2})$/);
  if (h24) {
    return { h: parseInt(h24[1], 10), m: parseInt(h24[2], 10) };
  }
  return null;
}

export function getEventTimestamp(event) {
  if (!event?.date) return 0;
  const [year, month, day] = event.date.split('-').map(Number);
  if (!year || !month || !day) return 0;
  const offsetMins = getNewYorkOffsetMinutes(year, month, day);
  const clock = parseClock24(event.time);
  const h = clock ? clock.h : 0;
  const m = clock ? clock.m : 0;
  return Date.UTC(year, month - 1, day, h, m) - offsetMins * 60 * 1000;
}

export function getEventTimeISTandEST(timeStr, dateStr) {
  if (!timeStr || timeStr.toLowerCase().trim() === 'all day') {
    return { ist: 'All Day', est: 'All Day' };
  }
  if (!parseClock24(timeStr)) {
    return { ist: timeStr, est: timeStr };
  }
  try {
    const utcMs = getEventTimestamp({ date: dateStr, time: timeStr });
    if (!utcMs) return { ist: timeStr, est: timeStr };
    const dt = new Date(utcMs);
    const fmt = (timeZone) =>
      dt.toLocaleTimeString('en-US', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
        timeZone,
      });
    return { est: fmt('America/New_York'), ist: fmt('Asia/Kolkata') };
  } catch {
    return { ist: timeStr, est: timeStr };
  }
}
