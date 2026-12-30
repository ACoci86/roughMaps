const COMMON_NAMES = {
  Algeria: { Tlimcen: ['Tlemcen', ''], Tiarat: ['Tiaret', ''] },
  Andorra: { Andorra: ['Andorra la Vella', ''] },
  Armenia: { Gavarr: ['Gavar', ''] },
  Azerbaijan: { Ganca: 'Ganja', Sumqayt: ['Sumqayit', ''] },
  Belgium: { Antwerpen: 'Antwerp', Brugge: 'Bruges', Gent: 'Ghent' },
  Brazil: { Jaboatao: 'Jaboatão' },
  Bulgaria: { Khaskovo: 'Haskovo', Turnovo: 'Veliko Tarnovo' },
  Cambodia: { 'Kampong Spoe': ['Kampong Speu', ''], 'Kompong Chhnang': 'Kampong Chhnang', 'Stoeng Treng': 'Stung Treng' },
  Canada: { 'Grand Prairie': 'Grande Prairie', 'St.-Jerome': ['Saint-Jérôme', 'St Jerome'] },
  China: { Shenyeng: ['Shenyang', ''], Xian: "Xi'an" },
  Colombia: { Bogota: 'Bogotá' },
  'Congo (Brazzaville)': { Loubomo: 'Dolisie' },
  Cuba: { 'Pinar del Rio': 'Pinar del Río' },
  Cyprus: { Larnaka: 'Larnaca', Lemosos: ['Limassol', 'Lemesos'] },
  Czechia: { Pizen: ['Plzeň', 'Plzen Pilsen'], 'Usti Nad Labem': 'Ústí nad Labem' },
  Denmark: { København: ['Copenhagen', 'Kobenhavn København'], Århus: 'Aarhus' },
  Egypt: { 'Bur Said': 'Port Said', Dumyat: 'Damietta' },
  Ethiopia: { Awasa: 'Hawassa', Dese: 'Dessie', Nazret: 'Adama' },
  Fiji: { Nandi: 'Nadi' },
  France: { 'St.-Denis': ['Saint-Denis', 'St Denis'] },
  Germany: { Nürnberg: 'Nuremberg' },
  Greece: {
    Hania: 'Chania',
    Hios: 'Chios',
    Ioanina: ['Ioannina', ''],
    Iraklio: 'Heraklion',
    Kerkira: ['Corfu', 'Kerkyra'],
    Komatini: ['Komotini', ''],
    Mitilini: 'Mytilene',
    Patra: 'Patras',
    Pirgos: 'Pyrgos',
    Rodos: 'Rhodes',
    Seres: 'Serres',
    Sparti: 'Sparta',
  },
  Guam: { Agana: 'Hagåtña' },
  India: { Allahabad: 'Prayagraj', Haora: 'Howrah', Nasik: 'Nashik', Sholapur: 'Solapur', Vishakhapatnam: 'Visakhapatnam' },
  Indonesia: { Bandjarmasin: 'Banjarmasin' },
  Iraq: { 'Az Aubayr': ['Az Zubayr', ''], Irbil: 'Erbil' },
  Ireland: { Muineachan: 'Monaghan', 'Ros Comain': 'Roscommon' },
  Jordan: { 'Al Aqabah': 'Aqaba', 'Az Zarqa': 'Zarqa' },
  Kazakhstan: { Aqtobe: 'Aktobe', 'Nur-Sultan': 'Astana', Oostanay: ['Kostanay', ''], Qaraghandy: 'Karaganda', Qyzylorda: 'Kyzylorda' },
  Kosovo: { Pec: 'Peja' },
  Laos: { Louangphrabang: 'Luang Prabang', Pakxe: 'Pakse' },
  Latvia: { Liepaga: ['Liepāja', 'Liepaja'] },
  Lebanon: { Saida: 'Sidon', Ṭarābulus: 'Tripoli' },
  Libya: { Banghazi: 'Benghazi', Darnah: 'Derna', Surt: 'Sirte', Tubruq: 'Tobruk' },
  Malaysia: { Kelang: 'Klang' },
  Mexico: { 'Ciudad Obregon': 'Ciudad Obregón', Tehuacan: 'Tehuacán' },
  Morocco: { 'Ad Dakhla': 'Dakhla', Goulimine: 'Guelmim' },
  Pakistan: { Sialkote: ['Sialkot', ''] },
  Palestine: { 'Al Khalil': 'Hebron' },
  Romania: { 'Rimnicu Vilcea': 'Râmnicu Vâlcea', 'Tirgu Mures': 'Târgu Mureș' },
  Russia: { Rostov: ['Rostov-on-Don', ''] },
  'Saudi Arabia': { 'At Taif': 'Taif', Makkah: 'Mecca' },
  'South Korea': { Songnam: 'Seongnam' },
  Spain: { Castello: 'Castellón', 'La Coruña': 'A Coruña' },
  'Sri Lanka': { Puttalan: ['Puttalam', ''] },
  Sudan: { 'Al-Ubayyid': 'El Obeid' },
  Sweden: { Göteborg: ['Gothenburg', 'Goteborg Göteborg'] },
  Switzerland: { Luzern: 'Lucerne', 'Saint Gallen': 'St. Gallen' },
  Syria: { 'Ar Raqqah': 'Raqqa', 'Dayr az Zawr': 'Deir ez-Zor', Hamah: 'Hama' },
  Tunisia: { Qairouan: ['Kairouan', ''], 'Sdid Bouzid': ['Sidi Bouzid', ''] },
  Turkey: { Corum: 'Çorum', Icel: 'Mersin', Samandagi: 'Samandağ' },
  Ukraine: {
    Khmelnytskyy: 'Khmelnytskyi',
    Kirovohrad: 'Kropyvnytskyi',
    'Kryvyy Rih': 'Kryvyi Rih',
    Makiyivka: 'Makiivka',
    Mykolayiv: 'Mykolaiv',
    Odessa: 'Odesa',
    Vinnytsya: 'Vinnytsia',
    Zaporizhzhya: 'Zaporizhzhia',
  },
  'United Arab Emirates': { 'Al Ayn': 'Al Ain', 'Al Fujayrah': 'Fujairah', 'Ras al Khaymah': 'Ras Al Khaimah' },
  'United States of America': { 'Washington,  D.C.': ['Washington, D.C.', ''] },
  Uzbekistan: { Fargona: 'Fergana', Qoqon: 'Kokand' },
};

