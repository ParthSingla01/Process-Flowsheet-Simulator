# Results charts patch

Overlay these files at the root of the latest flowsheet-simulator source tree. The patch adds a Graph/Table switch to solve results and three chart modes: total flow by stream, stacked component flow, and 100% stacked mole fraction. Graphs use the existing steady-state solve response; no time-series data is assumed. CSV export, API routes, and database schema are unchanged. No chart library is added.

Included source files:
- `web/src/App.css`
- `web/src/components/ResultsPanel.jsx`
- `web/src/components/ResultsChart.jsx` (new)

Windows PowerShell example (change the destination to your project folder):

```powershell
Expand-Archive -LiteralPath "$HOME\Downloads\flowsheet-results-charts-patch.zip" -DestinationPath "C:\path\to\your\flowsheet-project" -Force
```

Then rebuild/redeploy the web service using the project's normal workflow. Do not commit or push unless you choose to do so.

Validation performed: `npm run lint` (0 errors; one pre-existing warning in `App.jsx`), `npm run build`, and a Playwright UI check covering chart metrics, Graph/Table switching, accessibility attributes, and a mobile viewport.
