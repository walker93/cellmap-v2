// Checks for map files written by hand or by an AI agent, before they are opened.
//
// The app's importers trust what they read: loadFeatures (towerState.js) does not
// run validateTowerFields, so a cell with a string radius or a missing opacity
// opens without complaint and simply draws no sector. That is fine for files
// the app wrote itself and a trap for anything else. This module says, in words an agent can act on, what is wrong with a
// file and where — see docs/agent-format.md for the format itself.
//
// Pure and DOM-free: the same checks serve the test suite and scripts/cellmap.js.
// It deliberately reuses the form's own rules (validateTowerFields,
// validateCellIdentity) so a file that passes here holds values the form would
// also have accepted.
import { validateTowerFields } from '../towerFeature.js';
import { PROJECT_FORMAT, PROJECT_FORMAT_VERSION } from './projectFormat.js';

const GEOMETRY_TYPES = ['Point', 'LineString', 'Polygon'];
const HEX_COLOR = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

// The tower fields as the marker stores them. The CSV columns and the form use
// lower-case names for the same values, which is the single most likely mistake
// in a hand-written file, so each wrong spelling is named back with its fix.
const CELL_KEY_MISSPELLINGS = {
    radius: 'Radius',
    angle1: 'Angle1',
    angle2: 'Angle2',
    desc: 'description',
    cellid: 'cellId',
    celltype: 'cellType',
};
const IDENTITY_KEYS = ['cellId', 'lac', 'mcc', 'mnc'];
const BOOLEAN_KEYS = ['gradient', 'rings', 'hidden'];

function isObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isLonLat(position) {
    return (
        Array.isArray(position) &&
        position.length >= 2 &&
        typeof position[0] === 'number' &&
        typeof position[1] === 'number' &&
        position[0] >= -180 &&
        position[0] <= 180 &&
        position[1] >= -90 &&
        position[1] <= 90
    );
}

function where(index, feature) {
    const id = isObject(feature) && typeof feature.id === 'string' ? ` (id "${feature.id}")` : '';
    return `features[${index}]${id}`;
}

function checkGeometry(geometry, report) {
    if (!isObject(geometry) || !GEOMETRY_TYPES.includes(geometry.type)) {
        report.error(`geometry.type must be one of ${GEOMETRY_TYPES.join(', ')}.`);
        return;
    }
    const { type, coordinates } = geometry;
    if (type === 'Point') {
        if (!isLonLat(coordinates)) {
            report.error(
                'a Point needs coordinates [longitude, latitude]: two numbers, longitude ' +
                    'from -180 to 180 first, then latitude from -90 to 90.',
            );
        }
    } else if (type === 'LineString') {
        if (!Array.isArray(coordinates) || coordinates.length < 2 || !coordinates.every(isLonLat)) {
            report.error('a LineString needs at least two valid [longitude, latitude] positions.');
        }
    } else if (
        !Array.isArray(coordinates) ||
        coordinates.length === 0 ||
        !coordinates.every(
            (ring) => Array.isArray(ring) && ring.length >= 4 && ring.every(isLonLat),
        )
    ) {
        report.error(
            'a Polygon needs coordinates [[[lon, lat], ...]]: rings of at least four ' +
                'positions, the last one equal to the first.',
        );
    }
}

function checkColorAndOpacity(p, report, { required }) {
    const complain = required ? report.error : report.warn;
    if (p.fill === undefined) {
        complain(
            required
                ? 'properties.fill is required: a hex colour such as "#ff0000".'
                : 'properties.fill is missing; set a hex colour such as "#ff0000".',
        );
    } else if (typeof p.fill !== 'string' || !HEX_COLOR.test(p.fill)) {
        report.error('properties.fill must be a hex colour such as "#ff0000".');
    }

    if (p.opacity === undefined) {
        complain(
            required
                ? 'properties.opacity is required: a number from 0 to 1 (0.2 is the usual value).'
                : 'properties.opacity is missing.',
        );
    } else if (typeof p.opacity !== 'number' || !(p.opacity >= 0 && p.opacity <= 1)) {
        report.error('properties.opacity must be a number from 0 to 1.');
    }
}

