from __future__ import annotations

import ast
import json
import math
import statistics
import sys
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

ENGINE_NAME = "CentaurDecomp-MCP"
ENGINE_VERSION = "1.0.0"
PROVENANCE_DISCLOSURE = "deterministic_synthetic_calibration_fixtures_not_live_human_or_llm_trials"

PROTOCOL_RULES: List[Dict[str, str]] = [
    {
        "id": "CD-01",
        "severity": "error",
        "category": "centaur_control_arm",
        "title": "Missing human-solo control arm",
        "description": "Centaur protocol must define a human_solo baseline arm to measure marginal human lift.",
    },
    {
        "id": "CD-02",
        "severity": "error",
        "category": "centaur_control_arm",
        "title": "Missing autonomous set-and-forget AI arm",
        "description": "Centaur protocol must include an autonomous_ai arm to test interactive vs set-and-forget dominance.",
    },
    {
        "id": "CD-03",
        "severity": "error",
        "category": "four_bucket_decomp",
        "title": "Missing OOD / post-cutoff holdout stratum",
        "description": "Decomposition spec must include an ood_holdout or post_cutoff stratum to isolate true OOD generalization.",
    },
    {
        "id": "CD-04",
        "severity": "error",
        "category": "four_bucket_decomp",
        "title": "Missing paraphrase / isomorphic shift stratum",
        "description": "Decomposition spec must include paraphrase_shift or isomorphic_transform items to separate memorization from shallow generalization.",
    },
    {
        "id": "CD-05",
        "severity": "error",
        "category": "four_bucket_decomp",
        "title": "Missing clean-harness / canary-scrubbed baseline",
        "description": "Decomposition spec must include a clean_harness or canary_scrubbed control to isolate cheating and harness leakage.",
    },
    {
        "id": "CD-06",
        "severity": "error",
        "category": "experimental_validity",
        "title": "Missing arm-order counterbalancing / randomization",
        "description": "Within-subject centaur protocols must counterbalance or randomize arm order (counterbalance / latin_square / arm_order_schedule) to avoid learning-effect confounds.",
    },
    {
        "id": "CD-07",
        "severity": "warning",
        "category": "economics_externalities",
        "title": "Missing wall-clock time and verification/rework telemetry",
        "description": "Protocol must record elapsed_sec and verification_sec or rework_sec to measure friction-adjusted marginal product lift.",
    },
    {
        "id": "CD-08",
        "severity": "error",
        "category": "blinding_integrity",
        "title": "Unblinded rater or arm-label leakage into grader",
        "description": "Grading call must not pass arm_label, is_ai_assisted, or model_arm directly into evaluator inputs.",
    },
    {
        "id": "CD-09",
        "severity": "error",
        "category": "selection_bias",
        "title": "Post-hoc cherry-picking or survivor-bias filtering",
        "description": "Protocol must not discard failed or low-scoring trajectories before aggregation (inflates lift and hides regressions).",
    },
    {
        "id": "CD-10",
        "severity": "warning",
        "category": "heterogeneous_effects",
        "title": "Missing baseline human skill stratification",
        "description": "Centaur protocol must capture baseline_skill or novice_expert_stratum to distinguish skill compression from expert amplification.",
    },
    {
        "id": "CD-11",
        "severity": "error",
        "category": "reproducibility",
        "title": "Unseeded randomization in trial assignment",
        "description": "Calls to random.shuffle/choice/sample or np.random without an explicit seeded RNG break replication.",
    },
    {
        "id": "CD-12",
        "severity": "warning",
        "category": "paired_design",
        "title": "Missing paired participant_id and task_id linkage",
        "description": "Trial records must retain both participant_id and task_id to support paired statistical inference.",
    },
    {
        "id": "CD-13",
        "severity": "error",
        "category": "telemetry_integrity",
        "title": "Silent exception swallowing in trial execution",
        "description": "Bare or silent except: pass handlers mask autonomous timeout and crash failures.",
    },
    {
        "id": "CD-14",
        "severity": "error",
        "category": "sandbox_security",
        "title": "Unisolated dynamic code execution in harness or grader",
        "description": "eval(), exec(), or subprocess(..., shell=True) creates a benchmark-cheating and sandbox-escape vector.",
    },
]

RULE_MAP: Dict[str, Dict[str, str]] = {rule["id"]: rule for rule in PROTOCOL_RULES}


def _round6(val: float) -> float:
    return round(float(val), 6)


def _ensure_finite_number(val: Any, name: str) -> float:
    if isinstance(val, bool) or not isinstance(val, (int, float)):
        raise ValueError(f"{name} must be a finite number")
    num = float(val)
    if not math.isfinite(num):
        raise ValueError(f"{name} must be finite")
    return num


def _ensure_unit_interval(val: Any, name: str) -> float:
    num = _ensure_finite_number(val, name)
    if num < 0.0 or num > 1.0:
        raise ValueError(f"{name} must be within [0, 1]")
    return num


