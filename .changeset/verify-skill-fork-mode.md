---
"humanity-plus-commons": patch
---

`create-verify-skill` now gives a repo with a Skegmada fork manifest (`fork.config.json` or `fork.config.ts`) a fork mode, and a refresh adds one to a skill that lacks it. In a fork, the generated skill drives the app Skegmada already runs: it reads the preview URL and the fork's backend from `SKEGMADA_*` variables, Launch starts no process, Cleanup stops nothing, and Doctor checks the preview, the backend and that the backend runs this checkout's functions instead of pids and ports. Sign-in and personas work without widening a dev-only test gate. Journeys take every URL from the driver instead of building hosts from a cloud deployment name, and a run proves only the mode it ran in, so a fork mode counts as proven only after a run in a real fork.