function checkCell(feature, report) {
    const p = feature.properties;

    if (!feature.geometry || feature.geometry.type !== 'Point') {
        report.error('a cell (properties.marker "cell") must be a Point.');
        return;
    }

    const misspelled = new Set();
    for (const [wrong, right] of Object.entries(CELL_KEY_MISSPELLINGS)) {
        if (wrong in p && !(right in p)) {
            report.error(`properties.${wrong} is not read; the key is "${right}".`);
            misspelled.add(right);
        }
    }

    for (const key of ['Radius', 'Angle1', 'Angle2']) {
        if (p[key] === undefined) {
            if (misspelled.has(key)) continue;
            report.error(`properties.${key} is required.`);
        } else if (typeof p[key] !== 'number') {
            report.error(`properties.${key} must be a number, not ${typeof p[key]}.`);
        }
    }

    for (const key of IDENTITY_KEYS) {
        if (p[key] !== undefined && typeof p[key] !== 'string') {
            report.warn(
                `properties.${key} should be a string: as a number, leading zeros ` +
                    '(an MNC of "01", say) are lost.',
            );
        }
    }

    checkColorAndOpacity(p, report, { required: true });

    if (p.icon !== undefined) {
        report.warn('properties.icon is ignored on a cell; cells always use the tower icon.');
    }

    const [lon, lat] = feature.geometry.coordinates || [];
    const { errors } = validateTowerFields({
        lat,
        lon,
        radius: p.Radius,
        angle1: p.Angle1,
        angle2: p.Angle2,
        cellId: p.cellId,
        lac: p.lac,
        mcc: p.mcc,
        mnc: p.mnc,
        cellType: p.cellType,
    });
    // Coordinates were already checked with the geometry, and missing or
    // non-numeric tower fields above, in terms of the key to fix: the form's
    // messages for the same fields would only say it twice.
    const repeats = [/^(Latitude|Longitude)/];
    if (['Radius', 'Angle1', 'Angle2'].some((k) => typeof p[k] !== 'number')) {
        repeats.push(/^(Radius|Start angle|End angle)/);
    }
    for (const message of errors) {
        if (!repeats.some((pattern) => pattern.test(message))) report.error(message);
    }
}

function checkPoi(feature, report, icons) {
    const p = feature.properties;

    if ('Radius' in p || 'Angle1' in p || 'radius' in p) {
        report.warn(
            'this has cell fields but no properties.marker "cell", so it opens as a ' +
                'point of interest with no coverage sector.',
        );
    }

    checkColorAndOpacity(p, report, { required: false });

    if (p.icon !== undefined && icons) {
        const entry = icons[p.icon];
        if (!entry) {
            report.error(
                `properties.icon "${p.icon}" is not in the icon catalogue ` +
                    '(public/images/icons/icons.json).',
            );
        } else if (p.icon_category !== entry.category) {
            report.warn(
                `properties.icon_category should be "${entry.category}" for icon "${p.icon}".`,
            );
        }
    }
    if (p.icon !== undefined && feature.geometry && feature.geometry.type !== 'Point') {
        report.warn('properties.icon is only drawn on a Point.');
    }
}

/**
 * Check a FeatureCollection meant to be opened in the app, as a .geojson file or
 * as the features.geojson inside a .cellmap.
 *
 * @param {object} collection The parsed GeoJSON.
 * @param {{icons?: object}} [options] `icons` is the parsed icons.json; without it
 *   icon names are not checked.
 * @returns {{errors: string[], warnings: string[]}} Errors stop the file from
 *   opening or drawing correctly; warnings are worth a look but harmless.
 */
