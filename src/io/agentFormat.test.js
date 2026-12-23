import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateFeatureCollection, validateManifest } from './agentFormat.js';

const icons = JSON.parse(readFileSync(resolve('public/images/icons/icons.json'), 'utf8'));
const example = () =>
    JSON.parse(readFileSync(resolve('public/agent-format/example.geojson'), 'utf8'));

const collection = (...features) => ({ type: 'FeatureCollection', features });

const cell = (props = {}, extra = {}) => ({
    type: 'Feature',
    id: 'c1',
    geometry: { type: 'Point', coordinates: [9.19, 45.46] },
    properties: {
        marker: 'cell',
        fill: '#ff0000',
        opacity: 0.2,
        Radius: 2,
        Angle1: -60,
        Angle2: 60,
        ...props,
    },
    ...extra,
});

const poi = (props = {}, extra = {}) => ({
    type: 'Feature',
    id: 'p1',
    geometry: { type: 'Point', coordinates: [9.2, 45.5] },
    properties: { name: 'POI', fill: '#00ff00', opacity: 0.5, ...props },
    ...extra,
});

const check = (fc) => validateFeatureCollection(fc, { icons });

describe('validateFeatureCollection', () => {
    it('accepts the documented example without a single remark', () => {
        expect(check(example())).toEqual({ errors: [], warnings: [] });
    });

    it('rejects anything that is not a FeatureCollection', () => {
        expect(check({ type: 'Feature' }).errors).toHaveLength(1);
        expect(check({ type: 'FeatureCollection' }).errors[0]).toMatch(/array/);
    });

    it('warns about a missing or repeated id, which the app replaces', () => {
        const { errors, warnings } = check(collection(cell({}, { id: undefined }), poi(), poi()));
        expect(errors).toEqual([]);
        expect(warnings[0]).toMatch(/^features\[0\]: has no "id"/);
        expect(warnings[1]).toMatch(/^features\[2\] \(id "p1"\): has the same id as features\[1\]/);
    });

    it('treats a numeric id like the app does, as the same id in text', () => {
        const { warnings } = check(collection(cell({}, { id: 5 }), poi({}, { id: '5' })));
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toMatch(/same id/);
    });

    it('names the right key when a cell uses the CSV spelling', () => {
        const wrong = cell({ radius: 2, Radius: undefined });
        delete wrong.properties.Radius;
        const { errors } = check(collection(wrong));
        expect(errors).toEqual([
            'features[0] (id "c1"): properties.radius is not read; the key is "Radius".',
        ]);
    });

    it('wants the tower fields as numbers, not strings', () => {
        const { errors } = check(collection(cell({ Radius: '2' })));
        expect(errors).toEqual([
            'features[0] (id "c1"): properties.Radius must be a number, not string.',
        ]);
    });

    it('applies the form rules to the values', () => {
        const { errors } = check(collection(cell({ Radius: -1, Angle2: 400, mcc: '2x2' })));
        expect(errors.join('\n')).toMatch(/Radius must be 0 or a positive number/);
        expect(errors.join('\n')).toMatch(/End angle/);
        expect(errors.join('\n')).toMatch(/MCC must be 3 digits/);
        expect(errors.join('\n')).toMatch(/MCC and MNC belong together/);
    });

    it('reports coordinates out of range once, with the order spelled out', () => {
        const { errors } = check(
            collection(cell({}, { geometry: { type: 'Point', coordinates: [45.46, 99] } })),
        );
        expect(errors).toHaveLength(1);
        expect(errors[0]).toMatch(/longitude from -180 to 180 first/);
    });

    it('requires a colour and an opacity on a cell, and only suggests them on a POI', () => {
        const bare = cell();
        delete bare.properties.fill;
        delete bare.properties.opacity;
        expect(check(collection(bare)).errors).toHaveLength(2);

        const plain = poi();
        delete plain.properties.fill;
        const result = check(collection(plain));
        expect(result.errors).toEqual([]);
        expect(result.warnings).toHaveLength(1);
    });

    it('warns about identity codes given as numbers', () => {
        const { errors, warnings } = check(collection(cell({ mcc: 222, mnc: 1 })));
        expect(errors).toEqual([]);
        expect(warnings.join('\n')).toMatch(/properties\.mnc should be a string/);
    });

    it('checks icons against the catalogue', () => {
        expect(check(collection(poi({ icon: 'usr_nope' }))).errors[0]).toMatch(
            /not in the icon catalogue/,
        );
        expect(check(collection(poi({ icon: 'usr_bar' }))).warnings[0]).toMatch(
            /icon_category should be "Hotel & Resturants"/,
        );
        // without a catalogue the name cannot be checked, so it is not
        expect(validateFeatureCollection(collection(poi({ icon: 'usr_nope' }))).errors).toEqual([]);
    });

    it('notices a cell that forgot its marker', () => {
        const forgot = cell();
        delete forgot.properties.marker;
        expect(check(collection(forgot)).warnings[0]).toMatch(/no properties.marker "cell"/);
    });

    it('wants booleans for the on/off fields', () => {
        expect(check(collection(cell({ hidden: 'no', gradient: 1 }))).errors).toHaveLength(2);
    });

    it('accepts lines and polygons as POIs, and checks their shape', () => {
        const line = poi(
            {},
            {
                id: 'l1',
                geometry: {
                    type: 'LineString',
                    coordinates: [
                        [9, 45],
                        [9.1, 45.1],
                    ],
                },
            },
        );
        const square = [
            [9, 45],
            [9.1, 45],
            [9.1, 45.1],
            [9, 45],
        ];
        const area = poi({}, { id: 'a1', geometry: { type: 'Polygon', coordinates: [square] } });
        expect(check(collection(line, area)).errors).toEqual([]);

        const broken = poi({}, { geometry: { type: 'Polygon', coordinates: [[[9, 45]]] } });
        expect(check(collection(broken)).errors[0]).toMatch(/a Polygon needs/);
        const circle = poi({}, { geometry: { type: 'Circle', coordinates: [9, 45] } });
        expect(check(collection(circle)).errors[0]).toMatch(/geometry.type must be/);
    });
});

describe('validateManifest', () => {
    it('accepts the minimal manifest', () => {
        expect(validateManifest({ format: 'cellmap-project', formatVersion: 1 })).toEqual({
            errors: [],
            warnings: [],
        });
    });

    it('rejects a wrong format marker or a version this build cannot read', () => {
        expect(validateManifest({ format: 'other', formatVersion: 1 }).errors).toHaveLength(1);
        expect(
            validateManifest({ format: 'cellmap-project', formatVersion: 2 }).errors,
        ).toHaveLength(1);
        expect(validateManifest({ format: 'cellmap-project' }).errors).toHaveLength(1);
    });

    it('only warns about display values the app would ignore anyway', () => {
        const { errors, warnings } = validateManifest({
            format: 'cellmap-project',
            formatVersion: 1,
            display: { ringInterval: 0, ringOpacity: 2, ringLabels: 'yes' },
            overlays: [{}],
        });
        expect(errors).toEqual([]);
        expect(warnings).toHaveLength(4);
    });
});
