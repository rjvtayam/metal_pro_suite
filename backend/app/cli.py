"""One-off operational commands (docs/DEPLOYMENT_PLAN.md P0-5).

The API cannot create the first administrator — ``POST /users`` requires an
existing admin — so a fresh production database bootstraps with::

    docker compose run --rm app python -m app.cli create-admin

Credentials come from ``--email`` / ``--password``, the
``BOOTSTRAP_ADMIN_EMAIL`` / ``BOOTSTRAP_ADMIN_PASSWORD`` environment
variables (plan §6), or an interactive prompt. The command is one-shot: it
refuses to touch a database that already has users, so it is safe to re-run
and safe to leave in a runbook.
"""

import argparse
import asyncio
import getpass
import os
import sys

from sqlalchemy import func, select

from app.core.db import SessionLocal
from app.modules.users import service
from app.modules.users.models import User, UserRole

# Mirrors the API schema limits (users/schemas.py) so a bootstrap account is
# indistinguishable from one created through the UI.
_PASSWORD_MIN, _PASSWORD_MAX = 8, 200
_FULL_NAME_MIN, _FULL_NAME_MAX = 2, 200


def _resolve_password(flag: str | None) -> str:
    password = flag or os.environ.get("BOOTSTRAP_ADMIN_PASSWORD")
    if not password:
        password = getpass.getpass("Admin password: ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            raise SystemExit("error: passwords do not match")
    if not _PASSWORD_MIN <= len(password) <= _PASSWORD_MAX:
        raise SystemExit(
            f"error: password must be {_PASSWORD_MIN}-{_PASSWORD_MAX} characters"
        )
    return password


async def _count_users(session) -> int:
    """Users in the database — 0 means a fresh bootstrap target (plan P0-5)."""
    return (await session.execute(select(func.count()).select_from(User))).scalar_one()


async def _create_admin(email: str, password: str, full_name: str) -> int:
    async with SessionLocal() as session:
        existing = await _count_users(session)
        if existing:
            print(
                f"{existing} user(s) already exist — nothing to do. "
                "Bootstrap only runs against an empty database."
            )
            return 0
        user = await service.create_user(
            session,
            email=email.strip().lower(),
            password=password,
            full_name=full_name,
            role=UserRole.ADMIN,
        )
        await session.commit()
        # expire_on_commit=False keeps the attributes readable after commit.
        print(f"Created admin {user.email} (id={user.id})")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m app.cli",
        description="METAL PRO SUITE operational commands.",
    )
    sub = parser.add_subparsers(dest="command", required=True)

    admin = sub.add_parser(
        "create-admin",
        help="create the first admin on an empty database (plan P0-5)",
    )
    admin.add_argument("--email", default=os.environ.get("BOOTSTRAP_ADMIN_EMAIL"))
    admin.add_argument("--full-name", default="Administrator")
    admin.add_argument("--password", default=None)
    admin.add_argument(
        "--if-env",
        action="store_true",
        help="exit 0 quietly when BOOTSTRAP_ADMIN_EMAIL/PASSWORD are unset (container entrypoint)",
    )

    args = parser.parse_args(argv)

    if args.command == "create-admin":
        if args.if_env and (
            not args.email or not (args.password or os.environ.get("BOOTSTRAP_ADMIN_PASSWORD"))
        ):
            return 0
        if not args.email or "@" not in args.email:
            print(
                "error: provide --email or set BOOTSTRAP_ADMIN_EMAIL",
                file=sys.stderr,
            )
            return 2
        if not _FULL_NAME_MIN <= len(args.full_name) <= _FULL_NAME_MAX:
            print(
                f"error: --full-name must be {_FULL_NAME_MIN}-{_FULL_NAME_MAX} characters",
                file=sys.stderr,
            )
            return 2
        password = _resolve_password(args.password)
        return asyncio.run(_create_admin(args.email, password, args.full_name))
    return 2  # unreachable: subparsers are required


if __name__ == "__main__":
    raise SystemExit(main())
