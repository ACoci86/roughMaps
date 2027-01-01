export const WIDTH = 480;
export const HEIGHT = 1430;

const ZOOM = 15.2;
const CENTER = [10, 45];
const WORLD = 512 * 2 ** ZOOM;

const toWorld = ([lng, lat]) => {
  const rad = (lat * Math.PI) / 180;
  return [((lng + 180) / 360) * WORLD, ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * WORLD];
};
const [cx, cy] = toWorld(CENTER);

function unproject([x, y]) {
  const lng = ((x - WIDTH / 2 + cx) / WORLD) * 360 - 180;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * (y - HEIGHT / 2 + cy)) / WORLD))) * 180) / Math.PI;
  return { lng, lat, toArray: () => [lng, lat] };
}

function project(at) {
  const [x, y] = toWorld(Array.isArray(at) ? at : [at.lng, at.lat]);
  return { x: x - cx + WIDTH / 2, y: y - cy + HEIGHT / 2 };
}

export const map = {
  project,
  unproject,
  getContainer: () => ({ clientWidth: WIDTH, clientHeight: HEIGHT }),
  getZoom: () => ZOOM,
  getBearing: () => 0,
  getPitch: () => 0,
  getVerticalFieldOfView: () => 36.87,
  getCenter: () => ({ lng: CENTER[0], lat: CENTER[1], toArray: () => [...CENTER] }),
  getBounds: () => {
    const [west, north] = unproject([0, 0]).toArray();
    const [east, south] = unproject([WIDTH, HEIGHT]).toArray();
    return { getWest: () => west, getEast: () => east, getNorth: () => north, getSouth: () => south };
  },
};

const at = (p) => unproject(p).toArray();
const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const area = (points, ...holes) => feature('Polygon', [points, ...holes].map((ring) => [...ring, ring[0]].map(at)));
const line = (cls, points, name) => feature('LineString', points.map(at), { class: cls, ...(name ? { name } : {}) });
const way = (cls, points, name, subclass) => feature('LineString', points.map(at), { class: cls, subclass, name });
const point = (cls, p, name, more = {}) => feature('Point', at(p), { class: cls, name, ...more });

const pitch = (id, points) => ({ ...area(points), id });
const sport = (id, p, subclass) => ({ ...point('pitch', p, '', { subclass }), id });
const border = (points, disputed = 0) => feature('LineString', points.map(at), { admin_level: 2, maritime: 0, disputed });
const bridge = (cls, points) => feature('LineString', points.map(at), { class: cls, brunnel: 'bridge' });

const numbered = (cls, points, ref) => ({ ...line(cls, points), properties: { class: cls, ref } });
const track = (points, more = {}) => feature('LineString', points.map(at), { class: 'rail', subclass: 'rail', ...more });

const blob = (x, y, rx, ry) =>
  Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r = 1 + 0.12 * Math.sin(i * 2.4);
    return [x + Math.cos(a) * rx * r, y + Math.sin(a) * ry * r];
  });

const river = [[-40, 250], [60, 238], [140, 250], [230, 228], [330, 238], [420, 215], [520, 225]];
const below = river.map(([x, y]) => [x, y + 26]).reverse();

const meadow = area([[306, 510], [388, 506], [390, 566], [308, 570]]);
const moor = area([[306, 440], [385, 436], [388, 500], [308, 504]]);
const golf = area([[142, 440], [292, 436], [296, 566], [146, 570]]);
const park = area(blob(238, 628, 78, 34));
const allotment = area([[150, 940], [262, 934], [266, 1022], [154, 1028]]);
const raceTrack = [[20, 455], [100, 446], [125, 470], [90, 500], [40, 505], [15, 480], [20, 455]];

