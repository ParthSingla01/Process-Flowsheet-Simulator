# Process Flowsheet Simulator

A browser-based steady-state material-balance flowsheet editor and solver. Build a named flowsheet from feeds, mixers, splitters, separators, reactors, and products; connect units on a left-to-right canvas; then inspect stream-by-component results and export them as CSV. Collapse or restore the Unit Operations, Block Properties, and Results panels from the canvas toolbar. On desktop, drag their splitters or focus a splitter and use the arrow keys; the canvas expands into the remaining space. Narrow screens retain the unit drawer and stacked inspector/results layout. The canvas toolbar includes stepwise undo and a compact, hideable unit/stream summary; when nothing is selected, Properties shows a live flowsheet overview.

## Screenshots

**Flowsheet editor** — named public examples, custom unit blocks, directional streams, and the mobile-friendly unit palette.

![Flowsheet editor with a recycle example loaded](docs/screenshots/flowsheet-editor.png)

**Solved results** — stream totals and component flow rates in a bottom results table, with recycle iteration and residual diagnostics.

![Recycle example solved with stream-by-component results](docs/screenshots/flowsheet-results.png)

**Mobile layout** — the canvas takes priority; unit operations and the library open in a drawer.

![Mobile canvas with unit operations in a drawer](docs/screenshots/mobile-canvas.png)

![Mobile unit operations drawer](docs/screenshots/mobile-units-drawer.png)

## Architecture

```mermaid
flowchart LR
    B[Browser\nReact + React Flow]
    W[Web container\nNginx static app + /api proxy]
    A[Spring Boot API\npublic flowsheets API]
    S[Java solver\nunit models + recycle iteration]
    R[PostgreSQL\nnamed JSONB flowsheets]
    F[Flyway migrations\nschema + public examples]

    B -->|same-origin UI and /api requests| W
    W -->|/api/* forwarded internally| A
    A -->|solve saved snapshot| S
    A -->|list / load / persist| R
    A -->|migrations on startup| F
    F --> R
```

- **Web:** React, Vite, and `@xyflow/react`; Nginx serves the built app and proxies same-origin `/api` requests to the API service.
- **API:** Java 21 and Spring Boot. All flowsheet endpoints are open; anyone can list, load, solve, create, update, and delete non-example flowsheets without signing in. Seeded examples remain read-only.
- **Solver:** modular unit models with acyclic ordering and recycle-loop iteration. Recycle updates use a bounded component-wise Wegstein step; successful results include iteration count and residual.
- **Persistence:** PostgreSQL stores named flowsheet JSON. Flyway adds names and seeds read-only reactor, separator, and recycle examples.

## Run locally with Docker Compose

Docker Compose uses the root `docker-compose.yml` as its default file. The former database-only `compose.yml` has been removed so the default command starts the database, API, and web app together.

```bash
cp .env.example .env
docker compose up --build
```

Then open <http://localhost:8088>. The API is exposed on port `8081` for local development, and PostgreSQL on `5432`.

The saved library is shared and writable: anyone can create, update, or delete non-example flowsheets. Seeded examples are protected as read-only. Avoid storing sensitive information in flowsheet names or data.

### Environment variables

| Variable | Purpose | Local default |
|---|---|---|
| `POSTGRES_DB` | PostgreSQL database | `flowsheet` |
| `POSTGRES_USER` | PostgreSQL user | `flowsheet` |
| `POSTGRES_PASSWORD` | PostgreSQL password | `flowsheet_dev` |
| `WEB_PORT` | Host port for the web app | `8088` |
| `API_PORT` | Host port for the API | `8081` |
| `POSTGRES_PORT` | Host port for PostgreSQL | `5432` |

## Railway deployment

The repository has separate Dockerfiles for the API and web services. For a Railway project on the Free plan:

1. Add a PostgreSQL service.
2. Create an API service from the repository root using `api/Dockerfile`.
3. Create a web service using the `web` directory as its build context and `web/Dockerfile`.
4. Set the API's `DB_URL`, `DB_USERNAME`, and `DB_PASSWORD` to the PostgreSQL service's private connection values. `DB_URL` must use the JDBC form `jdbc:postgresql://<private-host>:<port>/<database>`.
5. Set `API_UPSTREAM` on the web service to the API's private hostname and port (for example, `<api-private-host>:8080`). Keep the web service's public domain on the Nginx web container.
6. Deploy the API before the web service. Flyway applies schema and example data migrations when the API starts.

The application deliberately has no accounts or sign-in. Anyone who can reach the deployment can modify or delete saved non-example flowsheets; seeded examples remain read-only. Deploy accordingly and do not store sensitive information in the public library.

## Development and tests

Web:

```bash
cd web
npm ci
npm run lint
npm run build
```

Backend (JDK 21 and Maven):

```bash
mvn -pl solver test
mvn -pl api -am test
```

The API integration suite uses Testcontainers and requires a working Docker environment. The solver test suite does not require Docker.
