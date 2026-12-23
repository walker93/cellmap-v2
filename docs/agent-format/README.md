# Writing Cell Map Designer files outside the app

This folder describes the files Cell Map Designer opens, precisely enough for a
script or an AI agent to write them: a handful of cells and points of interest
taken from an operator's records, ready to open on the map without typing them
into the form one by one.

| File                                                           | What it is                                                     |
| -------------------------------------------------------------- | -------------------------------------------------------------- |
| [`README.md`](README.md)                                       | This document: the format and its rules.                       |
| [`cellmap-features.schema.json`](cellmap-features.schema.json) | JSON Schema (draft 2020-12) of the features file.              |
| [`example.geojson`](example.geojson)                           | Two cells and one point of interest, every common field shown. |
| [`../../scripts/cellmap.js`](../../scripts/cellmap.js)         | Validate a file, build a `.cellmap`, list icons.               |

## Two ways in

**A GeoJSON file** opened with _Project ▸ Import GeoJSON_. This is a plain
`FeatureCollection` and is all most jobs need. An agent that cannot run code
can still write one.

**A `.cellmap` project** opened with _Project ▸ Open project_. A `.cellmap` is a
zip archive:

```
manifest.json        required: names the format
features.geojson     the same FeatureCollection as above
overlays/0.kmz       optional raster overlays, one KMZ each
```

The smallest valid manifest is:

```json
{ "format": "cellmap-project", "formatVersion": 1 }
```