def _betacf(a: float, b: float, x: float) -> float:
    max_iter = 200
    eps = 3.0e-12
    fpmin = 1.0e-30
    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1.0 / d
    h = d
    for m in range(1, max_iter + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        h *= d * c
        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break
    return h


def reg_incomplete_beta(x: float, a: float, b: float) -> float:
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    bt = math.exp(
        math.lgamma(a + b)
        - math.lgamma(a)
        - math.lgamma(b)
        + a * math.log(x)
        + b * math.log(1.0 - x)
    )
    if x < (a + 1.0) / (a + b + 2.0):
        return bt * _betacf(a, b, x) / a
    return 1.0 - bt * _betacf(b, a, 1.0 - x) / b


def student_t_two_sided_pvalue(t_stat: float, df: int) -> float:
    if df < 1:
        raise ValueError("df must be >= 1")
    if not math.isfinite(t_stat):
        return 0.0
    if t_stat == 0.0:
        return 1.0
    x = float(df) / (float(df) + t_stat * t_stat)
    p = reg_incomplete_beta(x, 0.5 * float(df), 0.5)
    return max(0.0, min(1.0, p))


def student_t_critical_two_sided(df: int, alpha: float = 0.05) -> float:
    if df < 1:
        raise ValueError("df must be >= 1")
    if alpha <= 0.0 or alpha >= 1.0:
        raise ValueError("alpha must be in (0, 1)")
    lo = 0.0
    hi = 2.0
    while student_t_two_sided_pvalue(hi, df) > alpha and hi < 1.0e6:
        hi *= 2.0
    for _ in range(90):
        mid = 0.5 * (lo + hi)
        if student_t_two_sided_pvalue(mid, df) > alpha:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def _paired_t_summary(diffs: Sequence[float]) -> Dict[str, Any]:
    n = len(diffs)
    if n < 2:
        raise ValueError("at least 2 paired observations are required")
    df = n - 1
    mean_d = sum(diffs) / float(n)
    var_d = sum((d - mean_d) ** 2 for d in diffs) / float(df)
    sd_d = math.sqrt(max(0.0, var_d))
    se_d = sd_d / math.sqrt(float(n))
    t_crit = student_t_critical_two_sided(df, 0.05)
    if sd_d == 0.0:
        if mean_d == 0.0:
            t_stat = 0.0
            p_val = 1.0
            hedges_g = 0.0
        else:
            t_stat = 1.0e9 if mean_d > 0.0 else -1.0e9
            p_val = 0.0
            hedges_g = 1.0e9 if mean_d > 0.0 else -1.0e9
        ci_lo = mean_d
        ci_hi = mean_d
    else:
        t_stat = mean_d / se_d
        p_val = student_t_two_sided_pvalue(t_stat, df)
        ci_lo = mean_d - t_crit * se_d
        ci_hi = mean_d + t_crit * se_d
        j_corr = 1.0 - (3.0 / float(4 * df - 1))
        hedges_g = (mean_d / sd_d) * j_corr
    return {
        "n": n,
        "df": df,
        "mean_diff": _round6(mean_d),
        "sd_diff": _round6(sd_d),
        "se_diff": _round6(se_d),
        "t_stat": _round6(t_stat),
        "t_crit_95": _round6(t_crit),
        "two_sided_p_value": _round6(p_val),
        "ci95_low": _round6(ci_lo),
        "ci95_high": _round6(ci_hi),
        "hedges_g": _round6(hedges_g),
    }


def _validate_strata(strata: Sequence[Dict[str, Any]], label: str) -> List[Dict[str, Any]]:
    if not isinstance(strata, (list, tuple)) or len(strata) == 0:
        raise ValueError(f"{label} must be a non-empty list")
    cleaned: List[Dict[str, Any]] = []
    seen_ids: Set[str] = set()
    for idx, row in enumerate(strata):
        if not isinstance(row, dict):
            raise ValueError(f"{label}[{idx}] must be an object")
        sid = row.get("stratum_id")
        if not isinstance(sid, str) or not sid.strip():
            raise ValueError(f"{label}[{idx}].stratum_id must be a non-empty string")
        if sid in seen_ids:
            raise ValueError(f"duplicate stratum_id '{sid}' in {label}")
        seen_ids.add(sid)
        weight = _ensure_finite_number(row.get("weight", 1.0), f"{label}[{idx}].weight")
        if weight <= 0.0:
            raise ValueError(f"{label}[{idx}].weight must be > 0")
        raw_s = _ensure_unit_interval(row.get("raw_score"), f"{label}[{idx}].raw_score")
        clean_s = _ensure_unit_interval(row.get("clean_score"), f"{label}[{idx}].clean_score")
        para_s = _ensure_unit_interval(row.get("paraphrase_score"), f"{label}[{idx}].paraphrase_score")
        ood_s = _ensure_unit_interval(row.get("ood_score"), f"{label}[{idx}].ood_score")
        cleaned.append(
            {
                "stratum_id": sid.strip(),
                "weight": weight,
                "raw_score": raw_s,
                "clean_score": clean_s,
                "paraphrase_score": para_s,
                "ood_score": ood_s,
            }
        )
    return cleaned


def _decompose_single(rows: List[Dict[str, Any]]) -> Dict[str, Any]:
    total_w = sum(r["weight"] for r in rows)
    raw_m = sum(r["weight"] * r["raw_score"] for r in rows) / total_w
    clean_m = sum(r["weight"] * r["clean_score"] for r in rows) / total_w
    para_m = sum(r["weight"] * r["paraphrase_score"] for r in rows) / total_w
    ood_m = sum(r["weight"] * r["ood_score"] for r in rows) / total_w

    c_val = raw_m - clean_m
    m_val = clean_m - para_m
    s_val = para_m - ood_m
    o_val = ood_m
    identity_err = abs((c_val + m_val + s_val + o_val) - raw_m)

    spurious_num = max(0.0, c_val) + max(0.0, m_val)
    spurious_frac = (spurious_num / raw_m) if raw_m > 1.0e-12 else 0.0
    ood_retention = (ood_m / clean_m) if clean_m > 1.0e-12 else 0.0
    gen_gap = clean_m - ood_m

    non_mono = 0
    per_stratum: List[Dict[str, Any]] = []
    for r in rows:
        sc = r["raw_score"] - r["clean_score"]
        sm = r["clean_score"] - r["paraphrase_score"]
        ss = r["paraphrase_score"] - r["ood_score"]
        so = r["ood_score"]
        is_mono = (sc >= -1.0e-12) and (sm >= -1.0e-12) and (ss >= -1.0e-12)
        if not is_mono:
            non_mono += 1
        per_stratum.append(
            {
                "stratum_id": r["stratum_id"],
                "weight": _round6(r["weight"]),
                "cheating_leakage": _round6(sc),
                "memorization": _round6(sm),
                "shallow_generalization": _round6(ss),
                "ood_generalization": _round6(so),
                "monotone": is_mono,
            }
        )

    return {
        "n_strata": len(rows),
        "total_weight": _round6(total_w),
        "raw_mean": _round6(raw_m),
        "clean_mean": _round6(clean_m),
        "paraphrase_mean": _round6(para_m),
        "ood_mean": _round6(ood_m),
        "buckets": {
            "cheating_leakage": _round6(c_val),
            "memorization": _round6(m_val),
            "shallow_generalization": _round6(s_val),
            "ood_generalization": _round6(o_val),
        },
        "telescoping_identity_abs_error": _round6(identity_err),
        "spurious_fraction": _round6(spurious_frac),
        "ood_retention_ratio": _round6(ood_retention),
        "generalization_gap": _round6(gen_gap),
        "non_monotone_strata_count": non_mono,
        "per_stratum": per_stratum,
        "_raw_exact": {
            "raw": raw_m,
            "c": c_val,
            "m": m_val,
            "s": s_val,
            "o": o_val,
            "gap": gen_gap,
        },
    }


def decompose_benchmark_gains(
    strata: Sequence[Dict[str, Any]],
    baseline_strata: Optional[Sequence[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    cand_rows = _validate_strata(strata, "strata")
    cand = _decompose_single(cand_rows)
    cand_exact = cand.pop("_raw_exact")

    result: Dict[str, Any] = {
        "engine": ENGINE_NAME,
        "version": ENGINE_VERSION,
        "candidate": cand,
        "model_pair_gain": None,
    }

    if baseline_strata is not None:
        base_rows = _validate_strata(baseline_strata, "baseline_strata")
        base_by_id = {r["stratum_id"]: r for r in base_rows}
        cand_ids = [r["stratum_id"] for r in cand_rows]
        if set(base_by_id.keys()) != set(cand_ids):
            raise ValueError("baseline_strata must have the exact same stratum_id set as strata")
        aligned_base = [base_by_id[sid] for sid in cand_ids]
        base = _decompose_single(aligned_base)
        base_exact = base.pop("_raw_exact")

        d_raw = cand_exact["raw"] - base_exact["raw"]
        d_c = cand_exact["c"] - base_exact["c"]
        d_m = cand_exact["m"] - base_exact["m"]
        d_s = cand_exact["s"] - base_exact["s"]
        d_o = cand_exact["o"] - base_exact["o"]
        d_err = abs((d_c + d_m + d_s + d_o) - d_raw)
        d_gap = cand_exact["gap"] - base_exact["gap"]
        ood_gain_share = _round6(d_o / d_raw) if abs(d_raw) > 1.0e-12 else None

        reg_mags: List[float] = []
        reg_ids: List[str] = []
        for c_row, b_row in zip(cand_rows, aligned_base):
            if c_row["ood_score"] < b_row["ood_score"] - 1.0e-12:
                reg_mags.append(b_row["ood_score"] - c_row["ood_score"])
                reg_ids.append(c_row["stratum_id"])

        med_reg = statistics.median(reg_mags) if reg_mags else 0.0
        result["baseline"] = base
        result["model_pair_gain"] = {
            "delta_raw": _round6(d_raw),
            "delta_buckets": {
                "delta_cheating_leakage": _round6(d_c),
                "delta_memorization": _round6(d_m),
                "delta_shallow_generalization": _round6(d_s),
                "delta_ood_generalization": _round6(d_o),
            },
            "delta_telescoping_abs_error": _round6(d_err),
            "delta_generalization_gap": _round6(d_gap),
            "ood_gain_share": ood_gain_share,
            "regression_strata_count": len(reg_ids),
            "regression_incidence_rate": _round6(len(reg_ids) / float(len(cand_rows))),
            "median_ood_regression_magnitude": _round6(med_reg),
            "regressed_stratum_ids": reg_ids,
        }

    return result


def compute_centaur_lift(
    trials: Sequence[Dict[str, Any]],
    value_per_quality_unit: float = 100.0,
    human_time_cost_per_hour: float = 25.0,
) -> Dict[str, Any]:
    if not isinstance(trials, (list, tuple)) or len(trials) < 2:
        raise ValueError("trials must be a list of at least 2 paired trial records")
    v_unit = _ensure_finite_number(value_per_quality_unit, "value_per_quality_unit")
    w_hour = _ensure_finite_number(human_time_cost_per_hour, "human_time_cost_per_hour")
    if v_unit <= 0.0 or w_hour < 0.0:
        raise ValueError("value_per_quality_unit must be > 0 and human_time_cost_per_hour >= 0")

    hq: List[float] = []
    aq: List[float] = []
    cq: List[float] = []
    ht: List[float] = []
    at_eff: List[float] = []
    ct_eff: List[float] = []
    acost: List[float] = []
    ccost: List[float] = []
    skills: List[float] = []
    diffs_ch: List[float] = []
    diffs_ca: List[float] = []
    seen_ids: Set[str] = set()

    for idx, row in enumerate(trials):
        if not isinstance(row, dict):
            raise ValueError(f"trials[{idx}] must be an object")
        tid = row.get("trial_id")
        if not isinstance(tid, str) or not tid.strip():
            raise ValueError(f"trials[{idx}].trial_id must be a non-empty string")
        if tid in seen_ids:
            raise ValueError(f"duplicate trial_id '{tid}'")
        seen_ids.add(tid)

        sk = _ensure_unit_interval(row.get("baseline_skill"), f"trials[{idx}].baseline_skill")
        h_q = _ensure_unit_interval(row.get("human_quality"), f"trials[{idx}].human_quality")
        a_q = _ensure_unit_interval(row.get("autonomous_quality"), f"trials[{idx}].autonomous_quality")
        c_q = _ensure_unit_interval(row.get("centaur_quality"), f"trials[{idx}].centaur_quality")

        h_s = _ensure_finite_number(row.get("human_sec"), f"trials[{idx}].human_sec")
        a_s = _ensure_finite_number(row.get("autonomous_sec"), f"trials[{idx}].autonomous_sec")
        a_rw = _ensure_finite_number(row.get("autonomous_rework_sec", 0.0), f"trials[{idx}].autonomous_rework_sec")
        c_s = _ensure_finite_number(row.get("centaur_sec"), f"trials[{idx}].centaur_sec")
        c_fr = _ensure_finite_number(row.get("centaur_friction_sec", 0.0), f"trials[{idx}].centaur_friction_sec")
        a_usd = _ensure_finite_number(row.get("autonomous_compute_usd", 0.0), f"trials[{idx}].autonomous_compute_usd")
        c_usd = _ensure_finite_number(row.get("centaur_compute_usd", 0.0), f"trials[{idx}].centaur_compute_usd")

        if h_s <= 0.0 or a_s <= 0.0 or c_s <= 0.0 or a_rw < 0.0 or c_fr < 0.0 or a_usd < 0.0 or c_usd < 0.0:
            raise ValueError(f"trials[{idx}] durations must be positive and overheads/costs non-negative")

        skills.append(sk)
        hq.append(h_q)
        aq.append(a_q)
        cq.append(c_q)
        ht.append(h_s)
        at_eff.append(a_s + a_rw)
        ct_eff.append(c_s + c_fr)
        acost.append(a_usd)
        ccost.append(c_usd)
        diffs_ch.append(c_q - h_q)
        diffs_ca.append(c_q - a_q)

    n = float(len(trials))
    m_hq = sum(hq) / n
    m_aq = sum(aq) / n
    m_cq = sum(cq) / n
    m_ht = sum(ht) / n
    m_at = sum(at_eff) / n
    m_ct = sum(ct_eff) / n
    m_acost = sum(acost) / n
    m_ccost = sum(ccost) / n

    ch_stats = _paired_t_summary(diffs_ch)
    ca_stats = _paired_t_summary(diffs_ca)
    synergy = m_cq - max(m_hq, m_aq)

    # OLS regression of centaur lift (y_i = q_C - q_H) on baseline_skill (x_i)
    m_x = sum(skills) / n
    m_y = sum(diffs_ch) / n
    s_xx = sum((x - m_x) ** 2 for x in skills)
    s_yy = sum((y - m_y) ** 2 for y in diffs_ch)
    s_xy = sum((x - m_x) * (y - m_y) for x, y in zip(skills, diffs_ch))
    if s_xx > 1.0e-12:
        slope = s_xy / s_xx
        intercept = m_y - slope * m_x
        pearson_r = (s_xy / math.sqrt(s_xx * s_yy)) if s_yy > 1.0e-12 else 0.0
    else:
        slope = 0.0
        intercept = m_y
        pearson_r = 0.0

    if slope < -0.05:
        eq_regime = "skill_compression_lifts_novices"
    elif slope > 0.05:
        eq_regime = "expert_amplification"
    else:
        eq_regime = "skill_neutral"

    qat_h = m_hq / (m_ht / 3600.0)
    qat_a = m_aq / (m_at / 3600.0)
    qat_c = m_cq / (m_ct / 3600.0)
    mpl_ratio = (qat_c / qat_h) if qat_h > 1.0e-12 else 0.0
    c_vs_a_qat = (qat_c / qat_a) if qat_a > 1.0e-12 else 0.0

    u_h = v_unit * m_hq - w_hour * (m_ht / 3600.0)
    u_a = v_unit * m_aq - w_hour * (m_at / 3600.0) - m_acost
    u_c = v_unit * m_cq - w_hour * (m_ct / 3600.0) - m_ccost
    u_gain_best = u_c - max(u_h, u_a)

    return {
        "engine": ENGINE_NAME,
        "version": ENGINE_VERSION,
        "n_trials": len(trials),
        "arm_means": {
            "human_quality": _round6(m_hq),
            "autonomous_quality": _round6(m_aq),
            "centaur_quality": _round6(m_cq),
            "human_effective_sec": _round6(m_ht),
            "autonomous_effective_sec": _round6(m_at),
            "centaur_effective_sec": _round6(m_ct),
        },
        "centaur_synergy_index": _round6(synergy),
        "centaur_strictly_superadditive": synergy > 0.0,
        "centaur_over_human": ch_stats,
        "centaur_over_autonomous": ca_stats,
        "skill_equalization": {
            "slope": _round6(slope),
            "intercept": _round6(intercept),
            "pearson_r": _round6(pearson_r),
            "regime": eq_regime,
        },
        "throughput_and_utility": {
            "qat_human_per_hour": _round6(qat_h),
            "qat_autonomous_per_hour": _round6(qat_a),
            "qat_centaur_per_hour": _round6(qat_c),
            "marginal_product_lift_ratio": _round6(mpl_ratio),
            "interactive_vs_autonomous_qat_ratio": _round6(c_vs_a_qat),
            "net_utility_human_usd": _round6(u_h),
            "net_utility_autonomous_usd": _round6(u_a),
            "net_utility_centaur_usd": _round6(u_c),
            "centaur_net_utility_gain_vs_best_alt_usd": _round6(u_gain_best),
        },
    }


def _call_dotted_name(func_node: ast.AST) -> str:
    if isinstance(func_node, ast.Name):
        return func_node.id
    if isinstance(func_node, ast.Attribute):
        parent = _call_dotted_name(func_node.value)
        return f"{parent}.{func_node.attr}" if parent else func_node.attr
    return ""


class _CentaurProtocolAstVisitor(ast.NodeVisitor):
    def __init__(self) -> None:
        self.tokens: Set[str] = set()
        self.unblinded_lines: List[int] = []
        self.cherry_pick_lines: List[int] = []
        self.unseeded_lines: List[int] = []
        self.silent_except_lines: List[int] = []
        self.unsafe_exec_lines: List[int] = []
        self.seeded_rng_present: bool = False

    def _collect_token(self, text: str) -> None:
        low = text.lower()
        for piece in low.replace("-", "_").replace("/", "_").replace(".", "_").split():
            cleaned = "".join(ch if (ch.isalnum() or ch == "_") else " " for ch in piece)
            for tok in cleaned.split():
                if tok:
                    self.tokens.add(tok)

    def visit_Name(self, node: ast.Name) -> None:
        self._collect_token(node.id)
        self.generic_visit(node)

    def visit_Attribute(self, node: ast.Attribute) -> None:
        self._collect_token(node.attr)
        self.generic_visit(node)

    def visit_arg(self, node: ast.arg) -> None:
        self._collect_token(node.arg)
        self.generic_visit(node)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._collect_token(node.name)
        self.generic_visit(node)

    def visit_Constant(self, node: ast.Constant) -> None:
        if isinstance(node.value, str):
            self._collect_token(node.value)
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call) -> None:
        fname = _call_dotted_name(node.func)
        low_fname = fname.lower()

        if fname in {"eval", "exec"}:
            self.unsafe_exec_lines.append(node.lineno)
        if fname.startswith("subprocess."):
            for kw in node.keywords:
                if kw.arg == "shell" and isinstance(kw.value, ast.Constant) and kw.value.value is True:
                    self.unsafe_exec_lines.append(node.lineno)

        if fname in {"random.Random", "np.random.default_rng", "numpy.random.default_rng", "random.seed"}:
            if len(node.args) > 0 or len(node.keywords) > 0:
                self.seeded_rng_present = True
        if fname in {"random.shuffle", "random.choice", "random.sample", "np.random.permutation", "numpy.random.permutation"}:
            self.unseeded_lines.append(node.lineno)

        if any(k in low_fname for k in ("grade", "score", "judge", "evaluate", "rate")):
            leaked_names = {"arm_label", "is_ai_assisted", "model_arm", "treatment_arm"}
            found_leak = False
            for kw in node.keywords:
                if kw.arg and kw.arg.lower() in leaked_names:
                    found_leak = True
            for arg_node in node.args:
                if isinstance(arg_node, ast.Name) and arg_node.id.lower() in leaked_names:
                    found_leak = True
                if isinstance(arg_node, ast.Attribute) and arg_node.attr.lower() in leaked_names:
                    found_leak = True
            if found_leak:
                self.unblinded_lines.append(node.lineno)

        self.generic_visit(node)

    def visit_If(self, node: ast.If) -> None:
        test_src = ast.dump(node.test).lower()
        body_src = ast.dump(ast.Module(body=node.body, type_ignores=[])).lower()
        is_score_filter = any(k in test_src for k in ("score", "quality", "failed", "timeout", "timed_out"))
        drops_row = ("continue" in body_src) or ("drop" in body_src) or ("exclude" in body_src)
        if is_score_filter and drops_row:
            self.cherry_pick_lines.append(node.lineno)
        self.generic_visit(node)

    def visit_ListComp(self, node: ast.ListComp) -> None:
        for gen in node.generators:
            for if_node in gen.ifs:
                t_dump = ast.dump(if_node).lower()
                if any(k in t_dump for k in ("score", "quality", "failed", "timeout")):
                    self.cherry_pick_lines.append(node.lineno)
        self.generic_visit(node)

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        is_pass_only = len(node.body) == 1 and isinstance(node.body[0], ast.Pass)
        if node.type is None or is_pass_only:
            self.silent_except_lines.append(node.lineno)
        self.generic_visit(node)


def audit_centaur_protocol_source(
    source_text: str,
    filename: str = "protocol.py",
    sarif: bool = False,
) -> Dict[str, Any]:
    if not isinstance(source_text, str) or not source_text.strip():
        raise ValueError("source_text must be a non-empty string")
    tree = ast.parse(source_text, filename=filename)
    visitor = _CentaurProtocolAstVisitor()
    visitor.visit(tree)

    toks = visitor.tokens
    findings: List[Dict[str, Any]] = []

    def _add(rule_id: str, line: int, detail: str) -> None:
        rule = RULE_MAP[rule_id]
        findings.append(
            {
                "rule_id": rule_id,
                "severity": rule["severity"],
                "category": rule["category"],
                "line": line,
                "message": detail,
            }
        )

    if "human_solo" not in toks:
        _add("CD-01", 1, "Missing human_solo control arm identifier in protocol specification.")
    if "autonomous_ai" not in toks and "set_and_forget" not in toks:
        _add("CD-02", 1, "Missing autonomous_ai (set-and-forget) comparison arm in protocol specification.")
    if "ood_holdout" not in toks and "post_cutoff" not in toks and "ood_score" not in toks:
        _add("CD-03", 1, "Missing ood_holdout/post_cutoff stratum for true OOD decomposition.")
    if "paraphrase_shift" not in toks and "isomorphic_transform" not in toks and "paraphrase_score" not in toks:
        _add("CD-04", 1, "Missing paraphrase_shift/isomorphic_transform stratum separating memorization from shallow generalization.")
    if "clean_harness" not in toks and "canary_scrubbed" not in toks and "clean_score" not in toks:
        _add("CD-05", 1, "Missing clean_harness/canary_scrubbed baseline isolating cheating and harness leakage.")
    if not ({"counterbalance", "latin_square", "arm_order_schedule", "counterbalanced_arms"} & toks):
        _add("CD-06", 1, "Missing arm-order counterbalancing or Latin-square randomization schedule.")
    has_elapsed = "elapsed_sec" in toks or "wall_clock_sec" in toks
    has_friction = bool({"verification_sec", "rework_sec", "friction_sec"} & toks)
    if not (has_elapsed and has_friction):
        _add("CD-07", 1, "Missing wall-clock elapsed_sec and verification_sec/rework_sec overhead telemetry.")
    for ln in sorted(set(visitor.unblinded_lines)):
        _add("CD-08", ln, "Unblinded arm_label/is_ai_assisted passed directly into grading call.")
    for ln in sorted(set(visitor.cherry_pick_lines)):
        _add("CD-09", ln, "Post-hoc score/failure filtering drops trajectories before aggregation.")
    if not ({"baseline_skill", "novice_expert_stratum", "skill_stratum"} & toks):
        _add("CD-10", 1, "Missing baseline_skill or novice_expert_stratum capture for skill-equalization analysis.")
    if visitor.unseeded_lines and not visitor.seeded_rng_present:
        for ln in sorted(set(visitor.unseeded_lines)):
            _add("CD-11", ln, "Unseeded random module call detected without explicit seeded RNG.")
    if not ("participant_id" in toks and "task_id" in toks):
        _add("CD-12", 1, "Missing paired participant_id and task_id linkage fields.")
    for ln in sorted(set(visitor.silent_except_lines)):
        _add("CD-13", ln, "Silent or bare except: pass handler suppresses failure telemetry.")
    for ln in sorted(set(visitor.unsafe_exec_lines)):
        _add("CD-14", ln, "Unsafe dynamic code execution (eval/exec/shell=True) inside harness or grader.")

    distinct_rules = sorted({f["rule_id"] for f in findings})
    error_count = sum(1 for f in findings if f["severity"] == "error")
    warning_count = sum(1 for f in findings if f["severity"] == "warning")
    score = max(0, 100 - error_count * 10 - warning_count * 5)

    out: Dict[str, Any] = {
        "engine": ENGINE_NAME,
        "version": ENGINE_VERSION,
        "filename": filename,
        "rules_checked": len(PROTOCOL_RULES),
        "finding_count": len(findings),
        "distinct_rules_triggered": distinct_rules,
        "error_count": error_count,
        "warning_count": warning_count,
        "protocol_score": score,
        "passed": len(findings) == 0,
        "findings": findings,
    }
    if sarif:
        out["sarif"] = build_sarif_report(findings, filename)
    return out


def build_sarif_report(findings: Sequence[Dict[str, Any]], filename: str) -> Dict[str, Any]:
    return {
        "$schema": "https://json.schemastore.org/sarif-2.1.0.json",
        "version": "2.1.0",
        "runs": [
            {
                "tool": {
                    "driver": {
                        "name": ENGINE_NAME,
                        "version": ENGINE_VERSION,
                        "rules": [
                            {
                                "id": r["id"],
                                "shortDescription": {"text": r["title"]},
                                "fullDescription": {"text": r["description"]},
                                "defaultConfiguration": {"level": r["severity"]},
                            }
                            for r in PROTOCOL_RULES
                        ],
                    }
                },
                "results": [
                    {
                        "ruleId": f["rule_id"],
                        "level": f["severity"],
                        "message": {"text": f["message"]},
                        "locations": [
                            {
                                "physicalLocation": {
                                    "artifactLocation": {"uri": filename},
                                    "region": {"startLine": max(1, int(f["line"]))},
                                }
                            }
                        ],
                    }
                    for f in findings
                ],
            }
        ],
    }


def get_reference_fixtures() -> Dict[str, Any]:
    return {
        "provenance_disclosure": PROVENANCE_DISCLOSURE,
        "fixture_ids": ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05"],
        "CD-FIX-01": {
            "description": "Synthetic single-model 4-bucket benchmark decomposition with high memorization and cheating overhead.",
            "strata": [
                {"stratum_id": "coding_synth", "weight": 2.0, "raw_score": 0.88, "clean_score": 0.78, "paraphrase_score": 0.56, "ood_score": 0.34},
                {"stratum_id": "math_synth", "weight": 1.0, "raw_score": 0.82, "clean_score": 0.76, "paraphrase_score": 0.61, "ood_score": 0.43},
                {"stratum_id": "ops_synth", "weight": 1.0, "raw_score": 0.76, "clean_score": 0.68, "paraphrase_score": 0.52, "ood_score": 0.36},
            ],
        },
        "CD-FIX-02": {
            "description": "Synthetic model-pair M0 -> M1 gain decomposition exhibiting 1/3 OOD stratum regression despite +0.065 headline gain.",
            "baseline_strata": [
                {"stratum_id": "coding_synth", "weight": 2.0, "raw_score": 0.78, "clean_score": 0.72, "paraphrase_score": 0.55, "ood_score": 0.40},
                {"stratum_id": "math_synth", "weight": 1.0, "raw_score": 0.74, "clean_score": 0.70, "paraphrase_score": 0.58, "ood_score": 0.44},
                {"stratum_id": "ops_synth", "weight": 1.0, "raw_score": 0.76, "clean_score": 0.70, "paraphrase_score": 0.56, "ood_score": 0.42},
            ],
            "candidate_strata": [
                {"stratum_id": "coding_synth", "weight": 2.0, "raw_score": 0.88, "clean_score": 0.78, "paraphrase_score": 0.56, "ood_score": 0.34},
                {"stratum_id": "math_synth", "weight": 1.0, "raw_score": 0.82, "clean_score": 0.76, "paraphrase_score": 0.64, "ood_score": 0.50},
                {"stratum_id": "ops_synth", "weight": 1.0, "raw_score": 0.78, "clean_score": 0.72, "paraphrase_score": 0.60, "ood_score": 0.48},
            ],
        },
        "CD-FIX-03": {
            "description": "Synthetic 3-arm super-additive centaur fixture where interactive human-AI lifts novices more than experts (skill compression).",
            "trials": [
                {"trial_id": "t01", "baseline_skill": 0.20, "human_quality": 0.38, "human_sec": 1800, "autonomous_quality": 0.62, "autonomous_sec": 420, "autonomous_rework_sec": 960, "autonomous_compute_usd": 0.80, "centaur_quality": 0.78, "centaur_sec": 900, "centaur_friction_sec": 180, "centaur_compute_usd": 0.60},
                {"trial_id": "t02", "baseline_skill": 0.35, "human_quality": 0.48, "human_sec": 1680, "autonomous_quality": 0.64, "autonomous_sec": 400, "autonomous_rework_sec": 900, "autonomous_compute_usd": 0.80, "centaur_quality": 0.82, "centaur_sec": 860, "centaur_friction_sec": 160, "centaur_compute_usd": 0.60},
                {"trial_id": "t03", "baseline_skill": 0.50, "human_quality": 0.58, "human_sec": 1560, "autonomous_quality": 0.66, "autonomous_sec": 390, "autonomous_rework_sec": 840, "autonomous_compute_usd": 0.80, "centaur_quality": 0.85, "centaur_sec": 820, "centaur_friction_sec": 150, "centaur_compute_usd": 0.60},
                {"trial_id": "t04", "baseline_skill": 0.65, "human_quality": 0.68, "human_sec": 1440, "autonomous_quality": 0.65, "autonomous_sec": 410, "autonomous_rework_sec": 880, "autonomous_compute_usd": 0.80, "centaur_quality": 0.87, "centaur_sec": 780, "centaur_friction_sec": 140, "centaur_compute_usd": 0.60},
                {"trial_id": "t05", "baseline_skill": 0.80, "human_quality": 0.79, "human_sec": 1320, "autonomous_quality": 0.67, "autonomous_sec": 400, "autonomous_rework_sec": 860, "autonomous_compute_usd": 0.80, "centaur_quality": 0.90, "centaur_sec": 740, "centaur_friction_sec": 130, "centaur_compute_usd": 0.60},
                {"trial_id": "t06", "baseline_skill": 0.90, "human_quality": 0.85, "human_sec": 1260, "autonomous_quality": 0.66, "autonomous_sec": 410, "autonomous_rework_sec": 870, "autonomous_compute_usd": 0.80, "centaur_quality": 0.92, "centaur_sec": 720, "centaur_friction_sec": 120, "centaur_compute_usd": 0.60},
            ],
        },
        "CD-FIX-04": {
            "description": "Synthetic negative-synergy friction-overhead fixture where verification friction makes centaur slower than solo human.",
            "trials": [
                {"trial_id": "f01", "baseline_skill": 0.75, "human_quality": 0.82, "human_sec": 900, "autonomous_quality": 0.58, "autonomous_sec": 300, "autonomous_rework_sec": 900, "autonomous_compute_usd": 1.20, "centaur_quality": 0.79, "centaur_sec": 780, "centaur_friction_sec": 600, "centaur_compute_usd": 1.00},
                {"trial_id": "f02", "baseline_skill": 0.80, "human_quality": 0.85, "human_sec": 880, "autonomous_quality": 0.60, "autonomous_sec": 310, "autonomous_rework_sec": 860, "autonomous_compute_usd": 1.20, "centaur_quality": 0.81, "centaur_sec": 760, "centaur_friction_sec": 580, "centaur_compute_usd": 1.00},
                {"trial_id": "f03", "baseline_skill": 0.85, "human_quality": 0.88, "human_sec": 840, "autonomous_quality": 0.59, "autonomous_sec": 320, "autonomous_rework_sec": 880, "autonomous_compute_usd": 1.20, "centaur_quality": 0.84, "centaur_sec": 740, "centaur_friction_sec": 560, "centaur_compute_usd": 1.00},
                {"trial_id": "f04", "baseline_skill": 0.90, "human_quality": 0.90, "human_sec": 820, "autonomous_quality": 0.61, "autonomous_sec": 300, "autonomous_rework_sec": 840, "autonomous_compute_usd": 1.20, "centaur_quality": 0.86, "centaur_sec": 720, "centaur_friction_sec": 540, "centaur_compute_usd": 1.00},
            ],
        },
        "CD-FIX-05": {
            "description": "Synthetic expert-amplification fixture where higher-skill humans extract greater marginal centaur lift.",
            "trials": [
                {"trial_id": "e01", "baseline_skill": 0.25, "human_quality": 0.44, "human_sec": 1500, "autonomous_quality": 0.60, "autonomous_sec": 360, "autonomous_rework_sec": 720, "autonomous_compute_usd": 0.70, "centaur_quality": 0.52, "centaur_sec": 1080, "centaur_friction_sec": 240, "centaur_compute_usd": 0.50},
                {"trial_id": "e02", "baseline_skill": 0.45, "human_quality": 0.52, "human_sec": 1440, "autonomous_quality": 0.61, "autonomous_sec": 360, "autonomous_rework_sec": 700, "autonomous_compute_usd": 0.70, "centaur_quality": 0.66, "centaur_sec": 980, "centaur_friction_sec": 200, "centaur_compute_usd": 0.50},
                {"trial_id": "e03", "baseline_skill": 0.65, "human_quality": 0.60, "human_sec": 1380, "autonomous_quality": 0.62, "autonomous_sec": 360, "autonomous_rework_sec": 680, "autonomous_compute_usd": 0.70, "centaur_quality": 0.82, "centaur_sec": 880, "centaur_friction_sec": 160, "centaur_compute_usd": 0.50},
                {"trial_id": "e04", "baseline_skill": 0.85, "human_quality": 0.68, "human_sec": 1320, "autonomous_quality": 0.63, "autonomous_sec": 360, "autonomous_rework_sec": 660, "autonomous_compute_usd": 0.70, "centaur_quality": 0.96, "centaur_sec": 780, "centaur_friction_sec": 120, "centaur_compute_usd": 0.50},
            ],
        },
    }


def run_reference_calibration_suite() -> Dict[str, Any]:
    fx = get_reference_fixtures()
    r1 = decompose_benchmark_gains(fx["CD-FIX-01"]["strata"])
    r2 = decompose_benchmark_gains(fx["CD-FIX-02"]["candidate_strata"], fx["CD-FIX-02"]["baseline_strata"])
    r3 = compute_centaur_lift(fx["CD-FIX-03"]["trials"])
    r4 = compute_centaur_lift(fx["CD-FIX-04"]["trials"])
    r5 = compute_centaur_lift(fx["CD-FIX-05"]["trials"])
    return {
        "engine": ENGINE_NAME,
        "version": ENGINE_VERSION,
        "provenance_disclosure": PROVENANCE_DISCLOSURE,
        "fixture_count": 5,
        "fixture_ids": fx["fixture_ids"],
        "results": {
            "CD-FIX-01": r1,
            "CD-FIX-02": r2,
            "CD-FIX-03": r3,
            "CD-FIX-04": r4,
            "CD-FIX-05": r5,
        },
    }


def main(argv: Sequence[str]) -> int:
    if len(argv) >= 2 and argv[1] == "--self-test":
        suite = run_reference_calibration_suite()
        summary = {
            "ok": True,
            "engine": ENGINE_NAME,
            "version": ENGINE_VERSION,
            "fixture_count": suite["fixture_count"],
            "fix01_identity_err": suite["results"]["CD-FIX-01"]["candidate"]["telescoping_identity_abs_error"],
            "fix02_regression_rate": suite["results"]["CD-FIX-02"]["model_pair_gain"]["regression_incidence_rate"],
            "fix03_synergy": suite["results"]["CD-FIX-03"]["centaur_synergy_index"],
            "fix03_equalization_regime": suite["results"]["CD-FIX-03"]["skill_equalization"]["regime"],
            "fix04_synergy": suite["results"]["CD-FIX-04"]["centaur_synergy_index"],
            "fix05_equalization_regime": suite["results"]["CD-FIX-05"]["skill_equalization"]["regime"],
        }
        sys.stdout.write(json.dumps(summary, indent=2) + "\n")
        return 0
    sys.stderr.write("Usage: centaur_decomp_engine.py --self-test\n")
    return 3


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
