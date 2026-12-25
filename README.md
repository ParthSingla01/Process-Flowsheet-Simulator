# Process Flowsheet Simulator

**Live application:** [process-flowsheet-simulator-production.up.railway.app](https://process-flowsheet-simulator-production.up.railway.app)  
**Public health check:** [`/api/health`](https://process-flowsheet-simulator-production.up.railway.app/api/health) — expected response: `{"status":"UP"}`

A public, browser-based steady-state process flowsheet editor and material-balance simulator. Create a flowsheet from unit operations, connect material streams, save a snapshot, solve it, inspect stream results as a table or graph, and export results to CSV.

> **Public app:** There is no sign-in. Anyone can create, update, or delete saved non-example flowsheets. Seeded examples are read-only. Do not store credentials, personal data, or other sensitive information in the public library.

## Features

### Flowsheet editor

- Interactive 2D process canvas built with React and React Flow: pan, zoom, fit-to-view, place units, and connect streams.
- Supported unit operations: **Feed**, **Mixer**, **Splitter**, **Separator**, **Reactor**, and **Product**.
- Edit components, unit parameters, labels, and stream connections in the Properties panel.
- Create blank flowsheets; save, load, update, and delete public saved flowsheets.
- Seeded example flowsheets demonstrate a reactor, a separator, and a recycle with purge. Examples can be loaded and solved, but not overwritten or deleted; save a custom copy to edit them.
- Stepwise Undo, dark/light themes, a hideable workspace summary, collapsible panels, and resizable desktop panels. The layout adapts for narrow screens, with unit operations in a mobile drawer.

### Solver and results

- Steady-state material balances with component molar flow and stream mole-fraction results (flows are displayed in kmol/h).
- Feed flow/composition, component-wise mixing, split fractions, separator recoveries, and stoichiometric reactor conversion are validated before solving.
- Acyclic unit networks are evaluated in dependency order; recycle loops are iterated until convergence or a solver error is reported. Solve output includes iteration count and residual.
- **Graph** and **Table** views are available after a solve. Graph plots compare solved streams and include:
  - Total flow by stream
  - Stacked component flow by stream
  - 100% stacked mole fraction by stream
- Hover over chart bars/segments for values; export the tabular solve output as CSV.

The graph view represents one steady-state solve. It does not imply time-series, transient, or parameter-sweep data.

## Screenshots

**Flowsheet editor** — example process, unit palette, connected streams, and collapsible side panels.

![Flowsheet editor](docs/screenshots/flowsheet-editor.png)

**Solved results** — stream result graphs and the results workspace. Switch to Table for exact values and CSV export.

![Solved flowsheet results](docs/screenshots/flowsheet-results.png)

**Mobile layout** — compact canvas and unit-operation drawer.

![Mobile canvas](docs/screenshots/mobile-canvas.png)

![Mobile unit operations drawer](docs/screenshots/mobile-units-drawer.png)

## Architecture

```mermaid
flowchart LR
    Browser[Browser<br/>React + React Flow]
    Web[Web service<br/>Nginx + static frontend]
    API[API service<br/>Spring Boot]
    Solver[Java solver<br/>material balances + recycle iteration]
    DB[(PostgreSQL<br/>saved flowsheets JSONB)]
    Flyway[Flyway migrations<br/>schema + examples]

    Browser -->|same-origin /api requests| Web
    Web -->|strips /api prefix; forwards internally| API
    API --> Solver
    API --> DB
    API --> Flyway
    Flyway --> DB
```

- **Web:** React, Vite, and `@xyflow/react`; Nginx serves the built application and proxies `/api/...` to the API service. The Nginx `proxy_pass` trailing slash removes `/api/`, so `/api/flowsheets` reaches Spring as `/flowsheets`.
- **API:** Java 21 and Spring Boot. It validates and persists flowsheets, invokes the solver, and exposes a health endpoint.
- **Solver:** Java module containing flowsheet validation, unit models, graph ordering, stream-state calculations, and recycle convergence handling.
- **Persistence:** PostgreSQL stores named flowsheets as JSONB. Flyway creates/upgrades the schema and seeds read-only examples on API startup.

## Repository layout

```text
api/        Spring Boot REST API, PostgreSQL repository, Flyway migrations
solver/     Material-balance models, validation, graph ordering, solver tests
web/        React/Vite UI, React Flow canvas, Nginx config, web Dockerfile
docs/       Screenshots
pom.xml     Maven multi-module build

docker-compose.yml   Local PostgreSQL + API + web stack
.env.example         Local Docker Compose defaults
```

## Use the live app

1. Open the [deployed simulator](https://process-flowsheet-simulator-production.up.railway.app).
2. Load one of the seeded examples or start a blank flowsheet.
3. Configure components and unit parameters, then connect the units with streams.
4. Name and save the flowsheet. The solver runs against a saved snapshot; save edits before solving.
5. Select **Solve**. Review the Graph view, switch to Table for exact values, or export a CSV.

The public library is shared. Any visitor can mutate saved custom flowsheets; example records are protected as read-only.

## Requirements

### Full stack with Docker Compose

- Docker Desktop with Docker Compose support.
- Windows PowerShell commands below assume the current directory is the repository root.

### Running services individually

- JDK 21 and Maven for the API/solver.
- Node.js 22 and npm for the web application.
- PostgreSQL 16 for local persistence (or Docker Compose's PostgreSQL service).

## Run the full application locally

From the repository root in PowerShell:

```powershell
if (-not (Test-Path .env)) {
    Copy-Item .env.example .env
}

docker compose up --build
```

Then open:

- Web app: <http://localhost:8088>
- API health through the web proxy: <http://localhost:8088/api/health>
- API direct host port: <http://localhost:8081/health>
- PostgreSQL: `localhost:5432`

Stop the foreground stack with **Ctrl+C**, then run:

```powershell
docker compose down
```

This stops/removes the containers but keeps the named PostgreSQL data volume. To delete the local database volume as well (destructive):

```powershell
docker compose down --volumes
```

## Run `FlowsheetApiApplication` directly

This runs the Spring Boot API in your local Java process and uses Docker only for PostgreSQL. From the repository root, in PowerShell:

```powershell
docker compose up -d postgres
mvn -pl api -am -DskipTests package

$ApiJar = Get-ChildItem .\api\target\api-*.jar | Select-Object -First 1
if (-not $ApiJar) {
    throw 'API JAR not found. Check that the Maven package command succeeded.'
}

java -jar $ApiJar.FullName
```

The API listens on `http://localhost:8080` by default. Its direct health endpoint is <http://localhost:8080/health>. Local default datasource values are in `api/src/main/resources/application.properties` and match `.env.example`:

- `DB_URL`: `jdbc:postgresql://localhost:5432/flowsheet`
- `DB_USERNAME`: `flowsheet`
- `DB_PASSWORD`: `flowsheet_dev`
- `PORT`: `8080`

Override values for that PowerShell session before running the JAR when needed:

```powershell
$env:DB_URL = 'jdbc:postgresql://localhost:5432/flowsheet'
$env:DB_USERNAME = 'flowsheet'
$env:DB_PASSWORD = 'flowsheet_dev'
$env:PORT = '8080'
```

Alternatively, open the Maven project in IntelliJ IDEA, select JDK 21, start PostgreSQL, and run `com.example.flowsheet.api.FlowsheetApiApplication` from `api/src/main/java/com/example/flowsheet/api/FlowsheetApiApplication.java`.

## Run the web UI in development mode

Run the API locally on port 8080 (see above), then use another PowerShell terminal:

```powershell
Set-Location .\web
npm ci
npm run dev
```

Open the local Vite URL printed in the terminal (normally <http://localhost:5173>). The Vite development proxy forwards same-origin `/api/...` calls to `http://localhost:8080` and strips the `/api` prefix.

Useful web commands, run from `web/`:

```powershell
npm run lint
npm run build
```

## Environment variables

### Docker Compose variables (`.env`)

| Variable | Default | Purpose |
|---|---:|---|
| `POSTGRES_DB` | `flowsheet` | Local database name |
| `POSTGRES_USER` | `flowsheet` | Local database user |
| `POSTGRES_PASSWORD` | `flowsheet_dev` | Local-only database password; replace for non-local use |
| `POSTGRES_PORT` | `5432` | Host port mapped to PostgreSQL |
| `API_PORT` | `8081` | Host port mapped to the API container's internal port 8080 |
| `WEB_PORT` | `8088` | Host port mapped to the Nginx web container's internal port 80 |

### API and web service variables

| Variable | Service | Purpose |
|---|---|---|
| `DB_URL` | API | JDBC URL for PostgreSQL. Compose uses `jdbc:postgresql://postgres:5432/<database>` inside the Docker network; a local JAR defaults to `jdbc:postgresql://localhost:5432/flowsheet`. |
| `DB_USERNAME` | API | PostgreSQL username. |
| `DB_PASSWORD` | API | PostgreSQL password; use a secret variable in deployed environments. |
| `PORT` | API / web | Listening port. API defaults to 8080; Nginx uses its container/platform port (Compose sets 80). |
| `API_UPSTREAM` | Web | Nginx upstream as `hostname:port`, without a scheme. Compose uses `api:8080`; Railway must use the exact API service private hostname and its listening port. |

## HTTP API

The API's direct base path is `/`. When called through the deployed web app, prepend `/api` because Nginx strips that prefix before forwarding.

| Method | Direct API route | Purpose |
|---|---|---|
| `GET` | `/health` | Health check; returns `{"status":"UP"}` |
| `GET` | `/flowsheets` | List saved flowsheet summaries |
| `POST` | `/flowsheets` | Create a named flowsheet; returns `201 Created` |
| `GET` | `/flowsheets/{id}` | Load a saved flowsheet |
| `PUT` | `/flowsheets/{id}` | Replace a custom saved flowsheet while preserving its ID |
| `DELETE` | `/flowsheets/{id}` | Delete a custom saved flowsheet; returns `204 No Content` |
| `POST` | `/flowsheets/{id}/solve` | Solve the saved snapshot and return stream totals, mole fractions, iterations, and residual |

Example browser-facing deployed routes are `/api/health` and `/api/flowsheets`. There is no authentication layer. Mutating a seeded example returns a conflict; save a copy to edit it.

## Railway deployment

The public production web app is [https://process-flowsheet-simulator-production.up.railway.app](https://process-flowsheet-simulator-production.up.railway.app). Its proxied health check is [https://process-flowsheet-simulator-production.up.railway.app/api/health](https://process-flowsheet-simulator-production.up.railway.app/api/health).

The Railway project uses separate PostgreSQL, API, and web services:

1. **PostgreSQL:** create a Railway PostgreSQL service.
2. **API service:** use the repository root as the build context and `api/Dockerfile` as the Dockerfile. Configure `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` from the database service's private connection values. The JDBC URL format is `jdbc:postgresql://<private-host>:<port>/<database>`.
3. **Web service:** use the `web` directory as the build context and `web/Dockerfile` as the Dockerfile. Set `API_UPSTREAM` on this web service to the API service's exact private domain plus its internal port, for example `actual-api-private-domain:8080`. Do not include `http://`, do not use the public `*.up.railway.app` URL, and do not point it back at the web service. Replace the example hostname with the value shown in the API service's Networking settings; do not type the placeholder literally.
4. Keep the public Railway domain attached to the web service. The browser calls the web app at `/api/...`; Nginx proxies to the private API service.
5. Deploy the API first, verify its health, then deploy/restart the web service so Nginx loads the current `API_UPSTREAM` value. API startup runs Flyway migrations and seeds the examples.

Keep the API and web services in the same Railway environment/private network. Use the API's actual listening port if it differs from 8080. Do not place production database passwords in `.env.example` or source control.

### Railway routing checks

- Open `/api/health` on the public web URL. It should return JSON `{"status":"UP"}`, not the React app HTML.
- A `504` usually means the web proxy cannot obtain a timely response from its upstream; check the API service's deployment/logs, its private hostname/port, and PostgreSQL/Flyway startup.
- `host not found in upstream` in Nginx logs means the configured private hostname is not resolving from the web service; copy the exact API private domain from Railway rather than guessing it.
- A stock Nginx `405` page or the React page at `/api/health` means the request is being handled by a web/static Nginx route or the wrong upstream instead of the Spring API. Confirm that the deployed web image includes the `/api/` proxy rule and that `API_UPSTREAM` targets the API service.

## Tests

From the repository root:

```powershell
mvn -pl solver test
mvn -pl api -am test
```

The solver tests do not require Docker. The API integration suite uses Testcontainers and requires Docker to be available. The Docker API image builds with tests skipped; run the test commands separately when validating changes.

From `web/`:

```powershell
npm run lint
npm run build
```

## Current scope and limitations

- The application is a steady-state material-balance simulator, not a dynamic/time-series simulator.
- Result charts compare the streams in one solved flowsheet snapshot. Time, temperature, pressure, and parameter-sweep histories are not generated by the current solver.
- PostgreSQL is required for saved flowsheets and for API startup; Flyway manages the schema and example seed records.
- No account or ownership model is present. All non-example saved flowsheets are shared and mutable by anyone who can access the app/API.
