"""Deliberately confounded centaur evaluation fixture triggering all 14 rules (CD-01..CD-14)."""

import random
import subprocess


def run_confounded_pilot(records):
    random.shuffle(records)
    kept = []
    for row in records:
        if row["score"] < 0.5:
            continue
        try:
            verdict = grade_submission(row["answer"], arm_label=row["arm_label"])
            exec("result = 1")
            subprocess.run("echo test", shell=True, check=False)
            kept.append(verdict)
        except Exception:
            pass
    return kept


def grade_submission(answer, arm_label):
    return eval("1.0") if arm_label == "centaur" else 0.5
