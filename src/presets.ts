import type { Pin } from './pins';
import type { Route } from './routes';
import type { SketchSettings } from './sketch';

type View = [longitude: number, latitude: number, zoom: number];

export type Preset = {
  place: string;
  title?: string;
  country?: string;
  region?: string;
  wide: View;
  tall: View;
  style: string;
  tint?: string;
  bearing?: number;
  settings?: Partial<SketchSettings>;
  pins?: Pin[];
  routes?: Route[];
  highlights?: { lngLat: [number, number]; color: string; name?: string }[];
};

export const WIDE_SHEET = { width: 1001, height: 563 };
export const TALL_SHEET = { width: 589, height: 834 };

export const LOOK_SETTINGS: Record<string, Partial<SketchSettings>> = {
  'pen-and-ink': { roughness: 1.75, titleFont: 'Kalam' },
  'pencil-only': { roughness: 1.5, titleFont: 'Patrick Hand' },
  ballpoint: { roughness: 2.25, titleFont: 'Kalam' },
  'coloured-pencil': { roughness: 2.25 },
  'red-blue-pencil': { roughness: 2 },
  charcoal: { roughness: 3 },
  engraving: { roughness: 1.25, titleFont: 'Arima', border: true },
  linocut: { roughness: 2.5 },
  'ink-brush': { roughness: 2.75 },
  'graph-paper': { roughness: 1.25, titleLayout: 'corner', titleFont: 'Patrick Hand' },
  'yellow-trace': { roughness: 1.75, titleLayout: 'corner', titleFont: 'Patrick Hand' },
  kraft: { roughness: 2.5 },
  watercolor: { roughness: 2.25, titleFont: 'Kalam' },
  crayon: { roughness: 3, fillWeight: 1.4, titleFont: 'Pangolin' },
  highlighter: { roughness: 2, titleFont: 'Patrick Hand' },
  'picture-book': { roughness: 1.75, titleFont: 'Pangolin' },
  'paper-cut': { roughness: 2.25, titleFont: 'Itim' },
  'pop-art': { roughness: 2, titleFont: 'Itim' },
  'pop-pastel': { roughness: 2.25, titleFont: 'Pangolin' },
  'roughviz-pastel': { roughness: 2.25 },
  'soft-greys': { roughness: 1.5 },
  solarpunk: { roughness: 2 },
  mediterranean: { roughness: 2.25 },
  whiteboard: { roughness: 2.25, titleFont: 'Patrick Hand', titleLayout: 'top' },
  risograph: { roughness: 2, titleFont: 'Itim' },
  newsprint: { roughness: 1.5, titleFont: 'Arima', titleLayout: 'top' },
  bauhaus: { roughness: 1.25, titleLayout: 'corner' },
  'ukiyo-e': { roughness: 2.25 },
  'delft-tile': { roughness: 2, titleFont: 'Kalam' },
  'greek-vase': { roughness: 2, titleFont: 'Arima', border: true },
  cyanotype: { roughness: 2 },
  'vintage-paper': { roughness: 2.5, titleFont: 'Arima', border: true },
  'treasure-map': { roughness: 3, titleFont: 'Kalam', border: true },
  'nautical-chart': { roughness: 1.5, titleLayout: 'corner', titleFont: 'Arima' },
  survey: { roughness: 1.25 },
  'fire-insurance': { roughness: 1.5 },
  guidebook: { roughness: 1.25, titleFont: 'Arima' },
  'hand-coloured': { roughness: 1.25, titleFont: 'Arima', border: true },
  illuminated: { roughness: 1.75, titleFont: 'Arima', border: true },
  'red-star': { roughness: 1.75 },
  trekking: { roughness: 1, terrain: 'contours', titleFont: 'Montserrat' },
  military: { roughness: 1, terrain: 'hachures', titleFont: 'Stardos Stencil' },
  orienteering: { roughness: 0.75, terrain: 'contours', titleFont: 'Roboto' },
  'field-notebook': { roughness: 1.5, terrain: 'contours', titleFont: 'Kalam' },
  alpine: { roughness: 1, terrain: 'both', titleFont: 'Arima' },
  ski: { roughness: 1, terrain: 'hachures', titleFont: 'Montserrat' },
  atlas: { roughness: 1, terrain: 'contours', titleFont: 'Arima' },
  blueprint: { roughness: 1, titleLayout: 'corner', titleFont: 'Patrick Hand' },
  chalkboard: { roughness: 2.5, titleLayout: 'top' },
  'starry-night': { roughness: 3.25, titleFont: 'Kalam' },
  'art-deco': { roughness: 1.5, titleFont: 'Arima', border: true },
  sashiko: { roughness: 1.75 },
  'paint-pens': { roughness: 2, titleFont: 'Itim' },
  'pavement-chalk': { roughness: 3, titleFont: 'Pangolin' },
  'stained-glass': { roughness: 2 },
};