Use a project when you also need overlays or the map-wide distance-ring
settings, or when you are adding to a project someone already has (see
[Adding to an existing project](#adding-to-an-existing-project)).

Both ways **replace** what is on the map when they are opened.

## Rules that matter

1. **Give every feature an `id`**: a non-empty string, unique in the file
   (`"cell-1"`, `"poi-3"`). The app makes one up for a feature that has none,
   and gives a new one to a repeated id, but the file is easier to edit again
   later when each feature keeps its own.
2. **Coordinates are `[longitude, latitude]`**, longitude first, in decimal
   degrees (WGS84). Milan is `[9.19, 45.46]`, not `[45.46, 9.19]`.
3. **Cell field names are case-sensitive**: `Radius`, `Angle1`, `Angle2` with a
   capital letter. The CSV importer uses `radius`/`angle1`/`angle2`; a features
   file does not, and a misspelled key is silently ignored by the app.
4. **Numbers are numbers** (`"Radius": 2`, not `"2"`), and **identity codes are
   strings** (`"mnc": "01"`, not `1`): an MNC of `01` is not the same as `1`.
5. **Do not write coverage sectors or distance rings.** The app draws them from
   each cell's fields every time a file is opened. Only the cell's Point goes in
   the file.
6. **Never invent a value that the source does not give.** If the records have
   no azimuth for a cell, draw it as a full circle (unless told otherwise) and
   say so in `description`. If a cell has no coordinates, leave it out and
   report it.

## Cells

A cell is a `Point` feature with `"marker": "cell"`.

| Property      | Required | Type               | Meaning                                                                |
| ------------- | -------- | ------------------ | ---------------------------------------------------------------------- |
| `marker`      | yes      | `"cell"`           | Makes the point a cell.                                                |
| `fill`        | yes      | hex colour string  | Colour of the tower icon and its sector, e.g. `"#e6194b"`.             |
| `opacity`     | yes      | number 0–1         | Sector fill opacity. `0.2` is the usual value.                         |
| `Radius`      | yes      | number ≥ 0         | Coverage radius in **kilometres**. `0` draws the tower with no sector. |
| `Angle1`      | yes      | number −360…360    | Start bearing in degrees, clockwise from north. See [Angles](#angles). |
| `Angle2`      | yes      | number −360…360    | End bearing in degrees, clockwise from north.                          |
| `name`        |          | string             | Label shown on the map.                                                |
| `description` |          | string             | Shown in the popup.                                                    |
| `gradient`    |          | boolean            | Draw the sector as a cone that fades with distance.                    |
| `rings`       |          | boolean            | Draw distance rings across this cell's sector.                         |
| `hidden`      |          | boolean            | Open the cell hidden.                                                  |
| `mcc`         |          | string, 3 digits   | Mobile Country Code (`"222"` is Italy). Give `mcc` and `mnc` together. |
| `mnc`         |          | string, 2–3 digits | Mobile Network Code, leading zeros kept (`"01"`).                      |
| `lac`         |          | string             | LAC (2G/3G) or TAC (4G/5G), 0–65535.                                   |
| `cellId`      |          | string             | Cell ID, 0–268435455.                                                  |
| `cellType`    |          | string             | One of `macro`, `micro`, `pico`, `femto`.                              |

With `mcc`, `mnc`, `lac` and `cellId` all present the popup shows the full CGI
(`222-01-12345-1234567`).

### Angles

The sector is drawn **clockwise from `Angle1` to `Angle2`**. Operator records
usually give an azimuth and a beam width instead; convert them like this:

```
Angle1 = azimuth - beamwidth / 2
Angle2 = azimuth + beamwidth / 2
```

then, if `Angle2` is over 360, subtract 360 from it.

| Records say                   | `Angle1` | `Angle2` |
| ----------------------------- | -------- | -------- |
| azimuth 120°, beam width 120° | `60`     | `180`    |
| azimuth 0°, beam width 120°   | `-60`    | `60`     |
| azimuth 350°, beam width 60°  | `320`    | `20`     |
| omnidirectional / no azimuth  | `0`      | `360`    |

Order matters: `320 → 20` is a 60° sector through north, while `20 → 320` is the
other 300°. If the records give no beam width, use the one the person asks for,
and say which in `description`; 120° is common for a three-sector site, but it
is an assumption, not a datum.

## Points of interest

Any feature without `"marker": "cell"` is a point of interest. Usually that is a
`Point`; a `LineString` or `Polygon` also works and opens as a measurement line
or area.

| Property        | Type              | Meaning                                                                    |
| --------------- | ----------------- | -------------------------------------------------------------------------- |
| `name`          | string            | Label.                                                                     |
| `description`   | string            | Shown in the popup.                                                        |
| `fill`          | hex colour string | Colour (recommended; the app uses `"#ff0000"` for points drawn by hand).   |
| `opacity`       | number 0–1        | Opacity (recommended; the app uses `0.2`).                                 |
| `icon`          | string            | Icon name from `public/images/icons/icons.json`, e.g. `"usr_bar"`.         |
| `icon_category` | string            | That icon's category, spelled as in the catalogue: `"Hotel & Resturants"`. |
| `hidden`        | boolean           | Open the point hidden.                                                     |

The icon catalogue has about 840 icons in 13 categories. Find one with:

```sh
node scripts/cellmap.js icons car
```

## Checking and building files

The command-line tool needs Node.js and a checkout of this repository with
`npm install` run once.

```sh
# check a file; exits with status 1 if it has errors
node scripts/cellmap.js validate my-map.geojson
node scripts/cellmap.js validate my-project.cellmap

# wrap a features file into a project
node scripts/cellmap.js pack my-map.geojson my-project.cellmap

# ...with a distance-ring spacing (km) and labels
node scripts/cellmap.js pack my-map.geojson my-project.cellmap --ring-interval 0.5 --ring-labels

# list icons whose name or category contains a word
node scripts/cellmap.js icons hotel
```

`npm run cellmap -- validate my-map.geojson` does the same. `validate` reports
each problem with the feature it is in and how to fix it, and checks the same
rules as the app's own form. `pack` refuses to write a project whose features
have errors.

Without the tool, the schema in
[`cellmap-features.schema.json`](cellmap-features.schema.json) catches most of
the same mistakes in any JSON Schema validator. It cannot check that ids are
unique or that an icon name exists.

### Adding to an existing project

Opening a file replaces the map, so to add a few cells to a project someone
already has, write the whole feature list again:

```sh
node scripts/cellmap.js extract case.cellmap features.geojson
# add the new features to features.geojson, with ids not already used
node scripts/cellmap.js pack features.geojson case-updated.cellmap --base case.cellmap
```

`--base` keeps that project's overlays and display settings and replaces only
its features.

## Instructions for an AI agent

This can be pasted as-is into an agent's instructions, next to this document
and the schema:

> You produce map files for Cell Map Designer, following the attached format
> document and JSON schema. From the records the user gives you, include only
> the cells and places they ask for. Write a GeoJSON `FeatureCollection`. Give
> every feature a unique string `id`. Write coordinates as
> `[longitude, latitude]`. Spell the cell fields `Radius` (km), `Angle1` and
> `Angle2` exactly, and convert azimuth and beam width to angles as the document
> shows. Keep MCC, MNC, LAC and Cell ID as strings. Never invent a coordinate,
> azimuth, beam width or radius: when one is missing, follow the document's rule
> or ask, and say in the feature's `description` what was assumed. If you can
> run code, validate the file with `node scripts/cellmap.js validate` and fix
> every error before handing it over. End with a short list of what you mapped
> and anything you left out or assumed.

## Privacy

Operator records are personal data and often subject to investigative secrecy.
Before giving them to an AI service, decide what may leave your machine: for a
map, the cell identity, coordinates and azimuth are usually enough, without
phone numbers or names.
