# SignalForge: Codex Build Specification

> **Status:** Authoritative product and engineering specification\
> **Project:** SignalForge\
> **Tagline:** From hypothesis to paper trade.\
> **Primary user:** A graduate student and working data/AI engineer preparing to move into quantitative finance within one year.

## 1. Instructions to Codex

Read this entire file before changing code. Treat it as the source of truth for product scope and implementation priorities.

When working on SignalForge:

1. Preserve the learning value. Do not hide important financial logic inside a library when the current milestone is intended to teach that logic.
2. Build one vertical slice at a time and verify it before expanding the product.
3. Prefer correctness, reproducibility, and clear reasoning over impressive-looking returns or excessive features.
4. Explain material architectural and quantitative decisions in plain language.
5. Add automated tests for financial calculations and any behavior that could silently distort a backtest.
6. Do not implement live brokerage connectivity, credential handling, automatic order submission, or browser automation against Fidelity.
7. Do not connect to or alter the user's existing long-term portfolio.
8. Keep environmental-credit markets out of this repository. That will be a separate future platform.
9. Do not add options, short selling, margin, intraday execution, or machine learning until their phases are explicitly started.
10. Before finishing a task, run the relevant tests and report what was verified and what remains unverified.

If a requested change conflicts with this document, call out the conflict and ask whether the specification should be updated.

## 2. Product Vision

SignalForge is a local, broker-neutral quantitative research, education, backtesting, and paper-trading platform.

Its primary purpose is to help the user become a strong hybrid quantitative candidate. It should develop and demonstrate:

- Quantitative research and statistical reasoning
- Python and data-engineering ability
- Backtesting and portfolio-accounting knowledge
- Risk-management and market-mechanics knowledge
- Reproducible experimentation
- Clear communication of hypotheses, methodology, results, and limitations

Profit is not the initial success metric. The initial success metric is whether the user can implement, test, challenge, and clearly explain each model.

The desired interview narrative is:

> I built a quantitative research platform, implemented strategies from first principles, tested them with realistic assumptions and statistical controls, and documented both successful and failed hypotheses.

## 3. Target Career Profile

SignalForge should prepare the user for attainable entry points such as:

- Quantitative developer
- Quantitative data engineer
- Systematic trading analyst
- Portfolio or risk analytics
- Model validation
- Junior quantitative analyst

The long-term direction is quantitative research, but the platform must showcase a hybrid of research and production-quality engineering.

Target emphasis:

| Area | Approximate emphasis |
|---|---:|
| Quantitative research | 40% |
| Software and data engineering | 35% |
| Interview preparation | 15% |
| Market mechanics and execution | 10% |

## 4. Product Principles

### 4.1 Research before trading

Every strategy begins with an economic or behavioral hypothesis. Code is not the hypothesis.

### 4.2 No black boxes while learning

Implement foundational calculations directly, with readable code and tests. Professional libraries may later be used as comparison or validation tools.

### 4.3 Prevent false confidence

The platform must actively surface look-ahead bias, data leakage, overfitting, survivorship bias, unrealistic fills, excessive turnover, and fragile parameters.

### 4.4 Reproducibility

An experiment must be reproducible from saved data references, code version, parameters, costs, universe, date range, and random seed.

### 4.5 Explainability

Every result should answer:

- What was the hypothesis?
- What information was available at the time of each decision?
- How were positions sized?
- How were trades filled?
- What costs were assumed?
- What benchmark was used?
- Is the result stable outside the fitted period?
- What could invalidate the conclusion?

### 4.6 Separation from real investments

SignalForge is not allowed to read, modify, or trade the user's long-term portfolio. Paper trading and any future experimental capital remain explicitly separate.

## 5. Initial Scope

### 5.1 Included in version 1

- One local user
- Local web application
- Python research and backtesting engine
- US-listed equities and ETFs
- Daily OHLCV bars
- Long and cash positions only
- Single-asset strategies initially
- Multi-asset portfolios in a later v1 milestone
- Historical-data import and caching
- CSV import/export
- Synthetic datasets for deterministic tests
- Strategy parameters and saved experiment configurations
- Buy-and-hold benchmark
- Transaction costs and slippage
- Performance and risk metrics
- Train, validation, and test periods
- Paper portfolio
- Proposed-order blotter
- Manual recording of actual or simulated fills
- Research notes and generated Markdown reports
- Learning mode with formulas, assumptions, and intermediate calculations