const COUNTRY_NAMES = { 'Necw Zealand': 'New Zealand', 'Macau S.A.R': 'Macau', 'Hong Kong S.A.R.': 'Hong Kong' };
const OTHER_PLACES = { "Rostov|Yaroslavl'": 'Rostov', 'Niamey|Maradi': 'Maradi' };
const VILLAGES = new Set(['Crato|Amazonas', 'Mazatlán|Sonora', 'Nakhodka|Yamal-Nenets', 'Natal|Amazonas', 'Noginsk|Evenk', 'Vila Velha|Amapi']);
const TWINS = new Set(['Bandar Lampung|105.2681']);

const tidy = (text) => (text ?? '').replace(/\p{Cf}/gu, '').replaceAll('`', "'").trim();
const garbled = (text) => /\?|(^|\s)\p{Lu}{2}\p{Ll}|StMng/u.test(text);

export function cityRow([name, plainName, regionName, countryName, longitude, latitude, people]) {
  const own = tidy(name);
  if (!own || TWINS.has(`${own}|${longitude}`)) return null;
  const country = tidy(regionName) === 'Crimea' ? 'Ukraine' : tidy(COUNTRY_NAMES[countryName] ?? countryName);
  const spot = `${own}|${tidy(regionName)}`;
  const found = OTHER_PLACES[spot] ? [OTHER_PLACES[spot], ''] : COMMON_NAMES[country]?.[own];
  const plain = tidy(plainName);
  const [common, alias] = Array.isArray(found) ? found : found ? [found, [...new Set([own, plain])].filter(Boolean).join(' ')] : [own, plain];
  const region = garbled(regionName ?? '') ? '' : tidy(regionName);
  return [common, alias === common ? '' : alias, region === common || region === own ? '' : region, country, longitude, latitude, VILLAGES.has(spot) ? 0 : people];
}
