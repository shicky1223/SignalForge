# SignalForge

From hypothesis to paper trade. SignalForge is a local quantitative research, learning, and paper-trading workspace. It uses React and TypeScript for the frontend, FastAPI and Python for research, and PostgreSQL for persistence.

## Start locally

Install Python 3.12+, Node 22.12+ and Docker with Compose. Run from the repository root.

```sh
export SIGNALFORGE_DB_PASSWORD="$(openssl rand -hex 24)"
docker compose up -d --wait db
python3.12 -m venv .venv
.venv/bin/pip install -e '.[dev]'
npm --prefix frontend ci
make build
.venv/bin/python -m uvicorn signalforge.api:app --host 127.0.0.1 --port 8000
```

Open [SignalForge](http://127.0.0.1:8000). The API applies migrations and seeds the synthetic DEMO dataset and an example experiment on first run. Compose publishes PostgreSQL on loopback and preserves records in a named volume. Keep the same database password across restarts. For an existing volume, export its current password or rotate the PostgreSQL role password before changing it. With an existing PostgreSQL 16+ installation, create an empty database and export its `DATABASE_URL` before running the API.

For frontend development, run `make dev-api` and `make dev-web` in separate terminals. Open [Vite](http://127.0.0.1:5173). The Vite server proxies API calls to port 8000. Export the database connection setting in the terminal where the API runs. The app is single-user and assumes local loopback access. The API schema is available at `/api/openapi.json`. Use `make check` to lint, test, type-check, and build. To include database integration tests, export `SIGNALFORGE_TEST_DATABASE_URL` for an isolated PostgreSQL database where your role can create schemas.

## Workflows

- **Learn and inspect.** Lessons cover the strategies, execution, costs, and evaluation. In Data Lab, import ascending daily OHLCV CSV data with `date,open,high,low,close,volume` headers. Keep the adjustment convention consistent across the four price columns. Inspect coverage, gaps, the return distribution and source information. Use Strategy Lab to inspect rolling windows and target values by session.
- **Research.** Choose an SMA crossover or z-score mean-reversion strategy for a single symbol, review a same-period buy-and-hold benchmark, inspect trade timing and costs, compare chronological splits and training sensitivity, then record a conclusion and download the Markdown report.
- **Paper trade.** Propose a manual or strategy-derived order, explicitly approve it, and record simulated or manually entered fills. Positions and cash are rebuilt from fills. The ledger checks long-only inventory and available cash in a transaction. Retrying a fill with the same ID returns the original fill. Positions use a completed raw close after the most recent fill, or the fill price when a suitable close is unavailable. The DEMO dataset uses synthetic closes. Manual fills can represent an external experimental account. SignalForge does not connect to Fidelity or submit live orders.
- **Gold Desk.** Fetch an on-demand XAU/USD quote from [Gold API](https://gold-api.com/docs), or enter a manual quote. Record a Costco or other retail observation and its checkout costs and rewards. Review and copy the WhatsApp message, or open WhatsApp with the text and choose the recipient there. The app has no recipient credentials or scheduled delivery.

## Research conventions

The mean-reversion strategy standardizes the current close against the mean and population standard deviation of the preceding `lookback` closes. It targets long at or below `-entry_z`, stays in the existing target between thresholds, and targets cash at or above `exit_z`. Zero-variance windows preserve the existing target. Defaults are 20 sessions, entry at −2, and exit at 0. These are experiment settings for the research workspace. The training grid varies the lookback and entry threshold while holding the exit threshold fixed.

The engine uses close-based signals and executes at the following session's open using whole shares. Commission and adverse slippage apply to fills. Buy and hold starts at the first open with the same cost model. Daily positions are marked at close. The split is chronological, with carried holdings and no model fitting. The validation and test ranges are descriptive, and training sensitivity uses only the first split. The seeded series is synthetic and independent of real markets. Import appropriate historical data before drawing market conclusions. Review corporate actions, missing sessions and survivorship separately.

## Storage and future retrieval

Versioned SQL migrations and psycopg keep the local schema explicit. Immutable datasets hold original CSV content and validated bars. Saved experiments retain their strategy version, dataset fingerprint, parameters and results. Paper fills and gold comparisons live in the same database with their original inputs and timestamps.

The Compose image includes [pgvector](https://github.com/pgvector/pgvector). When adding the retrieval layer, enable it with `CREATE EXTENSION IF NOT EXISTS vector;` in a PostgreSQL instance with pgvector installed, then add document, chunk, source and embedding metadata in a migration. Core workflows run on stock PostgreSQL. RAG ingestion, embedding generation, ML, multi-asset strategies and live brokerage execution have no runtime dependencies or UI here.

[Original SignalForge specification](docs/SIGNALFORGE_SPEC.md). This implementation follows the newer request for PostgreSQL, a complete initial frontend, and Gold Desk.
