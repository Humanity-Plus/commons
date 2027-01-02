---
"humanity-plus-commons": patch
---

**`create-pr` shows a visible change right after the solution.** Screenshots were an aside in the reviewer notes, at the end of the description. They now go under a `## Screenshots` heading, with the same part before when it existed.

- It uses a `screenshots` skill of your own if you have one (this plugin doesn't include one), or the image hosting your repo's instructions name. With neither, it files the PR and gives you the files to add: it never commits them to the branch or picks an image host.
- It checks each picture for secrets and real people's data before uploading it, and says so in the PR when one is missing.
- Updating or rewriting a PR keeps the pictures already in it.
