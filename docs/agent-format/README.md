# Writing Cell Map Designer files outside the app

The format document is published with the site, so agents and people can read it
without going through GitHub. The files live in `public/`:

| Served at `/cellmapdesigner/…`              | Source                                               | For                                      |
| ------------------------------------------- | ---------------------------------------------------- | ---------------------------------------- |
| `llms.txt`                                  | [`public/llms.txt`](../../public/llms.txt)           | agents: index in the llms.txt convention |
| `llms-full.txt`                             | [`public/llms-full.txt`](../../public/llms-full.txt) | agents: the full format document         |
| `agents.html`                               | [`public/agents.html`](../../public/agents.html)     | people: the same document, laid out      |
| `agent-format/cellmap-features.schema.json` | [`public/agent-format/`](../../public/agent-format/) | JSON Schema of the features file         |
| `agent-format/example.geojson`              | [`public/agent-format/`](../../public/agent-format/) | example file                             |

`public/llms-full.txt` is the one copy of the document: `agents.html` loads and
renders it in the browser. The command-line tool is
[`scripts/cellmap.js`](../../scripts/cellmap.js).
