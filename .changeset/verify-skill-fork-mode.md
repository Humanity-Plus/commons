---
"humanity-plus-commons": patch
---

`create-verify-skill` now gives a repo with a Skegmada fork manifest (`fork.config.json` or `fork.config.ts`) a fork mode, and a refresh flags a skill that lacks one. In a fork, the generated skill drives the app Skegmada already runs: it reads the preview URL and the fork's backend from `SKEGMADA_*` variables, Launch starts nothing, Cleanup stops nothing, Doctor checks the preview and backend instead of pids, and sign-in and personas work without reopening a dev-only test route. Journeys take every URL from the driver instead of building hosts from a cloud deployment name, and a fork mode counts as proven only after a run in a real fork.
