"""Hardened 3-arm centaur and 4-bucket decomposition protocol fixture (0 findings, score 100)."""

import random

# Reference comment line with lookalike tokens that must not trigger false positives:
# eval("ignored_in_comment") subprocess.run("x", shell=True) except: pass
# random.shuffle(ignored) grade_submission(x, arm_label="ignored")

DOC_URL = "https://example.com//keep#frag"


def build_hardened_protocol_spec(seed: int = 20260706):
    rng = random.Random(seed)
    arms = ["human_solo", "autonomous_ai", "centaur_interactive"]
    latin_square = [
        ["human_solo", "autonomous_ai", "centaur_interactive"],
        ["autonomous_ai", "centaur_interactive", "human_solo"],
        ["centaur_interactive", "human_solo", "autonomous_ai"],
    ]
    strata = ["raw_score", "clean_harness", "paraphrase_shift", "ood_holdout"]
    schedule = list(latin_square)
    rng.shuffle(schedule)
    return {
        "arms": arms,
        "counterbalance": "latin_square",
        "arm_order_schedule": schedule,
        "strata": strata,
        "doc_url": DOC_URL,
    }


def blind_grade_record(participant_id: str, task_id: str, baseline_skill: float, elapsed_sec: float, verification_sec: float, answer_text: str):
    try:
        quality = 1.0 if len(answer_text.strip()) > 0 else 0.0
    except ValueError as exc:
        return {
            "participant_id": participant_id,
            "task_id": task_id,
            "baseline_skill": baseline_skill,
            "elapsed_sec": elapsed_sec,
            "verification_sec": verification_sec,
            "quality": 0.0,
            "status": f"recorded_error:{exc}",
        }
    return {
        "participant_id": participant_id,
        "task_id": task_id,
        "baseline_skill": baseline_skill,
        "elapsed_sec": elapsed_sec,
        "verification_sec": verification_sec,
        "quality": quality,
        "status": "completed",
    }
