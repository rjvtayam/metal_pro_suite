"""Frontend/backend RBAC parity (docs/UPGRADE_PLAN.md, Phase 1).

The UI mirrors the server's role→permission map so users never see a button
that will 403. That mirror is only safe while both maps are identical — this
test parses `frontend/src/features/auth/permissions.ts` and compares it to
`app.core.rbac.ROLE_PERMISSIONS` verbatim. Drift fails CI.
"""

import re
from pathlib import Path

import pytest

from app.core.rbac import ROLE_PERMISSIONS

PERMISSIONS_TS = (
    Path(__file__).resolve().parents[2] / "frontend/src/features/auth/permissions.ts"
)

# role: new Set([ 'a', 'b', ... ]),  — capture the quoted strings per role
_BLOCK_RE = re.compile(r"(\w+):\s*new Set\(\[(.*?)\]\)", re.DOTALL)
_STRING_RE = re.compile(r"'([^']+)'")


def _parse_ui_map() -> dict[str, set[str]]:
    source = PERMISSIONS_TS.read_text(encoding="utf-8")
    blocks = _BLOCK_RE.findall(source)
    assert blocks, f"no role blocks found in {PERMISSIONS_TS}"
    return {role: set(_STRING_RE.findall(body)) for role, body in blocks}


@pytest.mark.skipif(not PERMISSIONS_TS.exists(), reason="frontend not checked out")
def test_ui_permission_map_matches_backend():
    ui = _parse_ui_map()
    server = {role.value: perms for role, perms in ROLE_PERMISSIONS.items()}

    assert set(ui) == set(server), "role names drifted between UI and API"
    for role in sorted(server):
        missing_in_ui = server[role] - ui[role]
        extra_in_ui = ui[role] - server[role]
        assert not missing_in_ui, f"{role}: UI is missing {sorted(missing_in_ui)}"
        assert not extra_in_ui, f"{role}: UI grants {sorted(extra_in_ui)} that the API denies"


def test_parser_reads_the_real_file():
    """Guard the parser itself: admin must be the wildcard role."""
    ui = _parse_ui_map()
    assert ui["admin"] == {"*"}
    assert "quotation.write" in ui["sales_estimator"]