### 5.2 Explicitly excluded from version 1

- Automated Fidelity login or data retrieval
- Automated brokerage execution
- Use of real Fidelity credentials
- Changes to the user's long-term portfolio
- Live trading
- Options
- Futures
- Short selling
- Margin
- High-frequency or intraday strategies
- Tick or order-book data
- Machine-learning predictions
- Social trading
- Multi-user accounts
- Cloud deployment
- Mobile application
- Environmental-credit or carbon-market modeling

## 6. Fidelity Boundary

Fidelity is a manual external system. SignalForge must not imitate a Fidelity integration.

Supported workflow:

1. The user manually creates or updates an isolated paper/experimental portfolio in SignalForge.
2. SignalForge produces proposed orders.
3. The user reviews the rationale, risk impact, and estimated costs.
4. If the user ever chooses to use experimental real capital, the user manually enters approved orders in Fidelity.
5. The user manually records fills in SignalForge or imports a user-exported CSV.

The platform must distinguish these objects:

- **Signal:** A model's desired direction or score
- **Target:** Desired portfolio weight or quantity
- **Proposed order:** Difference between current and target positions
- **Approved order:** A proposed order explicitly accepted by the user
- **Fill:** The price and quantity actually executed or simulated
- **Position:** The holdings produced by fills

Never treat a signal as if it were automatically a trade.

## 7. Primary Product Modes

### 7.1 Learn

Teach the concept currently being implemented.

Each algorithm lesson must contain:

- Intuition
- Mathematical definition
- Assumptions
- Pseudocode
- From-scratch implementation
- Worked example with intermediate values
- Unit tests using hand-calculated values
- Common implementation mistakes
- Conditions under which the method may fail
- Short exercises or questions for the user

### 7.2 Research

Allow the user to form and test hypotheses.

Core workflow:

1. State a hypothesis.
2. Select an asset universe and date range.
3. Select or implement a strategy.
4. Define parameters and execution assumptions.
5. Run an in-sample experiment.
6. Examine diagnostics rather than only headline return.
7. Test parameter sensitivity.
8. Evaluate validation and untouched test periods.
9. Compare against benchmarks.
10. Save a conclusion, including negative findings.

### 7.3 Paper Trade

Turn validated strategy targets into simulated orders and positions.

Paper trading must require review before fills. It should provide:

- Current cash and positions
- Latest strategy signals
- Target positions
- Proposed orders
- Estimated transaction costs
- Pre-trade risk impact
- Approval or rejection
- Simulated or manually entered fills
- Position and cash reconciliation
- Decision journal

## 8. Required Screens

### 8.1 Home Dashboard

- Active learning module
- Recent experiments
- Paper-portfolio equity and drawdown
- Current signals and proposed orders
- Data freshness and warnings
- Progress through the curriculum

### 8.2 Data Lab

- Available symbols and date coverage
- Raw and adjusted price views
- Missing observations and detected anomalies
- Return distributions
- Download/import status
- Clear distinction between observation date and availability date where relevant

### 8.3 Strategy Lab

- Strategy description and hypothesis
- Parameters
- Formula and pseudocode
- Indicator chart
- Intermediate calculations for a selected date
- Generated target or signal history
- Source-code link or code view

### 8.4 Backtest Workspace

- Symbol or universe
- Date ranges and data splits
- Starting capital
- Commission and slippage settings
- Execution timing
- Benchmark
- Run and save experiment
- Equity curve and drawdown
- Trades and turnover
- Performance metrics
- Parameter sensitivity
- Warnings about invalid or suspicious configurations

### 8.5 Experiment Registry

- Experiment ID and creation time
- Hypothesis
- Strategy version
- Data version or fingerprint
- Parameters
- Costs
- Train, validation, and test ranges
- Metrics by period
- Notes and conclusion
- Re-run action
- Generated research report

### 8.6 Paper Portfolio

- Cash
- Positions
- Average cost
- Current market value
- Unrealized and realized P&L
- Exposure and concentration
- Order history
- Fill history
- Reconciliation status