export function validateFeatureCollection(collection, { icons } = {}) {
    const errors = [];
    const warnings = [];

    if (!isObject(collection) || collection.type !== 'FeatureCollection') {
        errors.push('The file must be a GeoJSON object with "type": "FeatureCollection".');
        return { errors, warnings };
    }
    if (!Array.isArray(collection.features)) {
        errors.push('"features" must be an array.');
        return { errors, warnings };
    }

    const seen = new Map();
    collection.features.forEach((feature, index) => {
        const at = where(index, feature);
        const report = {
            error: (message) => errors.push(`${at}: ${message}`),
            warn: (message) => warnings.push(`${at}: ${message}`),
        };

        if (!isObject(feature) || feature.type !== 'Feature') {
            report.error('must be an object with "type": "Feature".');
            return;
        }

        // The app copes with both of these (it makes up an id; see withUsableIds in
        // towerState.js), but a file with its own unique ids is one that can be
        // extracted, edited and packed again with every feature still recognisable.
        const id = typeof feature.id === 'number' ? String(feature.id) : feature.id;
        if (typeof id !== 'string' || id.trim() === '') {
            report.warn(
                'has no "id"; the app will make one up. Give each feature a unique ' +
                    'string id so it can be found again when the file is edited.',
            );
        } else if (seen.has(id)) {
            report.warn(
                `has the same id as features[${seen.get(id)}]; the app will give this ` +
                    'one a new id. Make the ids unique.',
            );
        } else {
            seen.set(id, index);
        }

        checkGeometry(feature.geometry, report);

        if (!isObject(feature.properties)) {
            report.error('needs a "properties" object.');
            return;
        }
        for (const key of BOOLEAN_KEYS) {
            if (key in feature.properties && typeof feature.properties[key] !== 'boolean') {
                report.error(`properties.${key} must be true or false.`);
            }
        }

        if (feature.properties.marker === 'cell') {
            checkCell(feature, report);
        } else {
            checkPoi(feature, report, icons);
        }
    });

    return { errors, warnings };
}

/**
 * Check a .cellmap manifest.json. Overlay entries are only checked for shape
 * here; whether the archive holds them is for whoever has the archive open.
 *
 * @param {object} manifest The parsed manifest.json.
 * @returns {{errors: string[], warnings: string[]}}
 */
export function validateManifest(manifest) {
    const errors = [];
    const warnings = [];

    if (!isObject(manifest)) {
        errors.push('manifest.json must be a JSON object.');
        return { errors, warnings };
    }
    if (manifest.format !== PROJECT_FORMAT) {
        errors.push(`manifest.json: "format" must be "${PROJECT_FORMAT}".`);
    }
    if (
        !Number.isInteger(manifest.formatVersion) ||
        manifest.formatVersion < 1 ||
        manifest.formatVersion > PROJECT_FORMAT_VERSION
    ) {
        errors.push(
            `manifest.json: "formatVersion" must be a whole number from 1 to ` +
                `${PROJECT_FORMAT_VERSION}.`,
        );
    }

    if (manifest.display !== undefined) {
        const d = manifest.display;
        if (!isObject(d)) {
            errors.push('manifest.json: "display" must be an object.');
        } else {
            if (
                d.ringInterval !== undefined &&
                !(typeof d.ringInterval === 'number' && d.ringInterval > 0)
            ) {
                warnings.push(
                    'manifest.json: display.ringInterval must be a positive number of ' +
                        'kilometres; the app will choose one instead.',
                );
            }
            if (
                d.ringOpacity !== undefined &&
                !(typeof d.ringOpacity === 'number' && d.ringOpacity >= 0 && d.ringOpacity <= 1)
            ) {
                warnings.push(
                    'manifest.json: display.ringOpacity must be from 0 to 1; the default ' +
                        'is used instead.',
                );
            }
            if (d.ringLabels !== undefined && typeof d.ringLabels !== 'boolean') {
                warnings.push('manifest.json: display.ringLabels should be true or false.');
            }
        }
    }

    if (manifest.overlays !== undefined) {
        if (!Array.isArray(manifest.overlays)) {
            errors.push('manifest.json: "overlays" must be an array.');
        } else {
            manifest.overlays.forEach((overlay, index) => {
                if (!isObject(overlay) || typeof overlay.entry !== 'string') {
                    warnings.push(
                        `manifest.json: overlays[${index}] has no "entry" path and is skipped.`,
                    );
                }
            });
        }
    }

    return { errors, warnings };
}
