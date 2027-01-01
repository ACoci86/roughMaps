const ITALY = {
  Lombardia: ['Lombardy'],
  Toscana: ['Tuscany', 'Toskana', 'Toscane'],
  Sicily: ['Sicily', 'Sicilia'],
  Piemonte: ['Piedmont'],
  Sardegna: ['Sardinia'],
  Apulia: ['Apulia', 'Puglia'],
  'Trentino-Alto Adige': ['Trentino-Alto Adige', 'South Tyrol', 'Südtirol'],
  "Valle d'Aosta": ['Aosta Valley'],
};

const FRANCE = {
  Normandie: ['Normandy'],
  Bretagne: ['Brittany'],
  Corse: ['Corsica', 'Corsica'],
  "Provence-Alpes-Côte-d'Azur": ["Provence-Alpes-Côte d'Azur", 'Provence', 'PACA'],
  'Bourgogne-Franche-Comté': ['Bourgogne-Franche-Comté', 'Burgundy'],
  'Guyane française': ['French Guiana'],
};

const SPAIN = {
  Andalucía: ['Andalusia'],
  'Castilla y León': ['Castile and León'],
  Cataluña: ['Catalonia', 'Catalunya'],
  'País Vasco': ['Basque Country', 'Euskadi'],
  Aragón: ['Aragon'],
  Valenciana: ['Valencian Community', 'Comunidad Valenciana'],
  'Canary Is.': ['Canary Islands', 'Islas Canarias'],
  'Foral de Navarra': ['Navarre', 'Navarra'],
  'Islas Baleares': ['Balearic Islands'],
};

const IRELAND = {
  'Dún Laoghaire–Rathdown': 'Dublin',
  Fingal: 'Dublin',
  'South Dublin': 'Dublin',
  Laoighis: 'Laois',
  'North Tipperary': 'Tipperary',
  'South Tipperary': 'Tipperary',
};

const NORWAY = {
  'Nord-Trøndelag': 'Trøndelag',
  'Sør-Trøndelag': 'Trøndelag',
  Hedmark: 'Innlandet',
  Oppland: 'Innlandet',
  Hordaland: 'Vestland',
  'Sogn og Fjordane': 'Vestland',
  'Aust-Agder': 'Agder',
  'Vest-Agder': 'Agder',
};

const MERGED = {
  ITA: ITALY,
  FRA: FRANCE,
  ESP: SPAIN,
  SVN: {},
  LVA: {},
  PHL: { 'Cordillera Administrative Region (CAR)': ['Cordillera'], 'Autonomous Region in Muslim Mindanao (ARMM)': ['Muslim Mindanao'], 'Dinagat Islands (Region XIII)': ['Caraga'], 'National Capital Region': ['Metro Manila'] },
  UGA: {},
  MKD: { 'Greater Skopje': ['Skopje'] },
  AZE: {},
  BFA: {},
};