### 8.7 Order Blotter

- Symbol
- Side
- Quantity
- Target weight
- Suggested order type
- Reference price
- Estimated cost
- Strategy rationale
- Risk impact
- Status: proposed, approved, rejected, partially filled, filled, or canceled
- Manual fill entry
- CSV export

### 8.8 Research Report

Generate a readable Markdown report containing:

- Title and date
- Hypothesis
- Data and universe
- Methodology
- Execution and cost assumptions
- Results by data split
- Benchmark comparison
- Risk and drawdown analysis
- Sensitivity analysis
- Statistical tests where appropriate
- Limitations and possible biases
- Conclusion
- Reproduction metadata

## 9. Recommended Technical Architecture

Use a monorepo with clear separation between quantitative logic and interface code.

```text
signalforge/
├── README.md
├── AGENTS.md
├── pyproject.toml
├── .env.example
├── docs/
│   ├── architecture.md
│   ├── curriculum.md
│   └── decisions/
├── backend/
│   ├── signalforge/
│   │   ├── api/
│   │   ├── data/
│   │   ├── indicators/
│   │   ├── strategies/
│   │   ├── backtest/
│   │   ├── portfolio/
│   │   ├── risk/
│   │   ├── experiments/
│   │   ├── reporting/
│   │   └── persistence/
│   └── tests/
├── frontend/
│   ├── src/
│   └── tests/
├── notebooks/
│   ├── lessons/
│   └── research/
├── data/
│   ├── raw/
│   ├── processed/
│   └── synthetic/
└── outputs/
    ├── experiments/
    └── reports/
```

Recommended stack:

- Python 3.12+
- FastAPI for the local API
- Pydantic for validated configuration and API models
- pandas and NumPy for the initial research implementation
- SQLAlchemy with SQLite initially
- Alembic once persistent schemas begin changing
- pytest for backend tests
- React, TypeScript, and Vite for the frontend
- Plotly for interactive research charts
- Ruff for Python linting and formatting
- mypy or Pyright for important typed boundaries
- ESLint and Prettier for frontend consistency

Use dependency interfaces for market-data providers. The backtesting engine must not depend directly on a specific external data vendor. CSV and synthetic-data providers should always work offline. An optional historical-data adapter may be added later.

## 10. Core Domain Model

At minimum, plan for these entities:

- Instrument
- PriceBar
- CorporateAction
- Dataset
- StrategyDefinition
- StrategyVersion
- Signal
- PortfolioTarget
- BacktestConfiguration
- Experiment
- ExperimentMetric
- Order
- Fill
- Position
- CashLedgerEntry
- PortfolioSnapshot
- Benchmark
- ResearchNote
- ResearchReport

Use immutable or append-only records where practical for experiments, orders, fills, and ledger entries. Derived state should be reproducible from source records.

## 11. Backtesting Correctness Requirements

These requirements are mandatory.

### 11.1 Timing

- A value calculated using day `t` closing data cannot fill before day `t+1` unless the strategy explicitly uses information available earlier.
- Store signal time, order time, and fill time separately.
- Make the execution rule visible in every experiment.

### 11.2 Price data

- Validate chronological order and duplicate timestamps.
- Detect missing and nonpositive prices.
- Document whether prices are raw or adjusted.
- Avoid double-counting dividends or split adjustments.
- Preserve the original imported data separately from processed data.

### 11.3 Portfolio accounting

- Update cash from fills, commissions, dividends, and other ledger events.
- Derive positions from fills rather than silently overwriting quantities.
- Mark positions to market consistently.
- Prevent purchases that exceed available buying power in the long-only cash model.
- Define behavior for fractional versus whole shares explicitly.

### 11.4 Costs

Support at least:

- Fixed commission per order
- Slippage in basis points
- Optional spread estimate later
- Turnover calculation

Costs must reduce portfolio value and appear in reports.

### 11.5 Bias controls

The platform must detect or clearly warn about:

- Look-ahead bias
- Train/test leakage
- Reusing the test set during tuning
- Survivorship bias in changing universes
- Excessive parameter search
- Unrealistic fills
- Insufficient warm-up periods
- Missing delisted securities when applicable

