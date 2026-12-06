---
"humanity-plus-commons": patch
---

`create-verify-skill` now has generated verify skills sign in the way users do: every journey fills and submits the app's real sign-in form. A dev-only test route may still create personas or seed their state, but never signs one in, so a broken sign-in fails the run instead of reaching production. Credentials stay out of screenshots, traces, evidence, transcripts, and errors: a scripted helper fills the field by reference, sign-in runs in a browser context that records nothing (persisting `storageState` in the git dir), and a failed fill throws an error that names only the field because Playwright's call log quotes the filled value. Journeys also take every origin and backend URL from the driver rather than deriving hosts from a cloud deployment name. Refresh treats a journey that signs in through a test route as harness drift.
