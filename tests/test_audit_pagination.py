"""Offline unit tests for server-side audit log pagination."""

from __future__ import annotations

from datetime import datetime
from unittest.mock import MagicMock, patch

from pydantic import ValidationError
import pytest

from src.api import AuditRequest, _query_audit_rows


def _mock_engine(total: int, rows: list[tuple]):
    """Build a fake SQLAlchemy engine returning `total` on COUNT(*) and `rows` on SELECT."""
    conn = MagicMock()
    count_res = MagicMock()
    count_res.scalar.return_value = total

    page_res = MagicMock()
    page_res.keys.return_value = ["LogID", "Timestamp", "SessionID", "NodeExecuted", "ToolName", "Content"]
    page_res.fetchall.return_value = rows

    conn.execute.side_effect = [count_res, page_res]

    engine = MagicMock()
    engine.connect.return_value.__enter__.return_value = conn
    return engine, conn


def test_audit_request_defaults_to_page_1_size_10():
    req = AuditRequest(username="admin", password="secret")
    assert req.page == 1
    assert req.page_size == 10


@pytest.mark.parametrize("bad_page,bad_size", [(0, 10), (-1, 10), (1, 0), (1, 101)])
def test_audit_request_rejects_invalid_bounds(bad_page: int, bad_size: int):
    with pytest.raises(ValidationError):
        AuditRequest(username="admin", password="secret", page=bad_page, page_size=bad_size)


def test_query_audit_rows_page_2_uses_offset_10():
    fake_rows = [(11, datetime(2026, 1, 1, 12, 0), "s1", "reasoner", "tool", "ok")]
    engine, conn = _mock_engine(total=25, rows=fake_rows)

    with patch("src.api.get_admin_engine", return_value=engine):
        data = _query_audit_rows("u", "p", page=2, page_size=10)

    assert data["total"] == 25
    assert data["page"] == 2
    assert data["page_size"] == 10
    assert data["total_pages"] == 3
    assert data["has_prev"] is True
    assert data["has_next"] is True
    assert data["count"] == 1
    assert data["rows"][0]["Timestamp"] == "2026-01-01T12:00:00"

    _, params = conn.execute.call_args_list[1].args
    assert params == {"offset": 10, "page_size": 10}
    engine.dispose.assert_called_once()


def test_query_audit_rows_clamps_page_past_end():
    engine, conn = _mock_engine(total=12, rows=[])

    with patch("src.api.get_admin_engine", return_value=engine):
        data = _query_audit_rows("u", "p", page=99, page_size=10)

    assert data["page"] == 2
    assert data["total_pages"] == 2
    assert data["has_prev"] is True
    assert data["has_next"] is False
    _, params = conn.execute.call_args_list[1].args
    assert params == {"offset": 10, "page_size": 10}


def test_query_audit_rows_empty_table():
    engine, conn = _mock_engine(total=0, rows=[])

    with patch("src.api.get_admin_engine", return_value=engine):
        data = _query_audit_rows("u", "p", page=1, page_size=10)

    assert data["total"] == 0
    assert data["page"] == 1
    assert data["total_pages"] == 1
    assert data["has_prev"] is False
    assert data["has_next"] is False
    _, params = conn.execute.call_args_list[1].args
    assert params == {"offset": 0, "page_size": 10}
