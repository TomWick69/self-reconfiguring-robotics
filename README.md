# Self-reconfiguring robotics

Robots made of equal modules that rebuild themselves: 3D simulators, study guides and research papers.

By **Ritvik Srivastava** ([@TomWick69](https://github.com/TomWick69)). The website is [tomwick69.github.io/self-reconfiguring-robotics](https://tomwick69.github.io/self-reconfiguring-robotics/).

![A swarm of hexagonal modules climbs over a wall](projects/navigation/pictures/crossing.png)

## Projects

| Project | What it is about | Simulators | Guides | Papers |
| --- | --- | --- | --- | --- |
| **[Navigation](projects/navigation/)** | Finding a way past walls, gaps and stairs, and changing shape when it helps | [Morph Lab](projects/navigation/Morph%20Lab.html), [Robot Atlas](projects/navigation/Robot%20Atlas.html), [Crossing](projects/navigation/Crossing.html) | [6 study guides](projects/navigation/guides/) | [5 papers](projects/navigation/papers/) |

New here? Read the [start guide](projects/navigation/guides/guide.pdf). It has five pages in easy language.

## Folders

```
site/                  builds the website from all projects
projects/
  navigation/
    project.json       what the website shows about this project
    *.html             simulators, each one a single offline file
    guides/            study guides, PDF and LaTeX
    papers/            research papers, PDF and LaTeX
    models/            3D files
    pictures/          screenshots
    src/ tests/        code of the simulators and its tests
    research/          studies, drawing scripts and figures
    results/           tables with all results
    examples/          missions to load into a simulator
```

## Add a project

1. Create `projects/<name>/` with a `project.json`. Only `title` and `summary` are required:

   ```json
   {
     "title": "Manipulation",
     "order": 2,
     "summary": "One sentence about the project.",
     "simulators": [{ "file": "Page.html", "address": "page.html", "title": "Page", "text": "What it shows." }],
     "guides": [{ "file": "guides/start.pdf", "title": "Start here", "text": "What it explains." }],
     "papers": [{ "file": "papers/first.pdf", "title": "First paper", "text": "What it found." }]
   }
   ```

   `cover` and a `picture` for each simulator are optional paths to images. The [file of the navigation project](projects/navigation/project.json) shows everything in use.
2. If it has code, add a `package.json` with a unique `name` and the scripts `build` and `test`. The commands below then include it.
3. Add a row to the table above. The website finds the project by itself.

Projects do not depend on each other, so one can change without breaking another.

## Commands

Install Node.js 22.13 or later and Python 3, then run these in the main folder.

| Command | Purpose |
| --- | --- |
| `npm ci` | Install the development tools |
| `npm run build` | Rebuild the simulators of all projects |
| `npm test` | Test all projects. Set `PYTHON=python3` if there is no command `python` |
| `npm run test:browser` | Operate the simulators in Chrome |
| `npm run site` | Build the website into `_site/` |

A single project runs with its name, as in `npm test -w navigation`. Its own README lists more commands.

## Publish the website

Every push to `main` tests all projects and publishes the site with [this workflow](.github/workflows/site.yml). It needs one setting: **Settings → Pages → Build and deployment → Source → GitHub Actions**.