const lakeShore = blob(120, 860, 104, 62);
const lakeCut = (left, right) => lakeShore.map(([x, y]) => [Math.min(right, Math.max(left, x)), y]);
const reserve = area([[248, 792], [330, 786], [372, 800], [368, 884], [300, 892], [252, 880]]);
const trackRing = (reach) =>
  Array.from({ length: 24 }, (_, step) => {
    const turn = (step / 24) * Math.PI * 2;
    return [70 + Math.sign(Math.cos(turn)) * 26 + Math.cos(turn) * reach, 985 + Math.sin(turn) * reach];
  });

const sea = area([[-20, 1140], [120, 1146], [300, 1134], [500, 1142], [500, 1240], [-20, 1240]]);

const houses = [];
for (let row = 0; row < 4; row++) {
  for (let col = 0; col < 9; col++) {
    const x = 150 + col * 24 + (row % 2) * 3;
    const y = 42 + row * 34;
    const w = 12 + ((row * 5 + col * 3) % 7);
    const h = 11 + ((row * 3 + col * 5) % 9);
    houses.push(area([[x, y], [x + w, y], [x + w, y + h], [x + w / 2, y + h], [x + w / 2, y + h - 4], [x, y + h - 4]]));
  }
}
houses.push(area([[392, 60], [450, 64], [446, 112], [388, 108]], [[408, 76], [432, 78], [430, 96], [406, 94]]));

