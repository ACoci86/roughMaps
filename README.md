<p align="center">
  <img src="public/logo.svg" alt="roughMaps logo" width="120" />
</p>

<h1 align="center">roughMaps</h1>

<p align="center">Turn any place into a hand-drawn map, right in your browser.</p>

<p align="center"><b><a href="https://roughmaps.pages.dev">roughmaps.pages.dev</a></b> · <a href="https://roughmaps.pages.dev/app">Open the app</a></p>

<p align="center">
  <img src="docs/looks.gif" alt="Twelve of the looks, from a watercolor of Venice to a treasure map of Dubrovnik" width="880" />
</p>

Pick a place you love, like the street where you grew up, the town where you met someone or the valley you hiked last summer, and roughMaps redraws it as if somebody sat down with a pen and sketched it for you. You choose how it looks, add your own pins and routes, and download it ready to print, frame or share.

It's free, there's no account, and everything happens in your browser.

You can also install it like an app, so it opens from your phone's home screen or your computer's app list. In Chrome or Edge, use the **Install app** button at the top (on a phone it is inside **Menu**). On an iPhone, tap Share and then **Add to Home Screen**.

## <img src="docs/icons/examples.svg" width="32" height="32" alt="" /> A few examples

<table>
  <tr>
    <td><img src="public/gallery/hallstatt.webp" alt="Hallstatt in watercolor" width="260" /></td>
    <td><img src="public/gallery/lower-manhattan.webp" alt="Lower Manhattan in pop art with buildings in 3D" width="260" /></td>
    <td><img src="public/gallery/geirangerfjord.webp" alt="The Geirangerfjord in atlas colours" width="260" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Hallstatt, Watercolor</sub></td>
    <td align="center"><sub>Lower Manhattan, Pop art in 3D</sub></td>
    <td align="center"><sub>Geirangerfjord, Atlas</sub></td>
  </tr>
  <tr>
    <td><img src="public/gallery/italy.webp" alt="Italy as an old hand-coloured map" width="260" /></td>
    <td><img src="public/gallery/where-i-have-been.webp" alt="A world map with the visited countries coloured in" width="260" /></td>
    <td><img src="public/gallery/our-irish-road-trip.webp" alt="Ireland with a road trip drawn on it" width="260" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Italy, a whole country</sub></td>
    <td align="center"><sub>Where I have been, countries you visited</sub></td>
    <td align="center"><sub>Our Irish road trip, a route with pins</sub></td>
  </tr>
</table>

You'll find more than 150 of these in the **Gallery** inside the app, sorted into cities, towns, buildings in 3D, mountains, countries and trips. Click one and it opens, ready to tweak.

## <img src="docs/icons/how.svg" width="32" height="32" alt="" /> How it works

roughMaps doesn't trace or filter a picture of a map. It works with the map data itself. Roads, rivers, parks and buildings come in from [OpenStreetMap](https://www.openstreetmap.org) as real shapes rather than pixels, and every one of them gets drawn again from scratch.

Here's roughly what happens each time the map stops moving:

