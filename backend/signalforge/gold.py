"""Gold Desk compares USD per fine troy ounce against observed retail costs."""

import json
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal
from http.client import HTTPException
from urllib.request import HTTPRedirectHandler, Request, build_opener

from pydantic import AwareDatetime, BaseModel, Field

D = Decimal
SPOT_URL = "https://api.gold-api.com/price/XAU"
MAX_QUOTE_BYTES = 8192


class QuoteUnavailable(Exception):
    """The spot provider did not return a usable quote."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


SPOT_OPENER = build_opener(NoRedirect())


class GoldQuote(BaseModel):
    price: D = Field(gt=0, le=1_000_000, decimal_places=6)
    source: str = Field(min_length=1, max_length=100)
    observed_at: AwareDatetime


class GoldInput(BaseModel):
    spot: GoldQuote
    retail: GoldQuote
    product: str = Field(min_length=1, max_length=100)
    sku: str = Field(default="", max_length=60)
    context: str = Field(default="", max_length=100)
    availability: str = Field(default="Unknown", pattern=r"^(Unknown|In stock|Out of stock)$")
    fine_weight: D = Field(gt=0, le=1000, decimal_places=8)
    tax: D | None = Field(default=None, ge=0, le=1_000_000, decimal_places=2)
    shipping: D | None = Field(default=None, ge=0, le=1_000_000, decimal_places=2)
    fees: D | None = Field(default=None, ge=0, le=1_000_000, decimal_places=2)
    reward_percent: D = Field(default=D(0), ge=0, le=100, decimal_places=4)
    reward_cap: D | None = Field(default=None, ge=0, le=1_000_000, decimal_places=2)


def quote():
    request = Request(SPOT_URL, headers={"Accept": "application/json"})
    try:
        with SPOT_OPENER.open(request, timeout=6) as response:
            raw = response.read(MAX_QUOTE_BYTES + 1)
        if len(raw) > MAX_QUOTE_BYTES:
            raise ValueError("Quote exceeds the expected size.")
        data = json.loads(raw, parse_float=D)
        if not isinstance(data, dict) or data.get("symbol") != "XAU" or data.get("currency") != "USD":
            raise ValueError("Unexpected gold quote symbol or currency.")
        result = GoldQuote(price=data["price"], source="Gold API", observed_at=data["updatedAt"])
        if result.observed_at > datetime.now(UTC):
            raise ValueError("Quote timestamp is in the future.")
        return result
    except (OSError, HTTPException, ValueError, KeyError) as error:
        raise QuoteUnavailable("Gold API is unavailable. Enter a spot observation manually.") from error


def money(value):
    return value.quantize(D("0.01"), rounding=ROUND_HALF_UP)


def compare(payload, now=None):
    now = now or datetime.now(UTC)
    if payload.spot.observed_at > now or payload.retail.observed_at > now:
        raise ValueError("Observation times must be at or before the current time.")
    spot = payload.spot.price * payload.fine_weight
    missing = [name for name in ("tax", "shipping", "fees") if getattr(payload, name) is None]
    retail = money(payload.retail.price)
    upfront = retail + sum(getattr(payload, name) or D(0) for name in ("tax", "shipping", "fees"))
    reward = money(retail * payload.reward_percent / 100)
    if payload.reward_cap is not None:
        reward = min(reward, payload.reward_cap)
    effective = upfront - reward
    warnings = []
    if missing:
        warnings.append(f"Unknown charges excluded: {', '.join(missing)}.")
    if (now - payload.spot.observed_at).total_seconds() > 900:
        warnings.append("Spot observation is over 15 minutes old.")
    if (now - payload.retail.observed_at).total_seconds() > 86400:
        warnings.append("Retail observation is over 24 hours old.")
    if abs((payload.spot.observed_at - payload.retail.observed_at).total_seconds()) > 900:
        warnings.append("Spot and retail were observed more than 15 minutes apart.")
    if payload.availability != "In stock":
        warnings.append(f"Retail availability: {payload.availability.lower()}.")
    spread = (effective / spot - 1) * 100
    note = (
        f"Gold update • {payload.product}\n"
        f"Spot: ${payload.spot.price:,.2f}/fine troy oz ({payload.spot.source}, "
        f"{payload.spot.observed_at:%Y-%m-%d %H:%M %Z})\n"
        f"{payload.retail.source}: ${payload.retail.price:,.2f} for {payload.fine_weight.normalize():f} fine troy oz"
        f" ({payload.retail.observed_at:%Y-%m-%d %H:%M %Z})\n"
        f"Estimated after rewards: ${money(effective):,.2f} ({spread:+.2f}% vs. spot)."
    )
    if warnings:
        note += "\n" + " ".join(warnings)
    return {
        "spot_value": float(money(spot)),
        "upfront": float(money(upfront)),
        "reward": float(reward),
        "effective": float(money(effective)),
        "premium_pct": float(spread),
        "warnings": warnings,
        "message": note,
    }
