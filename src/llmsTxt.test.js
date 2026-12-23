import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// llms.txt and llms-full.txt are served from public/ and link to each other, to
// the schema, the example and the icon catalogue by absolute URL, so the links
// still work when the text is pasted somewhere else. Nothing else would notice
// if one of those files moved: this maps every link into the site back onto
// public/ and checks the file is there.
const SITE = 'https://alexcortinovis.tech/cellmapdesigner/';

function siteLinks(file) {
    const text = readFileSync(resolve('public', file), 'utf8');
    const urls = text.match(/https:\/\/alexcortinovis\.tech\/cellmapdesigner\/[^\s)>"']*/g) || [];
    return [...new Set(urls.map((url) => url.replace(/[.,;:]+$/, '')))];
}

describe.each(['llms.txt', 'llms-full.txt'])('%s', (file) => {
    it('links only to files the site serves', () => {
        const links = siteLinks(file);
        expect(links.length).toBeGreaterThan(0);
        for (const url of links) {
            const path = url.slice(SITE.length).split('#')[0];
            // the bare site URL is the app itself, index.html at the repo root
            const target = path === '' ? resolve('index.html') : resolve('public', path);
            expect(existsSync(target), `${url} -> ${target}`).toBe(true);
        }
    });
});

describe('llms.txt', () => {
    it('follows the llms.txt layout: a title, then a one-line summary', () => {
        const lines = readFileSync(resolve('public/llms.txt'), 'utf8').split('\n');
        expect(lines[0]).toMatch(/^# \S/);
        expect(lines.find((line) => line.trim() !== '' && line !== lines[0])).toMatch(/^> \S/);
    });
});

describe('agents.html', () => {
    it('is linked from the footer of the app', () => {
        const footer = readFileSync(resolve('index.html'), 'utf8').split('<footer>')[1];
        expect(footer).toContain('href="agents.html"');
    });
});

describe('wrangler.jsonc', () => {
    // See the comments in wrangler.jsonc: behind the /cellmapdesigner/ proxy a
    // redirect from this Worker escapes to the other site, and the default HTML
    // handling redirects /agents.html to /agents. That is how the footer link
    // first went live as a 404.
    it('serves pages under their exact path, without redirects', () => {
        const config = readFileSync(resolve('wrangler.jsonc'), 'utf8');
        expect(config).toMatch(/"html_handling":\s*"none"/);
        expect(config).toMatch(/"not_found_handling":\s*"single-page-application"/);
    });
});