### 11.6 Determinism

- Use explicit random seeds for stochastic behavior.
- Save parameters and environment metadata.
- Re-running the same experiment on the same dataset must produce the same result.

## 12. Minimum Metrics

Calculate and test:

- Starting and ending equity
- Total return
- Compound annual growth rate
- Daily and annualized volatility
- Sharpe ratio with stated risk-free-rate assumption
- Sortino ratio
- Maximum drawdown
- Drawdown duration
- Calmar ratio
- Hit rate
- Average win and loss
- Profit factor
- Exposure
- Turnover
- Trade count
- Benchmark return
- Active return
- Beta and alpha when statistically appropriate

Do not present a metric without documenting its formula and edge-case behavior.

## 13. First Algorithm: Moving-Average Trend Following

The first algorithm is a simple fast/slow moving-average crossover. Its purpose is to validate the entire research pipeline, not to claim a market edge.

### 13.1 Lesson objectives

Teach:

- Simple returns and log returns
- Rolling windows and warm-up periods
- Trend-following intuition
- Signal versus position
- Signal timing and next-bar execution
- Trading costs
- Benchmarking
- Parameter sensitivity
- Look-ahead bias
- In-sample versus out-of-sample testing

### 13.2 Base strategy

- Compute fast and slow simple moving averages from closing prices.
- Target long when the fast average is above the slow average.
- Target cash otherwise.
- Observe the signal at the close.
- Fill position changes at the next session's open.
- Default example parameters may be 20 and 100 trading days, but they are not assumed optimal.
- Compare with buy-and-hold over identical dates.

### 13.3 Required experiments

- Hand-calculated synthetic price series
- Trending synthetic series
- Mean-reverting synthetic series
- At least one real equity or ETF dataset
- Zero-cost versus nonzero-cost results
- Parameter grid shown as a sensitivity surface, not used to select from the test set
- Train, validation, and untouched test-period comparison

### 13.4 Completion criteria

- Indicators match hand calculations.
- No trade uses future information.
- Cash, shares, and equity reconcile after every fill.
- Costs appear in cash and summary results.
- Benchmark dates align exactly.
- Re-running produces identical results.
- A generated report explains why performance changes across regimes and parameters.

## 14. Algorithm Curriculum After the First Strategy

Implement in this approximate order, starting each only after the preceding platform capabilities are trustworthy:

1. Z-score mean reversion
2. Cross-sectional momentum
3. Volatility targeting
4. Portfolio rebalancing and position sizing
5. Linear factor models
6. Risk parity
7. Pairs trading and cointegration
8. Mean-variance optimization with constraints
9. PCA and statistical-arbitrage foundations
10. Kalman-filter or regime-model experiments
11. Options pricing and Greeks in a later dedicated phase
12. Machine learning only after walk-forward validation is mature

Each algorithm must use the Learn, Research, Paper Trade, and Report loop where applicable.

## 15. Implementation Plan

### Milestone 0: Repository and quality foundation

- Create the monorepo structure.
- Add development commands and environment setup.
- Add linting, formatting, typing, and test configuration.
- Add architecture and decision-record templates.
- Add deterministic synthetic-data fixtures.
- Ensure one command runs all checks.

**Done when:** A new developer can set up the project from the README and run passing checks without external credentials.

### Milestone 1: Data and indicators

- Define validated OHLCV models.
- Add CSV import and offline synthetic data.
- Preserve raw data and create deterministic processed datasets.
- Implement returns, SMA, rolling volatility, and drawdown from first principles.
- Add hand-calculated tests.
- Build the first Data Lab and learning views.

**Done when:** The user can inspect a dataset, see quality warnings, and verify each indicator's intermediate values.

### Milestone 2: Single-asset backtester

- Implement signal, target, order, fill, cash, and position separation.
- Implement next-open fills.
- Add commissions and slippage.
- Add buy-and-hold benchmark.
- Add required metrics.
- Add reconciliation invariants and tests.

**Done when:** The SMA strategy passes all correctness criteria on synthetic data and produces a reproducible experiment.

### Milestone 3: Research workspace

- Add configurable experiments.
- Add train, validation, and test splits.
- Add experiment persistence.
- Add result charts and trade inspection.
- Add parameter-sensitivity analysis.
- Add Markdown report generation.

