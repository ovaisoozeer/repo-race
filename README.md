# repo-race
This is an application that simulates a race based on git repo commits.
Each contributor gets a car on the track.
The output is an animation showing each position change and the winner.
The contributors should react to overtaking others.
The race track is modelled on Silverstone.
The animation style is manga.

The race logic is as follows:
- Starting positions for contributors are in reverse order of the date of first commit. So the earliest person to contribute starts at the back.
- Overtaking happens at each corner of the track.
- Starting from the beginning of the commit history, each time the latest contributor to main is a different person, the latest contributor to main is allowed to overtake the person in front of them, unless they are in pole position (in which case there is no change).
- The race lasts as many laps as is needed to cover all the position changes.

Create a website where people can submit a URL for a public repo and the site generates the animation for them using HTML and CSS.

## Running it

It's a static site with no build step. ES modules need to be served over HTTP:

```bash
npm start          # python3 -m http.server 8080
```

Open http://localhost:8080, paste a repo URL (or `owner/repo`) and hit **Start engines!**
`?repo=owner/repo` links straight to a race, and `?repo=demo` runs an offline demo.

```bash
npm test           # race-logic unit tests (node:test)
```

## How it works

| File | What it does |
| --- | --- |
| `js/race.js` | Pure race logic: builds the grid, walks the history for overtakes, and places each one at a corner. |
| `js/github.js` | Fetches the default branch's commits from the GitHub REST API (no server needed). |
| `js/track.js` | The Silverstone layout: a spline through 17 named corners, measured into track distances. |
| `js/app.js` | Animation (cars ride the track with CSS `offset-path`), reactions, timing tower, commentary and winner screen. |
| `styles.css` | Manga styling: screentone, ink outlines, speech bubbles, speed lines, SFX. |

Notes:
- Each move happens at the next corner the overtaking car reaches, so the race lasts as many laps as the history needs.
- Contributors are matched by GitHub login, falling back to the commit author's email.
- Unauthenticated GitHub API calls are limited to 60 an hour. Each race costs one call plus one per 100 commits, and results are cached for the tab session. An optional token in **Pit settings** raises the limit; it's only sent to `api.github.com`.
- Histories longer than the fetch limit (1,000 commits by default) use the most recent commits.
- Bots (`[bot]` accounts) are left out by default.