export const features = {
  water: [area([...river, ...below]), area(blob(60, 150, 34, 24)), area(blob(400, 630, 4, 4)), area(lakeCut(0, 124)), area(lakeCut(118, 300)), area(blob(70, 870, 18, 10)), sea],
  sea: [sea],
  shallows: [area([[-20, 1120], [150, 1126], [210, 1150], [190, 1190], [230, 1240], [-20, 1240]])],
  airfields: [area([[355, 132], [435, 132], [435, 190], [355, 190]])],
  aisles: [line('service', [[300, 1000], [380, 1002]])],
  green: [area(blob(62, 64, 52, 40)), area(blob(395, 160, 34, 22)), park, meadow, moor, golf, allotment],
  forest: [area(blob(420, 24, 70, 28)), area([[300, 262], [480, 246], [500, 330], [310, 330]])],
  fields: [area([[-10, 285], [90, 272], [130, 290], [120, 345], [-10, 345]])],
  vines: [area([[165, 300], [248, 296], [250, 340], [172, 342]])],
  orchards: [area([[102, 108], [137, 106], [141, 186], [114, 184]])],
  pitches: [
    pitch(1, [[178, 352], [240, 348], [243, 388], [181, 392]]),
    pitch(2, [[262, 366], [292, 364], [294, 382], [264, 384]]),
    pitch(3, [[262, 392], [290, 390], [292, 408], [264, 410]]),
    pitch(4, [[200, 402], [240, 400], [242, 424], [202, 426]]),
  ],
  sports: [sport(1, [210, 370], 'soccer'), sport(2, [278, 374], 'tennis'), sport(3, [277, 400], 'basketball')],
  graves: [area([[306, 344], [372, 340], [378, 400], [312, 404]])],
  marsh: [area([[398, 352], [500, 338], [500, 450], [408, 450]])],
  runways: [line('runway', [[-20, 398], [160, 384]]), line('taxiway', [[20, 395], [40, 362], [120, 356], [140, 386]])],
  aprons: [area([[50, 352], [100, 348], [102, 364], [52, 368]])],
  meadow: [meadow],
  moor: [moor],
  golf: [golf],
  scree: [area([[410, 520], [458, 516], [458, 566], [412, 570]])],
  crags: [area([[410, 456], [458, 452], [458, 512], [412, 514]])],
  cliffs: [feature('LineString', [[400, 450], [404, 490], [399, 530], [402, 570]].map(at), { class: 'cliff' }), feature('LineString', [[384, 212], [389, 228], [386, 244], [390, 260]].map(at), { class: 'cliff' })],
  races: [line('raceway', raceTrack), line('raceway', [[100, 446], [92, 474], [40, 505]])],
  ferries: [line('ferry', river.map(([x, y]) => [x, y + 13])), line('ferry', river.map(([x, y]) => [x, y + 17]))],
  quarries: [area([[18, 592], [70, 586], [128, 596], [134, 660], [90, 676], [24, 668]])],
  roadNumbers: [
    numbered('motorway', [[-20, 225], [120, 226], [250, 206], [500, 190]], 'M1'),
    numbered('primary', [[140, 678], [500, 672]], 'N7;N9'),
    numbered('primary', [[140, 678], [500, 672]], 'not a number'),
  ],
  exits: [
    point('motorway', [60, 1000], undefined, { subclass: 'junction', ref: '9' }),
    point('motorway', [66, 1003], undefined, { subclass: 'junction', ref: '9' }),
    point('trunk', [440, 1096], undefined, { subclass: 'junction', ref: '12A' }),
    point('trunk', [380, 1096], undefined, { subclass: 'junction', ref: 'not a number' }),
  ],
  stations: [point('railway', [150, 712], 'Test Central', { subclass: 'station' }), point('railway', [170, 728], 'Central', { subclass: 'subway' }), point('railway', [360, 742], 'Tram Stop', { subclass: 'tram_stop' }), point('railway', [430, 575], 'Littleham', { subclass: 'station' })],
  parkNames: [point('park', [238, 628], 'Town Park', { subclass: 'park' }), point('garden', [246, 634], 'Tiny Garden', { subclass: 'garden' })],
  borders: [border([[470, -20], [464, 120], [474, 250], [468, 400]]), border([[468, 400], [476, 520], [466, 680]], 1)],
  sand: [area([[150, 276], [225, 258], [285, 266], [280, 282], [160, 292]]), area([[380, 944], [470, 940], [474, 1010], [384, 1016]])],
  allotments: [allotment],
  flowers: [area([[284, 950], [318, 946], [320, 966], [286, 970]]), area([[330, 956], [334, 955], [335, 959], [331, 960]])],
  tracks: [area(trackRing(38), trackRing(26))],
  playgrounds: [area([[290, 984], [350, 980], [352, 1020], [292, 1024]])],
  reserves: [reserve],
  parkAreas: [],
  dams: [area([[70, 234], [86, 235], [90, 268], [68, 266]])],
  gates: [point('gate', [400, 122], undefined, { ref: 'F7' }), point('gate', [402, 150], undefined, { ref: 'not a gate number' })],
  reserveNames: [point('national_park', [306, 846], 'Test National Park', { rank: 1 })],
  airports: [point('international', [420, 828], 'Airport'), point('other', [120, 1090], 'City Heliport')],
  ridgeNames: [{ ...line('cliff', [[250, 912], [310, 918], [372, 908], [420, 914]], 'High Cliffs') }],
  railTunnels: [track([[0, 60], [480, 90]], { brunnel: 'tunnel' })],
  counties: [feature('LineString', [[0, 500], [480, 520]].map(at), { admin_level: 6, maritime: 0 })],
  dryLakes: [area(blob(300, 1090, 62, 30))],
  settled: [{ ...area([[140, 30], [385, 30], [385, 190], [140, 190]]), properties: { class: 'residential' } }],
  grounds: [{ ...area([[150, 1060], [262, 1064], [258, 1112], [156, 1108]]), properties: { class: 'stadium' } }],
  campuses: [{ ...area([[96, 744], [240, 742], [238, 782], [98, 785]]), properties: { class: 'school' } }],
  waymarks: [point('information', [20, 1046], undefined, { subclass: 'guidepost' }), point('information', [40, 1050], undefined, { subclass: 'guidepost' }), point('drinking_water', [126, 1046], undefined, { subclass: 'drinking_water' })],
  military: [area([[330, 1050], [462, 1056], [456, 1118], [380, 1122], [334, 1110]]), area(blob(20, 1100, 5, 5))],
  helipads: [area(blob(408, 1070, 6, 6)), area(blob(410, 1072, 6, 6))],
  ice: [area(blob(20, 200, 24, 16))],
  rock: [area(blob(110, 205, 22, 14))],
  lifts: [line('aerialway', [[10, 110], [130, 10]])],
  buildings: houses,
  bridges: [{ ...area([[247, 222], [266, 221], [270, 258], [251, 260]]), properties: { class: 'bridge' } }],
  roads: [
    line('motorway', [[-20, 225], [120, 226], [250, 206], [500, 190]], 'North Road'),
    line('primary', [[256, -20], [258, 120], [256, 220]], 'Mill Street'),
    bridge('primary', [[256, 220], [260, 260]]),
    line('primary', [[260, 260], [256, 440]], 'Mill Street'),
    bridge('path', [[186, 230], [188, 274]]),
    bridge('minor', [[348, 226], [352, 268]]),
    line('secondary', [[140, -10], [142, 100], [150, 220]], 'Castle Lane'),
    line('tertiary', [[140, 70], [380, 72], [500, 120]], 'Baker Street'),
    line('minor', [[142, 104], [384, 106]], 'Orchard Way'),
    line('primary', [[140, 678], [500, 672]]),
    line('minor', [[144, 138], [380, 140]], 'Chapel Row'),
    line('service', [[380, 40], [376, 190]]),
    feature('LineString', [[270, 1060], [350, 1036], [480, 1044]].map(at), { class: 'trunk', brunnel: 'tunnel' }),
    line('secondary_construction', [[20, 1066], [130, 1072], [210, 1104]]),
    line('path', [[20, 40], [60, 70], [100, 62], [138, 80]]),
    line('track', [[10, 300], [80, 310], [160, 330]]),
    way('path', [[10, 688], [120, 692], [300, 690]], undefined, 'cycleway'),
    feature('LineString', [[330, 674], [362, 688], [402, 692], [462, 690]].map(at), { class: 'primary', ramp: 1 }),
    feature('LineString', [[-20, 1118], [70, 1114], [140, 1128]].map(at), { class: 'minor', surface: 'unpaved' }),
    feature('LineString', [[272, 268], [290, 300], [296, 338]].map(at), { class: 'path', subclass: 'steps' }),
  ],
  streams: [
    line('stream', [[475, 440], [445, 345], [402, 304], [374, 266], [352, 242]]),
    feature('LineString', [[-10, 322], [48, 304], [96, 282], [118, 258]].map(at), { class: 'ditch', intermittent: 1 }),
  ],
  railways: [
    line('rail', [[-20, 20], [120, 24], [260, 14], [500, 6]]),
    track([[-20, 708], [200, 712], [500, 700]]),
    track([[-20, 714], [200, 718], [500, 706]]),
    track([[60, 716], [150, 730], [260, 732]], { service: 'yard' }),
    track([[300, 770], [360, 742], [500, 734]], { class: 'transit', subclass: 'tram' }),
  ],
  streetNames: [
    line('primary', [[256, 10], [258, 120], [256, 215]], 'Mill Street'),
    line('tertiary', [[140, 70], [380, 72]], 'Baker Street'),
    line('motorway', [[-20, 225], [120, 226], [250, 206], [500, 190]], 'North Road'),
    line('raceway', [[20, 455], [100, 446]], 'Straight'),
    line('service', [[300, 1000], [380, 1002]], 'Row B5'),
    line('service', [[380, 40], [376, 190]], 'Back Lane'),
    way('path', [[144, 172], [370, 174]], 'Chapel Row', 'pedestrian'),
    way('path', [[10, 300], [80, 310], [160, 330]], 'Old Mill Way', 'footway'),
    way('path', [[256, 10], [258, 120], [256, 215]], 'Mill Street', 'footway'),
    way('path', [[20, 40], [60, 70], [100, 62], [138, 80]], 'B7', 'footway'),
    line('aerialway', [[10, 110], [130, 10]], 'Test Chair'),
    line('ferry', [[-20, 1190], [500, 1196]], 'Testford – Isle'),
  ],
  viewpoints: [point('attraction', [40, 575], '', { subclass: 'viewpoint' }), point('attraction', [436, 916], 'Far View', { subclass: 'viewpoint' })],
  houseNumbers: [{ ...feature('MultiPoint', [[157, 82], [205, 82], [420, 104]].map(at)), properties: { housenumber: '7' } }, { ...feature('Point', at([229, 48])), properties: { housenumber: '12A' } }],
  places: [point('town', [230, 125], 'Testford'), point('city', [462, 985], 'Edgeville'), point('suburb', [400, 140], 'Eastside'), point('hamlet', [400, 600], 'Littleham'), point('isolated_dwelling', [70, 540], 'Low Farm'), point('island', [420, 236], 'Gull Isle', { rank: 6 }), point('island', [230, 310], 'Mainland', { rank: 1 })],
  waterNames: [line('river', river.map(([x, y]) => [x, y + 13]), 'River Plume'), line('lake', [[40, 880], [80, 840], [120, 872], [160, 846], [200, 860]], 'Lough Test'), point('lake', [60, 150], 'Round Pond'), point('lake', [400, 630], 'Little Old Fountain'), point('lake', [440, 262], 'Dry Fountain')],
  pois: [
    point('cafe', [165, 90], 'Cafe', { rank: 1 }),
    point('restaurant', [215, 160], 'Restaurant', { rank: 2 }),
    point('place_of_worship', [320, 90], 'Chapel', { rank: 3 }),
    point('museum', [420, 86], 'Museum', { rank: 4 }),
    point('hospital', [350, 160], 'Hospital', { rank: 5 }),
    point('school', [290, 50], 'School', { rank: 6 }),
    point('attraction', [60, 64], 'Garden', { rank: 7 }),
    point('campsite', [190, 270], 'Camp', { rank: 8 }),
    point('castle', [440, 884], 'Castle', { rank: 30 }),
    point('castle', [272, 756], 'Old Keep', { subclass: 'ruins', rank: 31 }),
    point('monument', [60, 762], 'Column', { rank: 9 }),
    point('harbor', [190, 906], 'Harbour', { rank: 10 }),
    point('office', [430, 660], 'Small Council Office', { subclass: 'government', rank: 1 }),
    point('stadium', [214, 1090], 'Test Arena', { rank: 11, ...Object.fromEntries(['de', 'es', 'fr', 'ga', 'it', 'ja', 'pl', 'pt'].map((code) => [`name:${code}`, 'Arena'])) }),
  ],
  peaks: [point('peak', [100, 205], 'Test Peak', { ele: 812 }), point('volcano', [430, 760], 'Smoke Hill', { ele: 1204 })],
};

export function terrain() {
  const step = 3;
  const columns = Math.ceil(WIDTH / step) + 1;
  const rows = Math.ceil(HEIGHT / step) + 1;
  const heights = new Float32Array(columns * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const hill = (x, y, size, tall) => tall * Math.exp(-((c * step - x) ** 2 + (r * step - y) ** 2) / (2 * size * size));
      heights[r * columns + c] = 200 + hill(100, 190, 70, 300) + hill(400, 40, 90, 220) + c * 0.3 + r * 0.2;
    }
  }
  return { columns, rows, step, heights, metres: (40075016.686 * Math.cos((CENTER[1] * Math.PI) / 180)) / WORLD };
}

export const pins = [{ point: [330, 190], note: 'Home', color: '#e4572e', icon: 'heart' }];
export const routes = [{ points: [[20, 320], [90, 250], [180, 215], [300, 205], [330, 190]], color: '#2a6fdb' }];
export const highlights = [{ point: [398, 70], color: '#f2b134' }];
