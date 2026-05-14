export const DEFAULT_CONFIG = {
  areas: [
    { key: 'RWTH',     label: '🎓 RWTH',      color: '#3b82f6' },
    { key: 'CVUT',     label: '🎓 ČVUT',      color: '#6366f1' },
    { key: 'Invest',   label: '💼 Invest',    color: '#10b981' },
    { key: 'Tutoring', label: '👨‍🏫 Tutoring', color: '#f59e0b' },
    { key: 'Projekty', label: '🏗 Projekty',  color: '#ef4444' },
    { key: 'GMVV',     label: '🤖 GMVV',      color: '#8b5cf6' },
    { key: 'Osobni',   label: '❤️ Osobní',    color: '#ec4899' },
  ],
  calendar: {
    enabled: false,
    calendarIds: [],
  },
  urgencyThresholds: {
    red: 1,
    yellow: 7,
    green: 30,
  },
  areaKeywords: {
    RWTH:     ['massivbau', 'stahlbau', 'hausmann', 'rwth', 'aachen'],
    CVUT:     ['čvut', 'cvut', 'diplomka', 'diplomová'],
    Invest:   ['portfolio', 'dividenda', 'akcie', 'etf', 'broker', 't212', 'xtb'],
    Tutoring: ['doučování', 'doucovani', 'student', 'matika', 'fyzika', 'fakturace'],
    Projekty: ['projekce', 'mvp', 'mac mini', 'cowork'],
    GMVV:     ['gmvv', 'šíma', 'sima', 'zuzi', 'míra', 'mira'],
    Osobni:   ['linda', 'rodina', 'táta', 'tata', 'brácha', 'bracha', 'terapeut'],
  },
};
