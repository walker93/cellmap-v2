#!/usr/bin/env node
// Command-line helper for writing Cell Map Designer files outside the app — by
// hand, from a script, or by an AI agent. See public/llms-full.txt, published as /cellmapdesigner/llms-full.txt.
//
//   node scripts/cellmap.js validate <file.geojson|file.cellmap>
//   node scripts/cellmap.js pack <features.geojson> <out.cellmap> [options]
//        --base <project.cellmap>   keep that project's overlays and display settings
//        --ring-interval <km>       distance-ring spacing for the whole map
//        --ring-labels              show the ring distance labels
//   node scripts/cellmap.js extract <project.cellmap> [out.geojson]
//   node scripts/cellmap.js icons [search text]
//
// (also available as `npm run cellmap -- <command> ...`)
//
// `validate` exits with status 1 when the file has errors, so an agent can loop
// on it until the file is clean. `pack` refuses to write a project whose features
// have errors.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import JSZip from 'jszip';
import { validateFeatureCollection, validateManifest } from '../src/io/agentFormat.js';
import {
    PROJECT_FORMAT,
    PROJECT_FORMAT_VERSION,
    MANIFEST_ENTRY,
    FEATURES_ENTRY,
} from '../src/io/projectFormat.js';

const root = resolve(import.meta.dirname, '..');
const icons = JSON.parse(readFileSync(resolve(root, 'public/images/icons/icons.json'), 'utf8'));

function fail(message) {
    console.error(`error: ${message}`);
    process.exit(2);
}

function parseJson(text, label) {
    try {
        return JSON.parse(text);
    } catch (error) {
        fail(`${label} is not valid JSON: ${error.message}`);
    }
}

async function readProject(path) {
    let zip;
    try {
        zip = await JSZip.loadAsync(readFileSync(path));
    } catch (error) {
        fail(`${path} is not a zip archive: ${error.message}`);
    }
    const manifestEntry = zip.file(MANIFEST_ENTRY);
    const featuresEntry = zip.file(FEATURES_ENTRY);
    return {
        zip,
        manifest: manifestEntry
            ? parseJson(await manifestEntry.async('string'), MANIFEST_ENTRY)
            : null,
        features: featuresEntry
            ? parseJson(await featuresEntry.async('string'), FEATURES_ENTRY)
            : { type: 'FeatureCollection', features: [] },
    };
}

function printReport({ errors, warnings }, summary) {
    for (const message of errors) console.log(`ERROR    ${message}`);
    for (const message of warnings) console.log(`WARNING  ${message}`);
    if (errors.length === 0) {
        console.log(`OK: ${summary}${warnings.length ? `, ${warnings.length} warning(s)` : ''}.`);
    } else {
        console.log(`${errors.length} error(s), ${warnings.length} warning(s).`);
    }
}

function summarize(collection) {
    const features = (collection && collection.features) || [];
    const cells = features.filter((f) => f && f.properties && f.properties.marker === 'cell');
    return `${cells.length} cell(s), ${features.length - cells.length} other feature(s)`;
}

async function validate(path) {
    if (!path) fail('validate needs a file.');
    const report = { errors: [], warnings: [] };
    let collection;

    if (extname(path).toLowerCase() === '.cellmap') {
        const project = await readProject(path);
        if (!project.manifest) {
            report.errors.push(`${MANIFEST_ENTRY} is missing from the archive.`);
        } else {
            const m = validateManifest(project.manifest);
            report.errors.push(...m.errors);
            report.warnings.push(...m.warnings);
            for (const overlay of project.manifest.overlays || []) {
                if (
                    overlay &&
                    typeof overlay.entry === 'string' &&
                    !project.zip.file(overlay.entry)
                ) {
                    report.warnings.push(
                        `manifest.json lists ${overlay.entry}, which is not in the archive.`,
                    );
                }
            }
        }
        collection = project.features;
    } else {
        collection = parseJson(readFileSync(path, 'utf8'), path);
    }

    const f = validateFeatureCollection(collection, { icons });
    report.errors.push(...f.errors);
    report.warnings.push(...f.warnings);

    printReport(report, summarize(collection));
    process.exitCode = report.errors.length ? 1 : 0;
}

