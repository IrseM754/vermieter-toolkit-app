# Vermieter-Toolkit (working title)

Local-first web app that helps small German landlords produce a correct Betriebskostenabrechnung.
See `docs/SPEC.md` for the product, `CLAUDE.md` for the development rules and `TASKS.md` for the
backlog.

## Dev commands

| Command            | What it does                                                    |
| ------------------ | --------------------------------------------------------------- |
| `npm install`      | Install dependencies (also installs the pre-commit hook)       |
| `npm run dev`      | Start the dev server (http://localhost:5173)                    |
| `npm run check`    | Typecheck + lint + format check + unit/property tests (CI gate) |
| `npm test`         | Unit and property tests only                                    |
| `npm run coverage` | Tests with coverage report for `src/core`                       |
| `npm run format`   | Auto-format all files with Prettier                             |
| `npm run build`    | Production build into `dist/`                                   |

The pre-commit hook (simple-git-hooks) runs `npm run check`. If the hook is missing after a fresh
clone, run `npx simple-git-hooks` once.

## Folder structure

```
src/core/      Pure TypeScript domain logic (no React/DOM/storage/clock; enforced by ESLint)
src/core/legal Legal constants, each referencing an LR-xx entry in docs/LEGAL_RULES.md
src/storage/   Persistence (Dexie / IndexedDB)
src/pdf/       Document generation
src/ui/        React components (German UI)
tests/golden/  Golden cases: inputs + independently derived expected outputs (JSON)
tests/reference/ Naive reference implementation used to derive golden outputs
docs/          SPEC, LEGAL_RULES
scripts/       run-night.ps1 (overnight headless runner)
```
