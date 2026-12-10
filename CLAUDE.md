# jmtorr3.github.io
Personal site on GitHub Pages: plain static files in `site/` (no build step, vendored libs in site/vendor).
- Preview: `cd site && python3 -m http.server 8000 --bind 0.0.0.0` -> http://100.91.200.79:8000
- The old src/ (theme.css, SlumpyFace.ts) is gone; ~/config's theme switcher now uses its cached themes.json.

Phone testing: user often works over SSH from an iPhone. Bind dev servers to 0.0.0.0, run them in a detached tmux window, and give the URL `http://100.91.200.79:<port>`. Index of all projects: ~/projects/Dev (vault).
