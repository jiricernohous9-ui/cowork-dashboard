export const DEFAULT_CONFIG = {
  // areas: removed — driven by Google Calendar calendars (see state.getAreas())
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
    Project:  ['projekce', 'mvp', 'mac mini', 'cowork'],  // formerly Projekty
    GMVV:     ['gmvv', 'šíma', 'sima', 'zuzi', 'míra', 'mira'],
    Personal: ['linda', 'rodina', 'táta', 'tata', 'brácha', 'bracha', 'terapeut'],  // formerly Osobni
  },
};