function option(args, name) {
    const at = args.indexOf(name);
    if (at === -1) return undefined;
    const value = args[at + 1];
    if (value === undefined || value.startsWith('--')) fail(`${name} needs a value.`);
    args.splice(at, 2);
    return value;
}

function flag(args, name) {
    const at = args.indexOf(name);
    if (at === -1) return false;
    args.splice(at, 1);
    return true;
}

async function pack(args) {
    const base = option(args, '--base');
    const ringInterval = option(args, '--ring-interval');
    const ringLabels = flag(args, '--ring-labels');
    const [input, output] = args;
    if (!input || !output) fail('pack needs <features.geojson> <out.cellmap>.');

    const collection = parseJson(readFileSync(input, 'utf8'), input);
    const report = validateFeatureCollection(collection, { icons });
    if (report.errors.length) {
        printReport(report, summarize(collection));
        fail('not packed: fix the errors above first.');
    }

    let zip = new JSZip();
    let manifest = { format: PROJECT_FORMAT, formatVersion: PROJECT_FORMAT_VERSION };
    if (base) {
        // Keep the base project's overlays (and the manifest entries that describe
        // them) and its display settings; only the features are replaced.
        const project = await readProject(base);
        const m = project.manifest ? validateManifest(project.manifest) : null;
        if (!m || m.errors.length) fail(`${base} is not a readable Cell Map Designer project.`);
        zip = project.zip;
        manifest = { ...project.manifest };
    }

    manifest.savedAt = new Date().toISOString();
    if (ringInterval !== undefined || ringLabels) {
        const interval = Number(ringInterval);
        if (ringInterval !== undefined && !(interval > 0)) {
            fail('--ring-interval must be a positive number of kilometres.');
        }
        manifest.display = {
            ...(manifest.display || {}),
            ...(ringInterval !== undefined ? { ringInterval: interval } : {}),
            ...(ringLabels ? { ringLabels: true } : {}),
        };
    }

    zip.file(FEATURES_ENTRY, JSON.stringify(collection));
    zip.file(MANIFEST_ENTRY, JSON.stringify(manifest, null, 2));
    writeFileSync(output, await zip.generateAsync({ type: 'nodebuffer' }));

    printReport(report, summarize(collection));
    console.log(`Wrote ${output}.`);
}

async function extract([input, output]) {
    if (!input) fail('extract needs a .cellmap file.');
    const { features } = await readProject(input);
    const text = JSON.stringify(features, null, 2) + '\n';
    if (output) {
        writeFileSync(output, text);
        console.log(`Wrote ${output} (${summarize(features)}).`);
    } else {
        process.stdout.write(text);
    }
}

function listIcons(words) {
    const needle = words.join(' ').toLowerCase();
    const matches = Object.values(icons).filter(
        (icon) =>
            !needle ||
            icon.value.toLowerCase().includes(needle) ||
            icon.text.toLowerCase().includes(needle) ||
            icon.category.toLowerCase().includes(needle),
    );
    for (const icon of matches) console.log(`${icon.value}\t${icon.category}`);
    console.log(
        `${matches.length} icon(s). Use the first column as "icon", the second as "icon_category".`,
    );
}

const [command, ...args] = process.argv.slice(2);
switch (command) {
    case 'validate':
        await validate(args[0]);
        break;
    case 'pack':
        await pack(args);
        break;
    case 'extract':
        await extract(args);
        break;
    case 'icons':
        listIcons(args);
        break;
    default:
        console.log(
            'Usage: node scripts/cellmap.js validate|pack|extract|icons ...\n' +
                'Format: https://alexcortinovis.tech/cellmapdesigner/llms-full.txt',
        );
        process.exitCode = command ? 2 : 0;
}
