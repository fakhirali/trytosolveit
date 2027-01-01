"""Saved model settings: file, permissions, and what wins over what."""

import json
import stat

import pytest
from traitlets.config import Config

from trytosolveit import config
from trytosolveit.app import TryToSolveItConfig, apply_saved

ENV = (
    "TRYTOSOLVEIT_BASE_URL",
    "TRYTOSOLVEIT_MODEL",
    "TRYTOSOLVEIT_API_KEY",
    "TRYTOSOLVEIT_REASONING_EFFORT",
)


@pytest.fixture
def cfgdir(tmp_path, monkeypatch):
    monkeypatch.setenv("TRYTOSOLVEIT_CONFIG_DIR", str(tmp_path))
    for name in ENV:
        monkeypatch.delenv(name, raising=False)
    return tmp_path


def test_save_creates_a_private_file(cfgdir):
    config.save({"base_url": "https://example.test/v1", "api_key": "sk-1"})
    path = config.config_path()
    assert path == cfgdir / "config.json"
    assert stat.S_IMODE(path.stat().st_mode) == 0o600
    assert json.loads(path.read_text())["api_key"] == "sk-1"


def test_save_merges_with_what_is_there(cfgdir):
    config.save({"model": "large"})
    config.save({"base_url": "https://example.test/v1"})
    assert config.load() == {"model": "large", "base_url": "https://example.test/v1"}


def test_unknown_fields_and_wrong_types_are_dropped(cfgdir):
    config.save({"model": "large", "extra": "ignored", "api_key": 3})
    assert config.load() == {"model": "large"}


def test_a_broken_file_reads_as_empty(cfgdir):
    (cfgdir / "config.json").write_text("{not json")
    assert config.load() == {}


def test_saved_values_fill_untouched_traits(cfgdir):
    config.save({"model": "saved-model", "api_key": "sk-1"})
    cfg = TryToSolveItConfig()
    apply_saved(cfg)
    assert cfg.model == "saved-model"
    assert cfg.api_key == "sk-1"


def test_environment_beats_the_saved_file(cfgdir, monkeypatch):
    config.save({"model": "saved-model"})
    monkeypatch.setenv("TRYTOSOLVEIT_MODEL", "env-model")
    cfg = TryToSolveItConfig()
    apply_saved(cfg)
    assert cfg.model == "env-model"


def test_reasoning_effort_round_trips_through_saved_file(cfgdir, monkeypatch):
    config.save({"reasoning_effort": "high"})
    cfg = TryToSolveItConfig()
    apply_saved(cfg)
    assert cfg.reasoning_effort == "high"

    monkeypatch.setenv("TRYTOSOLVEIT_REASONING_EFFORT", "low")
    cfg = TryToSolveItConfig()
    apply_saved(cfg)
    assert cfg.reasoning_effort == "low"


def test_jupyter_config_beats_the_saved_file(cfgdir):
    config.save({"model": "saved-model"})
    deployed = Config()
    deployed.TryToSolveItConfig.model = "deployed-model"
    cfg = TryToSolveItConfig(config=deployed)
    apply_saved(cfg)
    assert cfg.model == "deployed-model"
