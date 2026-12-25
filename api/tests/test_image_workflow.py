"""#59: a green CI run on main builds the API image and pushes it to GHCR."""
from pathlib import Path

import pytest

yaml = pytest.importorskip("yaml")

WORKFLOW = Path(__file__).resolve().parents[2] / ".github" / "workflows" / "image.yml"


@pytest.fixture(scope="module")
def wf():
    return yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))


def test_runs_only_after_ci_finishes_on_main(wf):
    # PyYAML reads the bare key `on` as True.
    trigger = wf[True]["workflow_run"]
    assert trigger["workflows"] == ["CI"]
    assert trigger["types"] == ["completed"]
    assert trigger["branches"] == ["main"]


def test_a_failed_ci_run_builds_nothing(wf):
    (job,) = wf["jobs"].values()
    cond = job["if"]
    assert "github.event.workflow_run.conclusion == 'success'" in cond
    assert "github.event.workflow_run.event == 'push'" in cond


def test_pushes_the_tested_commit_with_sha_and_latest_tags(wf):
    (job,) = wf["jobs"].values()
    assert job["permissions"] == {"contents": "read", "packages": "write"}
    steps = {s.get("uses", "").split("@")[0]: s for s in job["steps"]}
    assert steps["actions/checkout"]["with"]["ref"] == "${{ github.event.workflow_run.head_sha }}"
    assert steps["docker/login-action"]["with"]["password"] == "${{ secrets.GITHUB_TOKEN }}"
    build = steps["docker/build-push-action"]["with"]
    assert build["push"] is True
    assert build["tags"].splitlines() == [
        "ghcr.io/jomar77/lottonz-api:${{ github.event.workflow_run.head_sha }}",
        "ghcr.io/jomar77/lottonz-api:latest",
    ]
