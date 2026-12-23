// The constants that name the .cellmap format, kept apart from project.js so they
// can be read outside the browser. project.js pulls in the draw store and the map,
// which only exist in a page; the agent-format validator (agentFormat.js) and the
// command-line tool in scripts/cellmap.js need to agree with it on what a manifest
// says without loading either.

/** Marker written into every manifest, so a random zip isn't mistaken for a project. */
export const PROJECT_FORMAT = 'cellmap-project';
/** The format this build writes, and the highest it knows how to read. */
export const PROJECT_FORMAT_VERSION = 1;
export const PROJECT_MIME = 'application/x-cellmap+zip';
export const PROJECT_EXTENSION = '.cellmap';

export const MANIFEST_ENTRY = 'manifest.json';
export const FEATURES_ENTRY = 'features.geojson';
export const OVERLAY_DIR = 'overlays';
