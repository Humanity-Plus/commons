---
name: screenshots
description: >
  Take screenshots of a visible change and show them in a GitHub pull request,
  issue or comment: pick the shots that let the reader decide, capture them from
  the running app, check them for private data, and upload them with
  `gh --attach`, so nobody drags files into a browser. Use whenever you open or
  update a PR that changes something people can see (UI, styling, layout, copy,
  email, charts), when asked to add a screenshot or a before/after to a PR,
  issue or comment, and from create-pr when the change is visible.
---

# Screenshots

A picture lets the reader decide without running the app. Skip this when the
change shows nothing. Terminal output goes in the body as a code block.

## 1. Pick the shots

Take the fewest that show the change, at most six. In order of worth:

1. **What changed**, in the state the change is about: the empty list, the error,
   the open menu, not just the page as it loads.
2. **The same thing before**, when the change alters something that existed.
3. **The narrow layout** (390 px), when layout changed.
4. **Dark as well as light**, when colours changed or the component is new.

When the change is motion, record a short video instead.

## 2. Take them

Run the app the way the repository says, on your own checkout, with data that
puts it in that state: the repository's seed, or records you invent and add
through the app. Never draw a mock-up.

**Before shots:** take them before you edit. After that, run the base in a
temporary worktree at `git merge-base origin/<base> HEAD`, and remove it
afterwards. Save its pictures outside it, because removing it deletes them. Use the
same data, width and crop for both. If the old version can't hold the same data,
use the nearest it can and say so in the body.

**A page that needs no sign-in:** `shoot.ts`, beside this file. It takes sharp
shots, waits for images and fonts, and leaves a margin around a crop. It needs
[Bun](https://bun.sh), and fetches Playwright itself. Without Bun, use whatever
browser tool you have.

```sh
bun -i <this skill's folder>/shoot.ts http://localhost:3000/drafts \
  screenshots/drafts-after.png --select 'role=region[name="Drafts"]'
```

- `--select` crops to an element, and waits for it. Pick the whole card or
  section, so the margin doesn't cut through its neighbours. When several match,
  add ` >> visible=true >> nth=0`. Without `--select` you get the viewport, or with
  `--full` the whole page.
- `--click <selector>` opens what has to be open first. Repeat it for more steps.
- **A pair goes side by side at half size**, so give both the narrowest `--width`
  that keeps the layout, often 700 to 800, or the text is too small to read.
- `--dark` and `--width 390` give the other variants. `--dark` does nothing in an
  app that keeps its theme in a setting: change it there, with `--click`.
- If Chromium is missing: `bunx playwright@1.66.1 install chromium`. Installed
  inside a repository that has Playwright, the script uses that version: run
  `bunx playwright install chromium` there instead.

**A page that needs a sign-in:** the repository's `verify-*` skill if it has one
(`create-verify-skill` makes one), or a short Playwright script that signs in
through the form as a test user.

**iOS or Android:** your host's device tools, or the simulator's own screenshot
command.

Keep the files out of Git: save them outside the repository, or add their folder to
`"$(git rev-parse --git-common-dir)/info/exclude"`.

## 3. Look at every file before you upload it

**An upload can't be taken back**, and in a public repository anyone can open it.
In a private one, only people with access to the repository can. Open each file and
check that it shows:

- the change, whole and readable: not a spinner, a sign-in page, an error overlay
  or the old build;
- test data only: no secret value or token, and no real person's name, email or
  content. Retake a shot that shows any; don't blur it.

Once they're all right, stop everything you started.

## 4. Place them

Put them under a `## Screenshots` heading, in a PR right after the solution. Point
at the local files. The text in the brackets is what a screen reader says: what the
picture shows, not "screenshot". Put pairs in a table, so they sit side by side:

```md
| Before | After |
| --- | --- |
| ![Drafts panel, empty, with no explanation](./drafts-before.png) | ![Drafts panel, empty, saying how to start a draft](./drafts-after.png) |
```

A video plays only when `![](./clip.mp4)` is alone in its paragraph. An
`<img src="./…">` tag is not replaced, so don't use one.

## 5. Upload

`gh` uploads each `--attach`ed file and replaces its path in the body. Paths in the
body count from the body file's folder. Keep that file with the pictures, outside
Git:

```sh
gh pr create --title "…" --body-file screenshots/body.md \
  --attach screenshots/drafts-before.png --attach screenshots/drafts-after.png
```

`gh pr edit`, `gh pr comment`, `gh issue create`, `gh issue edit` and
`gh issue comment` take the same flag. If another tool opens the PR, add the
pictures right after with `gh pr edit`.

- **Updating a body:** start from the one that's live
  (`gh pr view <n> --json body -q .body`), change only that section, and keep the
  pictures you aren't replacing.
- **A nonzero exit can still have created the PR, issue or comment**, with the files
  that did upload. If it printed an address, don't create it again: save the live
  body beside the pictures and pass it as `--body-file`, with `--attach` for each
  missing file, to `gh pr edit` or `gh issue edit`, or to the comment command with
  `--edit-last`.
- **Look at the result:** read the body back. No local path may be left in it.

It takes `gh` 2.99 or later (`gh --version`), push access to the repository, and
GitHub.com or Enterprise Cloud, not Enterprise Server. Images can be 10 MB.

**When `gh` can't upload them**, use the way the repository's instructions name for
hosting images, if they name one. Otherwise write the body without them, say there
and in your report that they're missing and why, and give the user the files to
drag in. Never commit them to the branch or pick an image host yourself.