1. **The shapes are tidied up.** The map arrives cut into square tiles, so a lake or a park can be split into pieces. Pieces that touch are joined back into one shape. Outlines are then simplified with the Ramer-Douglas-Peucker algorithm, so a line doesn't follow every tiny bump the way a surveyor would, but the way a person with a pen would.
2. **Everything is drawn by hand.** [Rough.js](https://roughjs.com) draws each line as a slightly wobbly curve and fills areas with hatching instead of flat colour. For every shape roughMaps works out its main direction, so the hatching follows it. That's why the strokes in a river run along the water instead of across it.
3. **The little extras are placed.** Trees are scattered on a loose grid inside parks and woods, with a bit of randomness so they don't look planted in rows. Street names are placed letter by letter along the curve of the road, and every label is checked against the others, the icons and the compass, so nothing overlaps.
4. **Hills are added when you want them.** For terrain, roughMaps fetches elevation tiles and turns the heights into contour lines by tracing every place that sits at the same height. Hachures are short strokes pointing straight downhill, thicker where it's steep and lighter on slopes facing the light, like on old military maps.

None of this runs on a server. Your browser does all the work, so whatever you make never leaves your computer until you download it.

## <img src="docs/icons/compass.svg" width="32" height="32" alt="" /> Making a map

The side panel has five tabs. You can go through them in order or jump around, and the map redraws as you change things.

### <img src="docs/icons/place.svg" width="26" height="26" alt="" /> Map

First pick what you want to map:

- **City or town:** search for a city, a street or a landmark, or press **Use my location**.
- **Country or region:** a whole-country map with its capital, which makes a nice travel poster. A region, a state or a county, like Tuscany, Texas or Kerry, works the same way.
- **Countries I've visited:** a map of the whole world. Click the countries you have been to, or type their names, and they fill with colour.

You can go back and forth between the three, and each one remembers where you left it.

Drag the map to move it and scroll or pinch to zoom. **How much to show** jumps between the whole place and a close up. The rotate slider turns the map if your street runs at an awkward angle.

The bar under the map has undo and redo, zoom, **Lock map** and **Plain map**. The lock helps on a phone: it stops the map from moving when you touch it, so it stays put while you scroll the page or place pins.

### <img src="docs/icons/look.svg" width="26" height="26" alt="" /> Style

This is where the fun is. There are 55 looks, grouped so they're easy to browse:

- **Pen and pencil:** ink, ballpoint, charcoal, engraving, kraft paper and more
- **Colour:** watercolor, crayon, highlighter, picture book, paper cut
- **Print:** risograph, newsprint, Bauhaus, ukiyo-e, cyanotype
- **Old maps:** vintage paper, treasure map, nautical chart, survey sheet
- **Outdoors:** trekking map, military map, orienteering, field notebook, alpine, ski map and atlas
- **Dark:** blueprint, chalkboard, starry night, stained glass

Below the looks you can change how rough the lines are, from neat to wild. Some looks let you pick the pencil colour. **Change lines and fills** has finer controls for outlines, roads, hatching and the fill pattern. You can also give water, parks, woods, sand and buildings their own pattern, such as waves on the sea or bricks on the buildings, and make each one sparser or denser.

### <img src="docs/icons/details.svg" width="26" height="26" alt="" /> Layers

This tab decides what the map shows. Each thing has its own row with a switch, and an arrow when there is more to choose. What only works on other kinds of map waits in a fold at the bottom.

On every map:

- **Names** turns street and place names on and off. You can change their size and font, and decide whether the letters wobble like handwriting.
- **Language** (under Names) picks which version of each name to show. Places like Hong Kong write names in two languages at once, such as "中環 Central". You can keep both, show only the Latin letters ("Central") or only the local writing ("中環"), or ask for English, Italian, French, German, Spanish or Portuguese. Where a name has no translation, the map uses the Latin letters. Country maps have one version of each name.
- **Shore lines** draw a few wavy lines along coasts and lakes, like on old sea charts.
- **Hide one name or drawing**: click it on the map, then press **Hide**. You can bring it back from the list in this tab. On the world map, press **Pick names to hide** first, because there a click colours a country.

On city and town maps:

- **Small drawings** are the little trees and the café or museum icons.
- **Hills** adds contour lines, slope strokes or both. Outdoor styles switch it on for you. **Ridgelines** draw the land as rows of lines that rise over hills and mountains, so the peaks stand up like a silhouette.
- **3D buildings** draws buildings as little blocks, as tall as they really are. You choose how much the map tilts.
- **Farm fields** draws the farmland, each field hatched its own way like a hand-drawn countryside. Where farmland is mapped as one big area, it is cut into fields along the roads and farm tracks.

On country maps:

- **Regions, states or counties** adds thin lines and names for the parts inside a country. It starts switched off.
- **Mountains and deserts** puts small peaks, sand dots and their names on the map. Big ice sheets and glaciers are drawn too.

### <img src="docs/icons/add.svg" width="26" height="26" alt="" /> Add

This is where you make it yours. Press a row, then click the map. A dark bar over the map tells you what to do next:

- **Pin** with a short note, like "we met here", in five shapes and any colour. Drag a pin to move it, or click it to change it.
- **Route** you click point by point. **Kilometre marks** put small numbers along the way. For your longest route you can add a **height chart**: a small hand-drawn chart with the distance, the total climb and the highest point.
- **Coloured building** fills a building with colour, for example your first flat or the place you got married. On a country map it fills a country.
- **Border** finds the real edge of a town or a neighbourhood, draws it in colour and makes everything around it paler.
- **From a file**: **GPX** from your watch or hiking app, or **KML and KMZ** from Google My Maps. Places in the file become pins.

Everything you add is listed under **On your map**. Press the pen to change something, or the bin to remove it.

### <img src="docs/icons/poster.svg" width="26" height="26" alt="" /> Poster

Everything about the sheet itself:

- **Title** in 15 hand-picked fonts (handwriting, classic serif, an army stencil), any of the 1,900 Google Fonts or single-line Hershey fonts made for pen plotters, placed at the bottom, at the top or in one of two corners, with the coordinates underneath if you like
- **Compass and scale bar**, and an optional **double frame**
- **Where it is**: a small map of the country in the corner, with a dot on your place
- **Paper** in lots of sizes:
  - Print: A5, A4, A3, A2, postcard and a 30 cm square
  - US print: Letter, Tabloid and a 4 × 6 postcard
  - Ready-made frames: 13 × 18 cm, 20 × 30 cm, 30 × 40 cm, 40 × 50 cm, 50 × 70 cm, 70 × 100 cm, 8 × 10 in, 11 × 14 in, 16 × 20 in, 18 × 24 in and 24 × 36 in
  - Screens: phone and iPad wallpapers, 1080p, 1440p and 4K desktops
  - Social: Instagram post, Instagram story and a square post
  - Or type your own size in millimetres or inches
- **Portrait or landscape**
- **Print options**: the print resolution (150, 200 or 300 DPI), a **3 mm bleed** so print shops can trim the edges cleanly, the map credit, and clean straight lines for the extras

## <img src="docs/icons/download.svg" width="32" height="32" alt="" /> Downloading

The **Download** button gives you:

| Format | Good for |
|---|---|
| PNG image | Sharing, wallpapers, quick prints |
| SVG vector | Editing in Illustrator, Inkscape or Figma at any size |
| SVGZ compressed | The same SVG, much smaller |
| PDF document | Sending to a print shop, with trim marks if you added bleed |
| Laser / plotter SVG | Laser engravers, cutters and pen plotters: plain lines, text turned into outlines, and a cut line around the edge, each in its own colour |

**Save for later**, at the top of the page, gives you a tiny file that reopens your exact map. **Open saved map**, next to it, opens it again. On a phone both are inside **Menu**.

## <img src="docs/icons/keys.svg" width="32" height="32" alt="" /> Handy shortcuts

- <kbd>/</kbd> jumps to the search box
- <kbd>L</kbd> locks or unlocks the map
- <kbd>Ctrl</kbd> + <kbd>Z</kbd> undoes your last change, whether that was a setting, a pin, moving the map or changing the paper, and <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> redoes it (there are buttons for this under the map too)
- <kbd>Esc</kbd> stops adding a pin, a route or a highlight

## <img src="docs/icons/run.svg" width="32" height="32" alt="" /> Run it yourself

You'll need [Node.js](https://nodejs.org). Then:

```bash
npm install
npm run dev
```

and open the address it prints. The landing page is at `/` and the app itself at `/app`. `npm run build` makes a version of both that you can put on any static host.

roughMaps is written in TypeScript with [Vite](https://vite.dev). [MapLibre GL](https://maplibre.org) shows the map you move around, and [Rough.js](https://roughjs.com) does the hand-drawn part.

## <img src="docs/icons/credits.svg" width="32" height="32" alt="" /> Credits

roughMaps stands on a lot of open data that people share for free:

- Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright)
- Map tiles by [OpenFreeMap](https://openfreemap.org) © [OpenMapTiles](https://www.openmaptiles.org)
- Countries, seas, mountains, lakes and rivers from [Natural Earth](https://www.naturalearthdata.com)
- Elevation from [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), built from USGS, Copernicus and other open data
- Fonts from [Google Fonts](https://fonts.google.com), all under open font licenses
- Single-line plotter fonts: the Hershey Fonts were originally created by Dr. A. V. Hershey while working at the U. S. National Bureau of Standards. The format of the font data was originally created by James Hurt, Cognition, Inc.

Every map you download carries the OpenStreetMap credit, plus the elevation credit when terrain is shown. You can switch it off for maps you keep to yourself, but leave it on if you share, post or sell the map, since the OpenStreetMap license asks for it.

## <img src="docs/icons/license.svg" width="32" height="32" alt="" /> License

roughMaps is made by Alessio Coci and released under the [MIT License](LICENSE).

You're welcome to use it, change it and build on it. If you share or publish your own version, please keep the copyright notice and credit roughMaps by Alessio Coci, with a link back to this project.
