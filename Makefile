PYTHON ?= .venv/bin/python
RUFF ?= .venv/bin/ruff
NPM ?= npm

.PHONY: check dev-api dev-web build
check:
	$(RUFF) check backend
	$(RUFF) format --check backend
	$(PYTHON) -m pytest
	$(NPM) --prefix frontend run format:check
	$(NPM) --prefix frontend run build

dev-api:
	$(PYTHON) -m uvicorn signalforge.api:app --host 127.0.0.1 --port 8000 --reload --reload-dir backend

dev-web:
	$(NPM) --prefix frontend run dev

build:
	$(NPM) --prefix frontend run build
