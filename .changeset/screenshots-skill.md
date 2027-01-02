---
"humanity-plus-commons": minor
---

**New skill: `screenshots`.** It shows a visible change in a pull request, issue or comment. It picks the shots that let a reviewer decide, takes them from your running app, checks them for secrets and real people's data, and uploads them with `gh`, so nobody drags files into a browser. In a private repository, only people with access can open them. Uploading needs `gh` 2.99 or later, push access, and GitHub.com or Enterprise Cloud.

**`create-pr` shows a visible change right after the solution.** Screenshots were an aside in the reviewer notes, at the end of the description. They now go under a `## Screenshots` heading, with the same part before when it existed.

- It says so in the PR when a picture is missing, and never commits one to the branch or picks an image host.
- Updating or rewriting a PR keeps the pictures already in it.
