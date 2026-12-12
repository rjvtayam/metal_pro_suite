"""Suite-wide test harness fix (Windows).

pytest-asyncio 0.26 `_provide_clean_event_loop` leaves a *fresh, never-run*
event loop installed in the policy after every async test, so library code that
calls `asyncio.get_event_loop()` does not get a closed loop back. On Windows a
`ProactorEventLoop` allocates its self-pipe as a socketpair in `__init__`, and
the plugin never closes that placeholder. The moment a later test replaces the
policy reference (any `asyncio.run`, any new loop), the socketpair is collected
as an unclosed socket; with `filterwarnings = ["error", ...]` that becomes a
`PytestUnraisableExceptionWarning` on an unrelated test.

Closing the placeholder after the item's fixtures are done keeps the warning
budget honest: every remaining ResourceWarning is a real leak in our code. The
closed loop stays installed (rather than being set to None) because
`policy.get_event_loop()` would otherwise create yet another orphan loop.
"""

import asyncio

import pytest


@pytest.hookimpl(trylast=True)
def pytest_runtest_teardown(item, nextitem):
    policy = asyncio.get_event_loop_policy()
    loop = getattr(getattr(policy, "_local", None), "_loop", None)
    if loop is None or loop.is_running() or loop.is_closed():
        return
    loop.close()