const FIXED = {
  DNK: { Hovedstaden: 'Capital Region', Midtjylland: 'Central Jutland', Nordjylland: 'North Jutland' },
  ISL: { Suðurland: 'Suðurland', Suðurnes: 'Suðurnes', Höfuðborgarsvæði: 'Capital Region', Vesturland: 'Vesturland', 'Norðurland vestra': 'Norðurland vestra', 'Norðurland eystra': 'Norðurland eystra' },
  GRC: { 'Dytiki Makedonia': 'Western Macedonia', 'Kentriki Makedonia': 'Central Macedonia', 'Anatoliki Makedonia kai Thraki': 'Eastern Macedonia and Thrace', Thessalia: 'Thessaly', 'Dytiki Ellada': 'Western Greece' },
  DEU: { Bremen: 'Bremen' },
  HRV: { 'Grad Zagreb': 'City of Zagreb', 'Primorsko-Goranska': 'Primorje-Gorski Kotar' },
  POL: { Silesian: 'Silesia', 'Lower Silesian': 'Lower Silesia', 'Warmian-Masurian': 'Warmia-Masuria', 'West Pomeranian': 'West Pomerania', Pomeranian: 'Pomerania', Masovian: 'Masovia', 'Kuyavian-Pomeranian': 'Kuyavia-Pomerania', Subcarpathian: 'Subcarpathia', Podlachian: 'Podlaskie' },
  BRA: { 'Distrito Federal': 'Distrito Federal' },
  BEL: { Brussels: 'Brussels' },
  RUS: { Moskovskaya: 'Moscow Oblast', Moskva: 'Moscow', Altay: 'Altai Krai', 'Gorno-Altay': 'Altai Republic', Yevrey: 'Jewish Autonomous Oblast' },
  UKR: { Crimea: 'Crimea', Kiev: 'Kyiv Oblast', 'Kiev City': 'Kyiv' },
  ARG: { 'Ciudad de Buenos Aires': 'Buenos Aires City' },
  BLR: { 'City of Minsk': 'Minsk City' },
  BMU: { 'City of Hamilton': 'City of Hamilton' },
  BGR: { 'Grad Sofiya': 'Sofia City' },
  GUY: { 'Essequibo Islands-West Demerara': 'Essequibo Islands-West Demerara' },
  KAZ: { 'Almaty City': 'Almaty City' },
  LAO: { 'Vientiane [prefecture]': 'Vientiane Prefecture' },
  MDG: Object.fromEntries(['Analanjirofo', 'Atsinanana', 'Alaotra-Mangoro', 'Analamanga', 'Bongolava', 'Vakinankaratra', 'Itasy'].map((name) => [name, name])),
  MUS: { 'Port Louis city': 'Port Louis City' },
  MDA: { 'Stîngă Nistrului': 'Left Bank of the Dniester' },
  PER: { 'Lima Province': 'Lima Province' },
  SYC: { "Grand'Anse": "Grand'Anse Mahé" },
  TWN: { 'Hsinchu City': 'Hsinchu City', 'Chiayi City': 'Chiayi City' },
  TTO: { 'Eastern Tobago': 'Eastern Tobago', 'Western Tobago': 'Western Tobago' },
  YEM: { 'Amanat Al Asimah': 'Sanaa City' },
  USA: { 'District of Columbia': 'Washington, D.C.' },
};

const KINDS = ['state', 'county', 'province', 'prefecture', 'canton'];
const LANGUAGES = ['name', 'name_en', 'name_it', 'name_de', 'name_fr', 'name_es', 'name_pt', 'name_local'];
const ENDINGS = / (prefecture|voivodeship|province|governorate|oblast|krai|county|district|region|canton|department|territory|municipality|city)$/i;
const DIRECTIONS = /^(north|south|east|west|central|upper|lower|northern|southern|eastern|western|capital|north[- ]?east(ern)?|north[- ]?west(ern)?|south[- ]?east(ern)?|south[- ]?west(ern)?)$/i;

const tidy = (name) => (name ?? '').replace(/\s*\((Region [IVXL-]+[AB]?|[A-Z]{3,5})\)$/, '').replace(/\s+/g, ' ').replace(/ Economic Region$/, '').trim();

export const isCityCounty = ({ adm0_a3: country, type_en: type }) => country === 'HUN' && type === 'Urban county';

export function groupOf(properties) {
  const { adm0_a3: country, name, region, geonunit } = properties;
  if (country === 'GBR') return geonunit;
  if (country === 'MLT') return region === 'Gozo' ? 'Gozo' : 'Malta';
  if (country === 'MKD' && /skopje/i.test(region ?? '')) return 'Greater Skopje';
  if (MERGED[country]) return region;
  if (country === 'IRL') return IRELAND[name] ?? name;
  if (country === 'HRV') return properties.name_en === 'Zagreb' ? name : properties.name_en;
  if (country === 'NOR') return NORWAY[name] ?? name;
  return name;
}

export function namesOf(group, parts) {
  const [{ adm0_a3: country, type_en: type }] = parts;
  const given = MERGED[country]?.[group];
  if (given) return { names: [...new Set([...given, tidy(group)])], kind: 'region' };
  if (country === 'GBR') return { names: [group], kind: 'country' };
  if (country === 'IRL') return { names: [group, `County ${group}`], kind: 'county' };
  if (MERGED[country] || parts.length > 1) return { names: [tidy(group)], kind: 'region' };
  const [own] = parts;
  const english = tidy(FIXED[country]?.[own.name] ?? (own.name_en || own.name));
  const short = english.replace(ENDINGS, '');
  const display = FIXED[country]?.[own.name] ?? (DIRECTIONS.test(short) ? english : short);
  const others = LANGUAGES.map((key) => tidy(own[key])).filter((name) => name && name.length < 60);
  const kind = (type ?? '').toLowerCase();
  return { names: [...new Set([display, english, ...others])], kind: KINDS.includes(kind) ? kind : 'region' };
}
