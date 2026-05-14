const WIKILINK_MAP = {
  'rwth': 'RWTH',
  'čvut': 'CVUT',
  'cvut': 'CVUT',
  'investice': 'Invest',
  'invest': 'Invest',
  'doučování': 'Tutoring',
  'doucovani': 'Tutoring',
  'tutoring': 'Tutoring',
  'projekty': 'Projekty',
  'projekce': 'Projekty',
  'gmvv': 'GMVV',
  'osobní': 'Osobni',
  'osobni': 'Osobni',
  'rodina': 'Osobni',
};

export function detectArea(text, keywords, validAreas) {
  if (!text) return null;
  const lower = text.toLowerCase();

  const wikiMatch = lower.match(/\[\[([^/\]|#]+)/);
  if (wikiMatch) {
    const key = WIKILINK_MAP[wikiMatch[1].toLowerCase()];
    if (key && validAreas.includes(key)) return key;
  }

  const hashMatches = [...lower.matchAll(/#(\w+)/g)];
  for (const m of hashMatches) {
    const tag = m[1];
    const matchedArea = validAreas.find(a => a.toLowerCase() === tag);
    if (matchedArea) return matchedArea;
    const viaMap = WIKILINK_MAP[tag];
    if (viaMap && validAreas.includes(viaMap)) return viaMap;
  }

  for (const [area, keywordList] of Object.entries(keywords)) {
    if (!validAreas.includes(area)) continue;
    for (const kw of keywordList) {
      const pattern = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (pattern.test(text)) return area;
    }
  }

  return null;
}
