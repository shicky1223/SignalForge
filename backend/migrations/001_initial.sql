CREATE TABLE datasets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol text NOT NULL,
    name text NOT NULL,
    source text NOT NULL,
    adjustment text NOT NULL CHECK (adjustment IN ('synthetic', 'raw', 'adjusted')),
    fingerprint text NOT NULL UNIQUE,
    original_csv text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bars (
    dataset_id uuid NOT NULL REFERENCES datasets(id),
    date date NOT NULL,
    open numeric NOT NULL CHECK (open > 0),
    high numeric NOT NULL CHECK (high >= open AND high >= close),
    low numeric NOT NULL CHECK (low > 0 AND low <= open AND low <= close),
    close numeric NOT NULL CHECK (close > 0),
    volume bigint NOT NULL CHECK (volume >= 0),
    PRIMARY KEY (dataset_id, date)
);

CREATE TABLE experiments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    dataset_id uuid NOT NULL REFERENCES datasets(id),
    config jsonb NOT NULL,
    result jsonb NOT NULL,
    strategy_version text NOT NULL,
    note text NOT NULL DEFAULT '',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX experiments_recent ON experiments (created_at DESC);

CREATE TABLE paper_account (
    id integer PRIMARY KEY CHECK (id = 1),
    opening_cash numeric NOT NULL CHECK (opening_cash > 0)
);
INSERT INTO paper_account VALUES (1, 100000);

CREATE TABLE paper_orders (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    symbol text NOT NULL,
    side text NOT NULL CHECK (side IN ('buy','sell')),
    quantity integer NOT NULL CHECK (quantity > 0),
    reference_price numeric NOT NULL CHECK (reference_price > 0),
    status text NOT NULL DEFAULT 'proposed' CHECK
        (status IN ('proposed','approved','rejected','partially filled','filled','canceled')),
    rationale text NOT NULL,
    experiment_id uuid REFERENCES experiments(id),
    target_weight numeric CHECK (target_weight BETWEEN 0 AND 1),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE paper_fills (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    order_id uuid NOT NULL REFERENCES paper_orders(id),
    quantity integer NOT NULL CHECK (quantity > 0),
    price numeric NOT NULL CHECK (price > 0),
    fee numeric NOT NULL CHECK (fee >= 0),
    origin text NOT NULL CHECK (origin IN ('simulated','manual')),
    occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX paper_fills_order ON paper_fills (order_id);
CREATE TABLE paper_journal (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    note text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE gold_comparisons (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    input jsonb NOT NULL,
    result jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);