**Done when:** The first complete SMA research report can be generated without manual calculation or copy/paste.

### Milestone 4: Paper portfolio

- Add portfolio, ledger, orders, fills, and snapshots.
- Convert strategy targets into proposed orders.
- Require manual approval.
- Add simulated and manually entered fills.
- Add CSV import/export.
- Add reconciliation and risk summaries.

**Done when:** A user can paper trade the strategy without any brokerage connection and reconstruct all positions from ledger events.

### Milestone 5: Multi-asset research

- Add universes and aligned calendars.
- Add portfolio-level targets.
- Add rebalancing schedules.
- Add cross-sectional momentum.
- Add portfolio risk and concentration limits.

**Done when:** A multi-asset experiment and paper rebalance are reproducible and fully reconciled.

## 16. Testing Strategy

Use multiple test layers:

- Unit tests for formulas and accounting
- Property-based tests for invariants where useful
- Integration tests for data-to-report workflows
- API contract tests
- Frontend component tests for critical forms and warnings
- One small end-to-end offline smoke test

Mandatory invariants include:

- Equity equals cash plus marked market value.
- Positions equal accumulated fills.
- Cash changes equal ledger events.
- No order fills before its signal is available.
- No negative cash in the initial long-only cash model.
- Test-period observations do not affect fitted parameters.
- Identical saved inputs produce identical outputs.

Use synthetic data to test known regimes. Do not rely solely on downloaded market data because external data can change.

## 17. User Experience Requirements

- Default to a guided workflow; advanced controls can be progressively disclosed.
- Put warnings near the result they affect.
- Always label simulated, paper, and manually recorded data.
- Display percentages and currency consistently.
- Show the exact period, benchmark, and execution rule beside key metrics.
- Allow inspection of any trade back to the signal and data that caused it.
- Never use language implying guaranteed profitability.
- Negative or inconclusive experiments are valid results and should be easy to save.

## 18. Documentation Requirements

Maintain:

- A setup and usage README
- Architecture overview
- Architecture decision records for consequential choices
- Curriculum progress document
- Formula definitions
- Data-provider notes and limitations
- Backtesting-assumptions document
- Changelog

Important public-facing code should have concise docstrings explaining financial meaning, not merely restating syntax.

## 19. Security and Privacy

- Never request or store Fidelity credentials.
- Do not scrape authenticated brokerage pages.
- Do not place live orders.
- Keep local portfolio files out of version control.
- Provide `.env.example` without secrets.
- Validate imported files and reject unexpected schemas safely.
- Avoid logging sensitive portfolio contents by default.
- Use least-privilege file access.

## 20. Definition of a Portfolio-Ready Project

SignalForge becomes portfolio-ready when it has:

- A clear README and architecture diagram
- Reproducible installation
- A correct, tested backtester
- At least three algorithms implemented and explained
- At least two polished research reports
- At least one documented failed or inconclusive hypothesis
- Train/validation/test methodology
- Transaction-cost and sensitivity analysis
- A working paper portfolio and order-review workflow
- Automated tests and continuous integration
- Screenshots or a short demonstration
- A concise explanation of limitations and future work

The repository should demonstrate judgment, not just code volume.

## 21. Working Cadence

Design the project for approximately five to seven hours of focused work per week alongside employment and graduate study.

Use small vertical slices. A typical algorithm sprint should be approximately two weeks:

1. Learn and derive the concept.
2. Implement it from scratch.
3. Verify it using hand calculations and synthetic data.
4. Test it on historical market data.
5. Attempt to disprove the result.
6. Write the conclusion.

Avoid large rewrites, premature optimization, and feature expansion that does not improve the user's quantitative skills or portfolio narrative.

## 22. Immediate Next Action

Do not begin by building every screen.

Start with **Milestone 0** and propose the smallest repository foundation that supports an offline vertical slice. Before implementation, present:

1. The proposed repository structure
2. The exact development commands
3. Any deviations from the recommended stack
4. The first synthetic-data test case
5. The acceptance checks for Milestone 0

After agreement, implement only Milestone 0. Do not start Milestone 1 in the same change unless explicitly instructed.
