const SEAS = {
  'Bay Inútil': 'Bahía Inútil',
  'Bo Hai': 'Bohai Sea',
  'Chaun Bay': 'Chaunskaya Bay',
  'Cook Inlet': 'Cook Inlet',
  'Gulf of Buli': 'Buli Bay',
  'Gulf of Kau': 'Kao Bay',
  'Hangzhou Bay': 'Hangzhou Bay',
  'Kangertittivaq': 'Scoresby Sound',
  'Strait of Singapore': 'Singapore Strait',
  'Straits of Florida': 'Straits of Florida',
  'The North Western Passages': 'Northwest Passage',
  'Uummannaq Fjord': 'Uummannaq Fjord',
};

const NOT_SEAS = ['reef', 'river', 'generic'];
const NO_SEA_NAME = ['Bras d\'Or Lake', 'Husky Lakes', 'Kaliningrad', 'Ozero Mogotoyevo', 'Saint Lawrence River'];

const RANGES = {
  'AHAGGAR MTS.': 'Hoggar Mountains',
  APPENNINI: 'Apennines',
  'ALTUN MTS.': 'Altyn-Tagh',
  'Arakan Yoma': 'Arakan Mountains',
  Böhmerwald: 'Bohemian Forest',
  'COLUMBIA MTS.': 'Columbia Mountains',
  'CORD. CENTRAL': 'Cordillera Central',
  'CRYSTAL MOUNTAINS': 'Crystal Mountains',
  'Chaîne des Mongos': 'Chaîne des Mongos',
  'Grampian Mts.': 'Grampian Mountains',
  'Hardanger-vidda': 'Hardangervidda',
  'Inyanga Mts.': 'Inyanga Mountains',
  'KOLYMA RANGE': 'Kolyma Mountains',
  'Momskiy Mts.': 'Moma Mountains',
  'Moyen Atlas': 'Middle Atlas',
  'Queen Maude Mountains': 'Queen Maud Mountains',
  'SOUTHERN ALPS': 'Southern Alps',
  'S. do Piaui': 'Serra do Piauí',
  'Selwyn Ra.': 'Selwyn Range',
  'Serra da Mantiqueira': 'Serra da Mantiqueira',
  'Serra do Espinhaço': 'Serra do Espinhaço',
  'Transylvanian Alps': 'Southern Carpathians',
};

const NO_RANGE = ['Calabria', 'Vatnajökull'];

const DESERTS = {
  'An Nafud Desert': 'An Nafud',
  'BETPAQDALA DESERT': 'Betpak-Dala',
  Danakil: 'Danakil Desert',
  'Idhän Murzuq': 'Murzuq Desert',
  'NAMIB DESERT': 'Namib Desert',
  'Mu Us Desert': 'Ordos Desert',
  'Negev Desert': 'Negev Desert',
};

const NOT_DESERTS = ['Big Bend', 'CAATINGAS', 'Etosha Pan', 'Jabal as Sawdä’', 'Makgadikgadi Pan', 'PUNJAB', 'Salar de Uyuni', 'Tassili oua-n-Ahaggar', 'Tassili-n-Ajjer', 'Trarza', 'White Sands'];

const PEAKS = {
  'Aoraki (Mount Cook)': 'Aoraki',
  'Cero Raya': 'Cerro Raya',
  Fuji: 'Mount Fuji',
  Galdhpiggen: 'Galdhøpiggen',
  'Gora Elbrus': 'Mount Elbrus',
  Hvannadalshnkur: 'Hvannadalshnúkur',
  'Monte Etna': 'Mount Etna',
  'Uluru (Ayers Rock)': 'Uluru',
  Vesuvio: 'Vesuvius',
  'Volcaán Villarrica': 'Volcán Villarrica',
};

const tidy = (name) => (name ?? '').replace(/\s+/g, ' ').trim();
const inCapitals = (name) => name.replace(/(?<= )(mountains?|hills?|highlands?|range|plateau|desert)\b/g, (word) => word[0].toUpperCase() + word.slice(1));

export function seaName({ name, name_en: english, featurecla: kind }) {
  const own = tidy(name);
  if (!own || NOT_SEAS.includes(kind) || NO_SEA_NAME.includes(own)) return '';
  return SEAS[own] ?? (tidy(english) || own);
}

export function rangeName({ NAME: name, NAME_EN: english }) {
  const own = tidy(name);
  if (NO_RANGE.includes(own)) return '';
  return RANGES[own] ?? inCapitals(tidy(english) || own);
}

export function desertName({ NAME: name, NAME_EN: english }) {
  const own = tidy(name);
  if (NOT_DESERTS.includes(own)) return '';
  return DESERTS[own] ?? inCapitals(tidy(english) || own);
}

export function peakName(name) {
  const own = tidy(name);
  return PEAKS[own] ?? own;
}
