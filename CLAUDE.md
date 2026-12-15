# Photo Themes: notes for Claude Code

Read `README.md`: it is a phased plan. Do one phase at a time and stop at each checkpoint to show the result.

## Rules

- **Personal project, public repo.** Never put company names, client names, internal project names, internal URLs or work-specific env var names in files, code comments, commit messages or branch names. Names of people from meetings live only in `NOTES.local.md` (gitignored).
- **No model API addresses or keys in the repo.** Read them at runtime (kept in the browser) or from a link shared privately.
- **Plain browser code:** one `index.html` (plus static files), plain JS and canvas, no React, bundler or server. It must run from GitHub Pages.
- Stage explicit paths (`git add <files>`), never `git add -A`. Before each commit, run the name check from the global CLAUDE.md (`git grep` for the work names) and check the commit message too.
- The sister project is `../archive-stories`: copy code from it, but do not edit it from a session here (another session owns it).
- `NOTES.local.md` holds where the idea came from (meeting notes). Read it first.
- **Never commit personal photos or videos.** Samples must be freely licensed and credited (`credits.json`), and are fetched by a script rather than committed.
- **Real footage only:** nothing generated or inpainted. Captions say only what the photos, dates, credits or transcripts show.

## Checking a change

Serve the folder (`python -m http.server 8000`) and drive it in headless Playwright. Check there are no page errors, and look at the output (draw results into a contact sheet) before calling a visual change done.