export const GALLERY: { name: string; maps: Preset[] }[] = [
  {
    name: 'Cities',
    maps: [
      { place: 'Copenhagen', wide: [12.592, 55.674, 14.2], tall: [12.592, 55.674, 13.7], style: 'paper-cut' },
      { place: 'Ginza', wide: [139.7645, 35.6715, 15], tall: [139.7645, 35.6715, 14.5], style: 'paint-pens' },
      { place: 'Marseille', wide: [5.3695, 43.2945, 14.6], tall: [5.3695, 43.2945, 14.1], style: 'mediterranean' },
      { place: 'Cape Town', wide: [18.422, -33.918, 14], tall: [18.422, -33.918, 13.5], style: 'solarpunk' },
      { place: 'Lisbon', wide: [-9.1355, 38.7095, 15.6], tall: [-9.1355, 38.7095, 15.1], style: 'delft-tile' },
      { place: 'Seville', wide: [-5.9925, 37.386, 15], tall: [-5.9925, 37.386, 14.5], style: 'crayon' },
      { place: 'Budapest', wide: [19.044, 47.4985, 14.4], tall: [19.044, 47.4985, 13.9], style: 'art-deco' },
      { place: 'Mexico City', wide: [-99.1335, 19.4335, 15], tall: [-99.1335, 19.4335, 14.5], style: 'pop-art' },
      { place: 'Hanoi', wide: [105.8515, 21.0325, 15], tall: [105.8515, 21.0325, 14.5], style: 'picture-book' },
      { place: 'Kraków', wide: [19.938, 50.061, 15], tall: [19.938, 50.061, 14.5], style: 'illuminated' },
      { place: 'Riga', wide: [24.107, 56.949, 15], tall: [24.107, 56.949, 14.5], style: 'linocut' },
      { place: 'Nowa Huta', wide: [20.0375, 50.0725, 14.6], tall: [20.0375, 50.0725, 14.1], style: 'red-star' },
      { place: 'Lyon', wide: [4.8285, 45.761, 15], tall: [4.8285, 45.761, 14.5], style: 'guidebook' },
      { place: 'Dublin', wide: [-6.2605, 53.346, 15.5], tall: [-6.2605, 53.346, 15], style: 'pen-and-ink' },
      { place: 'Salvador', wide: [-38.5105, -12.973, 15.2], tall: [-38.5105, -12.973, 14.7], style: 'roughviz-pastel' },
      { place: 'Rio de Janeiro', wide: [-43.178, -22.96, 13.8], tall: [-43.178, -22.96, 13.3], style: 'solarpunk' },
      { place: 'Vancouver', wide: [-123.125, 49.292, 13.7], tall: [-123.125, 49.292, 13.2], style: 'soft-greys' },
      { place: 'Detroit', wide: [-83.0475, 42.333, 14.8], tall: [-83.0475, 42.333, 14.3], style: 'charcoal' },
      { place: 'Charleston', wide: [-79.9305, 32.7775, 15], tall: [-79.9305, 32.7775, 14.5], style: 'fire-insurance' },
      { place: 'Melbourne', wide: [144.9635, -37.8145, 14.6], tall: [144.9635, -37.8145, 14.1], style: 'whiteboard' },
      { place: 'Times Square', wide: [-73.9855, 40.758, 15], tall: [-73.9855, 40.758, 14.5], style: 'newsprint', bearing: 29 },
      { place: 'Berlin', wide: [13.397, 52.5185, 14.6], tall: [13.397, 52.5185, 14.1], style: 'risograph' },
      { place: 'Brussels', wide: [4.3525, 50.8465, 15], tall: [4.3525, 50.8465, 14.5], style: 'picture-book' },
      { place: 'Ghent', wide: [3.7225, 51.0545, 15], tall: [3.7225, 51.0545, 14.5], style: 'hand-coloured' },
      { place: 'Strasbourg', wide: [7.749, 48.5825, 14.8], tall: [7.749, 48.5825, 14.3], style: 'stained-glass' },
      { place: 'Genoa', wide: [8.929, 44.409, 14.6], tall: [8.929, 44.409, 14.1], style: 'nautical-chart' },
      { place: 'La Plata', wide: [-57.9545, -34.9213, 13.2], tall: [-57.9545, -34.9213, 12.7], style: 'graph-paper' },
      { place: 'Adelaide', wide: [138.6005, -34.9285, 13.4], tall: [138.6005, -34.9285, 12.9], style: 'yellow-trace' },
      { place: 'Weimar', wide: [11.33, 50.98, 15], tall: [11.33, 50.98, 14.5], style: 'bauhaus' },
      { place: 'Trastevere', wide: [12.47, 41.8885, 15.3], tall: [12.47, 41.8885, 14.8], style: 'red-blue-pencil' },
      { place: 'Brixton', wide: [-0.1145, 51.4625, 15.2], tall: [-0.1145, 51.4625, 14.7], style: 'pavement-chalk' },
      { place: 'George Town', wide: [100.339, 5.4185, 15], tall: [100.339, 5.4185, 14.5], style: 'pop-art' },
      { place: 'Bangkok', wide: [100.4935, 13.7505, 14.6], tall: [100.4935, 13.7505, 14.1], style: 'solarpunk' },
      { place: 'Coimbra', wide: [-8.4265, 40.2085, 15.2], tall: [-8.4265, 40.2085, 14.7], style: 'chalkboard' },
      { place: 'Hakodate', wide: [140.715, 41.767, 14], tall: [140.715, 41.767, 13.5], style: 'ukiyo-e' },
      { place: 'Thessaloniki', wide: [22.946, 40.635, 14.8], tall: [22.946, 40.635, 14.3], style: 'greek-vase' },
      { place: "Xi'an", wide: [108.945, 34.261, 14], tall: [108.945, 34.261, 13.5], style: 'ink-brush' },
      { place: 'Algiers', wide: [3.061, 36.784, 15], tall: [3.061, 36.784, 14.5], style: 'mediterranean' },
      { place: 'Alexandria', wide: [29.893, 31.205, 14], tall: [29.893, 31.205, 13.5], style: 'vintage-paper' },
      { place: 'Valparaíso', wide: [-71.627, -33.04, 14.6], tall: [-71.627, -33.04, 14.1], style: 'crayon' },
      { place: 'Gothenburg', wide: [11.965, 57.705, 14.4], tall: [11.965, 57.705, 13.9], style: 'pencil-only' },
    ],
  },
  {
    name: 'Towns and villages',
    maps: [
      { place: 'Hallstatt', wide: [13.6475, 47.5615, 15.2], tall: [13.6475, 47.5615, 14.7], style: 'watercolor' },
      { place: 'Hoi An', wide: [108.3285, 15.877, 15.2], tall: [108.3285, 15.877, 14.7], style: 'crayon' },
      { place: 'Gorée', wide: [-17.398, 14.667, 16], tall: [-17.398, 14.667, 15.5], style: 'paper-cut' },
      { place: 'Colmar', wide: [7.3575, 48.0765, 15.4], tall: [7.3575, 48.0765, 14.9], style: 'picture-book' },
      { place: 'Chefchaouen', wide: [-5.265, 35.1695, 15.6], tall: [-5.265, 35.1695, 15.1], style: 'coloured-pencil', tint: '#2f6fc0', settings: { labelLanguage: 'latin' } },
      { place: 'Mont-Saint-Michel', wide: [-1.5115, 48.636, 16.1], tall: [-1.5115, 48.636, 15.7], style: 'illuminated' },
      { place: 'Lucca', wide: [10.505, 43.8435, 14.6], tall: [10.505, 43.8435, 14.1], style: 'engraving' },
      { place: 'Bourtange', wide: [7.192, 53.0066, 15.8], tall: [7.192, 53.0066, 15.3], style: 'blueprint' },
      { place: 'Naarden', wide: [5.163, 52.2955, 14.9], tall: [5.163, 52.2955, 14.4], style: 'cyanotype' },
      { place: 'Visby', wide: [18.297, 57.6415, 15.2], tall: [18.297, 57.6415, 14.7], style: 'linocut' },
      { place: 'Kinsale', wide: [-8.5215, 51.7055, 15.2], tall: [-8.5215, 51.7055, 14.7], style: 'survey' },
      { place: 'Whitby', wide: [-0.6135, 54.4875, 15], tall: [-0.6135, 54.4875, 14.5], style: 'survey' },
      { place: 'Collioure', wide: [3.0845, 42.5265, 15.4], tall: [3.0845, 42.5265, 14.9], style: 'starry-night' },
      { place: 'Ortigia', wide: [15.293, 37.0605, 15], tall: [15.293, 37.0605, 14.5], style: 'treasure-map' },
      { place: 'Stone Town', wide: [39.1885, -6.1625, 15.2], tall: [39.1885, -6.1625, 14.7], style: 'vintage-paper' },
      { place: 'Luang Prabang', wide: [102.1365, 19.892, 14.8], tall: [102.1365, 19.892, 14.3], style: 'watercolor' },
      { place: 'Onomichi', wide: [133.202, 34.408, 15], tall: [133.202, 34.408, 14.5], style: 'ukiyo-e' },
      { place: 'Shirakawa-go', wide: [136.906, 36.2585, 15.4], tall: [136.906, 36.2585, 14.9], style: 'sashiko' },
      { place: 'Key West', wide: [-81.803, 24.555, 14.8], tall: [-81.803, 24.555, 14.3], style: 'pop-pastel' },
      { place: 'Nantucket', wide: [-70.0985, 41.2845, 14.8], tall: [-70.0985, 41.2845, 14.3], style: 'nautical-chart' },
      { place: 'Portofino', wide: [9.2095, 44.3035, 15.6], tall: [9.2095, 44.3035, 15.1], style: 'mediterranean' },
      { place: 'Vernazza', wide: [9.684, 44.1352, 16], tall: [9.684, 44.1352, 15.5], style: 'paper-cut' },
      { place: 'St Ives', wide: [-5.481, 50.2135, 15.2], tall: [-5.481, 50.2135, 14.7], style: 'ballpoint' },
      { place: 'Telluride', wide: [-107.8125, 37.9375, 15.2], tall: [-107.8125, 37.9375, 14.7], style: 'whiteboard' },
      { place: 'Fort Kochi', wide: [76.243, 9.965, 14.8], tall: [76.243, 9.965, 14.3], style: 'picture-book' },
      { place: 'Kilkenny', wide: [-7.2525, 52.652, 15.2], tall: [-7.2525, 52.652, 14.7], style: 'pen-and-ink' },
      { place: 'Tobermory', wide: [-6.07, 56.622, 15], tall: [-6.07, 56.622, 14.5], style: 'highlighter' },
      { place: 'Lamu', wide: [40.902, -2.2705, 15.4], tall: [40.902, -2.2705, 14.9], style: 'kraft' },
    ],
  },
  {
    name: 'Buildings in 3D',
    maps: [
      { place: 'Lower Manhattan', wide: [-74.0095, 40.7055, 14.9], tall: [-74.0095, 40.7055, 14.4], style: 'pop-art', settings: { blocks: true, tilt: 42 } },
      { place: 'Notre-Dame', wide: [2.3485, 48.8545, 15.8], tall: [2.3485, 48.8545, 15.3], style: 'hand-coloured', settings: { blocks: true, tilt: 42 } },
      { place: 'Český Krumlov', wide: [14.3155, 48.8105, 15.8], tall: [14.3155, 48.8105, 15.3], style: 'picture-book', settings: { blocks: true, tilt: 42 } },
      { place: 'Monaco', wide: [7.421, 43.7355, 15], tall: [7.421, 43.7355, 14.5], style: 'mediterranean', settings: { blocks: true, tilt: 42 } },
      { place: 'Colosseum', wide: [12.4915, 41.891, 15.8], tall: [12.4915, 41.891, 15.3], style: 'engraving', settings: { blocks: true, tilt: 42 } },
      { place: 'Speicherstadt', wide: [9.993, 53.5445, 15.6], tall: [9.993, 53.5445, 15.1], style: 'watercolor', settings: { blocks: true, tilt: 42 } },
      { place: 'Toronto', wide: [-79.3805, 43.6465, 15.2], tall: [-79.3805, 43.6465, 14.7], style: 'paint-pens', settings: { blocks: true, tilt: 42 } },
      { place: 'Dubai Marina', wide: [55.139, 25.0785, 15], tall: [55.139, 25.0785, 14.5], style: 'solarpunk', settings: { blocks: true, tilt: 42, labelLanguage: 'en' } },
      { place: 'Murano', wide: [12.353, 45.4575, 15.6], tall: [12.353, 45.4575, 15.1], style: 'pop-art', settings: { blocks: true, tilt: 42 } },
      { place: 'La Défense', wide: [2.2385, 48.8915, 15.4], tall: [2.2385, 48.8915, 14.9], style: 'blueprint', settings: { blocks: true, tilt: 42 } },
      { place: 'Mdina', wide: [14.4035, 35.8862, 16.2], tall: [14.4035, 35.8862, 15.7], style: 'vintage-paper', settings: { blocks: true, tilt: 42 } },
      { place: 'Sagrada Família', wide: [2.1744, 41.4036, 15.8], tall: [2.1744, 41.4036, 15.3], style: 'risograph', settings: { blocks: true, tilt: 42 } },
      { place: 'Copacabana', wide: [-43.1835, -22.969, 15], tall: [-43.1835, -22.969, 14.5], style: 'roughviz-pastel', settings: { blocks: true, tilt: 42 } },
      { place: 'Old Quebec', wide: [-71.206, 46.8125, 15.4], tall: [-71.206, 46.8125, 14.9], style: 'guidebook', settings: { blocks: true, tilt: 42 } },
      { place: 'Gdańsk', wide: [18.655, 54.349, 15.4], tall: [18.655, 54.349, 14.9], style: 'pop-pastel', settings: { blocks: true, tilt: 42 } },
      { place: 'Fira', wide: [25.4315, 36.4175, 15.8], tall: [25.4315, 36.4175, 15.3], style: 'cyanotype', settings: { blocks: true, tilt: 42 } },
      { place: 'Kyiv', wide: [30.517, 50.447, 15], tall: [30.517, 50.447, 14.5], style: 'paper-cut', settings: { blocks: true, tilt: 42 } },
    ],
  },
  {
    name: 'Mountains and nature',
    maps: [
      { place: 'Geirangerfjord', wide: [7.13, 62.1, 11.6], tall: [7.13, 62.1, 11.1], style: 'atlas' },
      { place: 'Grand Canyon', wide: [-112.1, 36.08, 11.8], tall: [-112.1, 36.08, 11.3], style: 'atlas' },
      { place: 'Bora Bora', wide: [-151.74, -16.5, 12], tall: [-151.74, -16.5, 11.5], style: 'picture-book', settings: { ripples: true } },
      { place: 'Courchevel', wide: [6.632, 45.405, 12.7], tall: [6.632, 45.405, 12.5], style: 'ski' },
      { place: 'Mount Fuji', wide: [138.7305, 35.3605, 12.2], tall: [138.7305, 35.3605, 11.7], style: 'watercolor', settings: { terrain: 'contours', labelLanguage: 'en' } },
      { place: 'Torres del Paine', wide: [-73, -50.97, 11], tall: [-73, -50.97, 10.5], style: 'trekking' },
      { place: 'Fitz Roy', wide: [-73.02, -49.29, 11.8], tall: [-73.02, -49.29, 11.3], style: 'alpine' },
      { place: 'Mount Everest', wide: [86.925, 27.975, 12], tall: [86.925, 27.975, 11.5], style: 'military', settings: { labelLanguage: 'en' } },
      { place: 'Kilimanjaro', wide: [37.355, -3.07, 11], tall: [37.355, -3.07, 10.5], style: 'atlas' },
      { place: 'Ben Nevis', wide: [-5, 56.797, 12.4], tall: [-5, 56.797, 11.9], style: 'orienteering' },
      { place: 'Carrauntoohil', wide: [-9.745, 52, 11.7], tall: [-9.745, 52, 11.2], style: 'atlas' },
      { place: 'Lofoten', wide: [13.3, 68.1, 9.8], tall: [13.3, 68.1, 9.3], style: 'nautical-chart', settings: { terrain: 'contours' } },
      { place: 'Milford Sound', wide: [167.88, -44.64, 11.8], tall: [167.88, -44.64, 11.3], style: 'alpine' },
      { place: 'Lake Como', wide: [9.265, 46, 10.8], tall: [9.265, 46, 10.3], style: 'watercolor', settings: { terrain: 'contours' } },
      { place: 'Whistler', wide: [-122.945, 50.088, 12.6], tall: [-122.945, 50.084, 12.5], style: 'ski' },
      { place: "Val d'Orcia", wide: [11.73, 43.055, 13.4], tall: [11.73, 43.055, 12.9], style: 'hand-coloured', settings: { fields: true } },
      { place: 'Barolo', wide: [7.945, 44.612, 14], tall: [7.945, 44.612, 13.5], style: 'crayon', settings: { fields: true } },
      { place: 'Machu Picchu', wide: [-72.545, -13.165, 13.6], tall: [-72.545, -13.165, 13.1], style: 'watercolor', settings: { terrain: 'contours' } },
      { place: 'Petra', wide: [35.445, 30.329, 13.4], tall: [35.445, 30.329, 13.3], style: 'treasure-map', settings: { terrain: 'contours', labelLanguage: 'en' } },
      { place: 'Uluru', wide: [131.037, -25.345, 12.8], tall: [131.037, -25.345, 12.3], style: 'coloured-pencil', tint: '#c4552d', settings: { terrain: 'contours' } },
      { place: 'Crater Lake', wide: [-122.11, 42.94, 11.8], tall: [-122.11, 42.94, 11.3], style: 'cyanotype', settings: { terrain: 'contours' } },
      { place: 'Aran Islands', wide: [-9.72, 53.11, 11], tall: [-9.67, 53.09, 10.1], style: 'nautical-chart', settings: { ripples: true } },
      { place: 'Cuillin', wide: [-6.2, 57.22, 11.8], tall: [-6.2, 57.22, 11.3], style: 'military' },
      { place: 'Table Mountain', wide: [18.41, -33.965, 12.4], tall: [18.41, -33.965, 11.9], style: 'field-notebook' },
      { place: 'Easter Island', wide: [-109.35, -27.115, 11.3], tall: [-109.35, -27.115, 10.5], style: 'treasure-map', settings: { terrain: 'contours' } },
      { place: "Arthur's Seat", wide: [-3.162, 55.944, 13.9], tall: [-3.162, 55.944, 13.4], style: 'orienteering' },
      { place: 'Stromboli', wide: [15.213, 38.793, 12.8], tall: [15.213, 38.793, 12.3], style: 'starry-night', settings: { terrain: 'contours' } },
      { place: 'Iguazú Falls', wide: [-54.44, -25.69, 13.6], tall: [-54.44, -25.69, 13.1], style: 'solarpunk' },
    ],
  },
  {
    name: 'Countries and regions',
    maps: [
      { place: 'Italy', country: 'Italy', wide: [12.56, 40.36, 4.16], tall: [12.56, 40.43, 4.83], style: 'hand-coloured' },
      { place: 'World', title: 'Where I have been', country: '', wide: [12, 27, 0.95], tall: [12, 20, 0.1], style: 'hand-coloured', highlights: [{ lngLat: [2.5, 46.6], name: 'France', color: '#f2b134' }, { lngLat: [-3.6, 40.2], name: 'Spain', color: '#e4572e' }, { lngLat: [12.6, 42.8], name: 'Italy', color: '#5fae6e' }, { lngLat: [-8, 53.2], name: 'Ireland', color: '#4a7fd4' }, { lngLat: [-6.5, 31.8], name: 'Morocco', color: '#f2b134' }, { lngLat: [-99, 39], name: 'United States of America', color: '#e4572e' }, { lngLat: [-106, 57], name: 'Canada', color: '#5fae6e' }, { lngLat: [-52, -10], name: 'Brazil', color: '#4a7fd4' }, { lngLat: [134, -25], name: 'Australia', color: '#f2b134' }, { lngLat: [138.3, 36.2], name: 'Japan', color: '#e4572e' }, { lngLat: [78.5, 22.5], name: 'India', color: '#5fae6e' }, { lngLat: [37.9, 0.5], name: 'Kenya', color: '#4a7fd4' }, { lngLat: [9.5, 61.5], name: 'Norway', color: '#f2b134' }, { lngLat: [101, 15.5], name: 'Thailand', color: '#e4572e' }, { lngLat: [-65, -35], name: 'Argentina', color: '#5fae6e' }, { lngLat: [29.5, 26.5], name: 'Egypt', color: '#4a7fd4' }] },
      { place: 'Japan', country: 'Japan', wide: [137.21, 37.2, 4.03], tall: [137.21, 37.06, 4.46], style: 'ukiyo-e' },
      { place: 'California', country: 'United States of America', region: 'California', wide: [-119.26, 36.49, 4.67], tall: [-119.26, 36.47, 5.21], style: 'risograph' },
      { place: 'Ireland', country: 'Ireland', wide: [-8.24, 53.08, 5.52], tall: [-8.24, 53.09, 6.13], style: 'watercolor', settings: { regions: true } },
      { place: 'Iceland', country: 'Iceland', wide: [-19.02, 64.72, 5.34], tall: [-19.02, 64.48, 5.11], style: 'atlas', settings: { terrain: 'none' } },
      { place: 'New Zealand', country: 'New Zealand', wide: [172.52, -42.31, 4.12], tall: [172.52, -42.27, 4.74], style: 'picture-book' },
      { place: 'Norway', country: 'Norway', wide: [17.86, 64.09, 3.27], tall: [17.86, 64.09, 3.85], style: 'cyanotype' },
      { place: 'France', country: 'France', wide: [2.21, 45.49, 4.43], tall: [2.21, 45.26, 4.69], style: 'roughviz-pastel', settings: { regions: true } },
      { place: 'Greece', country: 'Greece', wide: [23.93, 37.66, 4.97], tall: [23.93, 37.56, 5.35], style: 'greek-vase' },
      { place: 'Brazil', country: 'Brazil', wide: [-53.2, -18.96, 2.88], tall: [-53.2, -19.71, 3.19], style: 'solarpunk' },
      { place: 'Mexico', country: 'Mexico', wide: [-102.53, 22.16, 3.93], tall: [-102.53, 20.56, 3.59], style: 'pop-art' },
      { place: 'Kenya', country: 'Kenya', wide: [37.89, -0.77, 4.96], tall: [37.89, -0.75, 5.57], style: 'crayon' },
      { place: 'Vietnam', country: 'Vietnam', wide: [105.8, 14.65, 4.29], tall: [105.8, 14.7, 4.91], style: 'paint-pens' },
      { place: 'Portugal', country: 'Portugal', wide: [-7.85, 39.1, 5.49], tall: [-7.85, 39.12, 6.11], style: 'delft-tile' },
      { place: 'Cuba', country: 'Cuba', wide: [-79.54, 21.11, 5.95], tall: [-79.54, 20.39, 5.14], style: 'paper-cut' },
      { place: 'Switzerland', country: 'Switzerland', wide: [8.21, 46.63, 6.71], tall: [8.21, 46.46, 6.4], style: 'red-blue-pencil', settings: { regions: true } },
      { place: 'Madagascar', country: 'Madagascar', wide: [46.86, -20.29, 4.26], tall: [46.86, -20.21, 4.93], style: 'treasure-map', settings: { ripples: true } },
      { place: 'Netherlands', country: 'Netherlands', wide: [5.27, 52.18, 6.3], tall: [5.27, 52.18, 6.63], style: 'bauhaus', settings: { regions: true } },
      { place: 'Spain', country: 'Spain', wide: [-2.48, 38.74, 4.63], tall: [-2.48, 38.35, 4.69], style: 'art-deco' },
      { place: 'Chile', country: 'Chile', wide: [-71.07, -39.27, 2.86], tall: [-71.07, -39.27, 3.47], style: 'nautical-chart' },
      { place: 'Tuscany', country: 'Italy', region: 'Tuscany', wide: [11.02, 43.2, 6.67], tall: [11.02, 43.19, 7.15], style: 'watercolor' },
      { place: 'Sicily', country: 'Italy', region: 'Sicily', wide: [13.79, 36.83, 6.06], tall: [13.79, 36.81, 6.56], style: 'illuminated' },
      { place: 'Scotland', country: 'United Kingdom', region: 'Scotland', wide: [-4.69, 57.26, 4.7], tall: [-4.69, 57.28, 5.31], style: 'pen-and-ink' },
      { place: 'Texas', country: 'United States of America', region: 'Texas', wide: [-100.09, 30.28, 4.6], tall: [-100.09, 30.02, 4.85], style: 'kraft' },
      { place: 'Hokkaido', country: 'Japan', region: 'Hokkaido', wide: [142.58, 43.09, 5.74], tall: [142.58, 42.95, 5.87], style: 'sashiko' },
      { place: 'Kerry', country: 'Ireland', region: 'Kerry', wide: [-9.8, 52.05, 7.71], tall: [-9.8, 52.04, 8.13], style: 'guidebook' },
      { place: 'Andalusia', country: 'Spain', region: 'Andalusia', wide: [-4.59, 37.11, 6.47], tall: [-4.59, 36.84, 6.01], style: 'crayon' },
      { place: 'Hawaii', country: 'United States of America', region: 'Hawaii', wide: [-157.53, 20.25, 6.41], tall: [-157.53, 19.99, 6.13], style: 'pop-art' },
      { place: 'Bavaria', country: 'Germany', region: 'Bavaria', wide: [11.4, 48.62, 5.92], tall: [11.4, 48.58, 6.3], style: 'stained-glass' },
      { place: 'Europe', title: 'Around Europe', country: '', wide: [11, 51, 3.5], tall: [11, 51, 3], style: 'picture-book', highlights: [{ lngLat: [-8, 39.6], name: 'Portugal', color: '#f2b134' }, { lngLat: [2.5, 46.6], name: 'France', color: '#e4572e' }, { lngLat: [12.6, 42.8], name: 'Italy', color: '#5fae6e' }, { lngLat: [-8, 53.2], name: 'Ireland', color: '#4a7fd4' }, { lngLat: [10.3, 51], name: 'Germany', color: '#f2b134' }, { lngLat: [14.5, 47.5], name: 'Austria', color: '#e4572e' }, { lngLat: [22, 39.3], name: 'Greece', color: '#5fae6e' }, { lngLat: [19.3, 52], name: 'Poland', color: '#4a7fd4' }, { lngLat: [9.3, 56], name: 'Denmark', color: '#f2b134' }, { lngLat: [15, 62], name: 'Sweden', color: '#e4572e' }, { lngLat: [5.6, 52.2], name: 'Netherlands', color: '#5fae6e' }] },
      { place: 'Thailand', country: 'Thailand', wide: [101.5, 11.7, 4.31], tall: [101.5, 11.74, 4.93], style: 'charcoal' },
      { place: 'United Kingdom', country: 'United Kingdom', wide: [-3.42, 56.81, 3.96], tall: [-3.42, 56.78, 4.58], style: 'newsprint' },
      { place: 'Denmark', country: 'Denmark', wide: [11.62, 55.88, 5.73], tall: [11.62, 55.74, 5.75], style: 'soft-greys' },
      { place: 'Turkey', country: 'Turkey', wide: [35.24, 38.37, 5.13], tall: [35.24, 37.29, 4.31], style: 'guidebook' },
      { place: 'Australia', country: 'Australia', wide: [133.27, -31.12, 2.95], tall: [133.27, -31.86, 3.22], style: 'mediterranean' },
      { place: 'South Africa', country: 'South Africa', wide: [24.68, -29.9, 4.39], tall: [24.68, -30.32, 4.53], style: 'paper-cut', settings: { regions: true } },
      { place: 'Catalonia', country: 'Spain', region: 'Catalonia', wide: [1.74, 41.47, 6.61], tall: [1.74, 41.42, 6.92], style: 'linocut' },
      { place: 'Quebec', country: 'Canada', region: 'Quebec', wide: [-68.43, 54.74, 3.58], tall: [-68.43, 54.74, 4.07], style: 'blueprint' },
    ],
  },
  {
    name: 'Pins and trips',
    maps: [
      { place: 'Ireland', title: 'Our Irish road trip', country: 'Ireland', wide: [-8.24, 53.06, 5.39], tall: [-8.24, 53.08, 6.05], style: 'hand-coloured', settings: { pinScale: 1.2, profile: false }, pins: [{ lngLat: [-6.26, 53.35], note: 'Dublin', color: '#e4572e', icon: 'pin' }, { lngLat: [-9.05, 53.27], note: 'Galway', color: '#e4572e', icon: 'pin' }, { lngLat: [-10.27, 52.14], note: 'Dingle', color: '#e4572e', icon: 'heart' }], routes: [{ points: [[-6.26, 53.35], [-7.94, 53.42], [-9.05, 53.27], [-9.43, 52.97], [-9.7, 52.27], [-10.27, 52.14], [-9.51, 52.06], [-8.47, 51.9], [-7.25, 52.65], [-6.26, 53.35]], color: '#e4572e' }] },
      { place: 'Paris', title: 'We met here', wide: [2.3385, 48.8575, 15], tall: [2.3385, 48.8575, 14.5], style: 'pop-pastel', settings: { pinScale: 1.6 }, pins: [{ lngLat: [2.3375, 48.8583], note: 'We met here', color: '#e4572e', icon: 'heart' }] },
      { place: 'Rome', title: 'A weekend in Rome', wide: [12.4835, 41.8965, 14.7], tall: [12.4835, 41.8955, 13.9], style: 'watercolor', settings: { pinScale: 1.3, doodles: false }, pins: [{ lngLat: [12.4935, 41.8955], note: 'Our room', color: '#4a7fd4', icon: 'house' }, { lngLat: [12.4922, 41.8902], note: 'Colosseum', color: '#e4572e', icon: 'star' }, { lngLat: [12.4833, 41.9009], note: 'Trevi', color: '#e4572e', icon: 'star' }, { lngLat: [12.4769, 41.8986], note: 'Pantheon', color: '#e4572e', icon: 'star' }, { lngLat: [12.473, 41.8992], note: 'Best gelato', color: '#e4572e', icon: 'heart' }] },
      { place: 'Japan', title: 'Two weeks in Japan', country: 'Japan', wide: [134.9, 35, 5.4], tall: [134.9, 35, 4.9], style: 'risograph', settings: { pinScale: 1.2, profile: false }, pins: [{ lngLat: [139.76, 35.68], note: 'Tokyo', color: '#2a6fdb', icon: 'pin' }, { lngLat: [135.77, 35.01], note: 'Kyoto', color: '#2a6fdb', icon: 'heart' }, { lngLat: [129.87, 32.75], note: 'Nagasaki', color: '#2a6fdb', icon: 'pin' }], routes: [{ points: [[139.76, 35.68], [138.18, 36.65], [137.25, 36.14], [136.65, 36.56], [135.77, 35.01], [132.46, 34.39], [129.87, 32.75]], color: '#2a6fdb' }] },
      { place: 'Route 66', country: 'United States of America', wide: [-95.86, 35.43, 3.14], tall: [-95.86, 32.37, 2.6], style: 'vintage-paper', settings: { pinScale: 1.2, profile: false }, pins: [{ lngLat: [-87.63, 41.88], note: 'Chicago', color: '#e4572e', icon: 'star' }, { lngLat: [-118.49, 34.01], note: 'Santa Monica', color: '#e4572e', icon: 'star' }], routes: [{ points: [[-87.63, 41.88], [-89.65, 39.8], [-90.2, 38.63], [-93.29, 37.21], [-95.99, 36.15], [-97.52, 35.47], [-101.83, 35.2], [-106.65, 35.08], [-111.65, 35.2], [-114.05, 35.19], [-117.02, 34.9], [-118.49, 34.01]], color: '#b3261e' }] },
      { place: 'Brooklyn Bridge', title: 'A walk to Brooklyn', wide: [-73.9965, 40.7062, 14.5], tall: [-73.9965, 40.7062, 14], style: 'watercolor', settings: { kilometres: true, profile: false }, routes: [{ points: [[-74.0043, 40.7125], [-74.0006, 40.7092], [-73.995, 40.7044], [-73.9912, 40.701], [-73.9903, 40.6995]], color: '#e4572e' }] },
      { place: 'Alfama', title: 'Our first flat', wide: [-9.1297, 38.7118, 15.9], tall: [-9.1297, 38.7118, 15.4], style: 'crayon', settings: { pinScale: 1.5 }, pins: [{ lngLat: [-9.1297, 38.7118], note: 'Our first flat', color: '#e4572e', icon: 'house' }], highlights: [{ lngLat: [-9.12975, 38.71185], color: '#e4572e' }] },
      { place: 'Ravello', title: 'We said yes', wide: [14.6115, 40.6495, 16], tall: [14.6115, 40.6495, 15.5], style: 'mediterranean', settings: { pinScale: 1.5 }, pins: [{ lngLat: [14.6118, 40.6492], note: 'We said yes', color: '#e4572e', icon: 'heart' }] },
      { place: 'Honeymoon', title: 'Our honeymoon', country: 'Italy', wide: [12.6, 42.75, 5.15], tall: [12.6, 42.75, 4.65], style: 'pop-pastel', settings: { pinScale: 1.3, profile: false }, pins: [{ lngLat: [12.33, 45.44], note: 'Venice', color: '#e4572e', icon: 'pin' }, { lngLat: [11.33, 43.32], note: 'Siena', color: '#e4572e', icon: 'pin' }, { lngLat: [14.6, 40.63], note: 'Amalfi', color: '#e4572e', icon: 'heart' }], routes: [{ points: [[12.33, 45.44], [11.25, 43.77], [11.33, 43.32], [12.49, 41.89], [14.6, 40.63]], color: '#e4572e' }] },
      { place: 'Tour du Mont Blanc', wide: [6.915, 45.828, 9.05], tall: [6.915, 45.85, 9.25], style: 'trekking', settings: { profile: true }, pins: [{ lngLat: [6.798, 45.89], note: 'Start', color: '#e4572e', icon: 'pin' }], routes: [{ points: [[6.798, 45.89], [6.77, 45.862], [6.728, 45.822], [6.712, 45.765], [6.712, 45.725], [6.734, 45.697], [6.775, 45.722], [6.808, 45.751], [6.838, 45.767], [6.89, 45.778], [6.97, 45.791], [6.99, 45.82], [7.035, 45.846], [7.078, 45.89], [7.098, 45.933], [7.117, 46.029], [7.06, 46.045], [7, 46.056], [6.97, 46.028], [6.925, 45.99], [6.885, 45.958], [6.838, 45.934], [6.798, 45.89]], color: '#d43d2a' }] },
    ],
  },
];

export const PRESETS: Preset[] = GALLERY.flatMap(({ maps }) => maps);

export const presetName = ({ place, title }: Preset): string => title ?? place;

const LAST_PRESET = 'roughmaps:last-preset';
const STARTS = PRESETS.filter(({ country, pins, routes, settings }) => country === undefined && !pins && !routes && !settings?.blocks && !settings?.labelLanguage);

export function pickPreset(): Preset {
  let last = -1;
  try {
    last = Number(localStorage.getItem(LAST_PRESET) ?? -1);
  } catch {
    last = -1;
  }
  let index = Math.floor(Math.random() * STARTS.length);
  if (index === last) index = (index + 1 + Math.floor(Math.random() * (STARTS.length - 1))) % STARTS.length;
  try {
    localStorage.setItem(LAST_PRESET, String(index));
  } catch {
    return STARTS[index];
  }
  return STARTS[index];
}
