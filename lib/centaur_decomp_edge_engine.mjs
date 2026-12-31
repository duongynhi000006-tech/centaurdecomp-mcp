export const ENGINE_NAME = "CentaurDecomp-MCP";
export const ENGINE_VERSION = "1.0.0";
export const PROVENANCE_DISCLOSURE = "deterministic_synthetic_calibration_fixtures_not_live_human_or_llm_trials";

export const PROTOCOL_RULES = [
  {
    id: "CD-01",
    severity: "error",
    category: "centaur_control_arm",
    title: "Missing human-solo control arm",
    description: "Centaur protocol must define a human_solo baseline arm to measure marginal human lift."
  },
  {
    id: "CD-02",
    severity: "error",
    category: "centaur_control_arm",
    title: "Missing autonomous set-and-forget AI arm",
    description: "Centaur protocol must include an autonomous_ai arm to test interactive vs set-and-forget dominance."
  },
  {
    id: "CD-03",
    severity: "error",
    category: "four_bucket_decomp",
    title: "Missing OOD / post-cutoff holdout stratum",
    description: "Decomposition spec must include an ood_holdout or post_cutoff stratum to isolate true OOD generalization."
  },
  {
    id: "CD-04",
    severity: "error",
    category: "four_bucket_decomp",
    title: "Missing paraphrase / isomorphic shift stratum",
    description: "Decomposition spec must include paraphrase_shift or isomorphic_transform items to separate memorization from shallow generalization."
  },
  {
    id: "CD-05",
    severity: "error",
    category: "four_bucket_decomp",
    title: "Missing clean-harness / canary-scrubbed baseline",
    description: "Decomposition spec must include a clean_harness or canary_scrubbed control to isolate cheating and harness leakage."
  },
  {
    id: "CD-06",
    severity: "error",
    category: "experimental_validity",
    title: "Missing arm-order counterbalancing / randomization",
    description: "Within-subject centaur protocols must counterbalance or randomize arm order (counterbalance / latin_square / arm_order_schedule) to avoid learning-effect confounds."
  },
  {
    id: "CD-07",
    severity: "warning",
    category: "economics_externalities",
    title: "Missing wall-clock time and verification/rework telemetry",
    description: "Protocol must record elapsed_sec and verification_sec or rework_sec to measure friction-adjusted marginal product lift."
  },
  {
    id: "CD-08",
    severity: "error",
    category: "blinding_integrity",
    title: "Unblinded rater or arm-label leakage into grader",
    description: "Grading call must not pass arm_label, is_ai_assisted, or model_arm directly into evaluator inputs."
  },
  {
    id: "CD-09",
    severity: "error",
    category: "selection_bias",
    title: "Post-hoc cherry-picking or survivor-bias filtering",
    description: "Protocol must not discard failed or low-scoring trajectories before aggregation (inflates lift and hides regressions)."
  },
  {
    id: "CD-10",
    severity: "warning",
    category: "heterogeneous_effects",
    title: "Missing baseline human skill stratification",
    description: "Centaur protocol must capture baseline_skill or novice_expert_stratum to distinguish skill compression from expert amplification."
  },
  {
    id: "CD-11",
    severity: "error",
    category: "reproducibility",
    title: "Unseeded randomization in trial assignment",
    description: "Calls to random.shuffle/choice/sample or np.random without an explicit seeded RNG break replication."
  },
  {
    id: "CD-12",
    severity: "warning",
    category: "paired_design",
    title: "Missing paired participant_id and task_id linkage",
    description: "Trial records must retain both participant_id and task_id to support paired statistical inference."
  },
  {
    id: "CD-13",
    severity: "error",
    category: "telemetry_integrity",
    title: "Silent exception swallowing in trial execution",
    description: "Bare or silent except: pass handlers mask autonomous timeout and crash failures."
  },
  {
    id: "CD-14",
    severity: "error",
    category: "sandbox_security",
    title: "Unisolated dynamic code execution in harness or grader",
    description: "eval(), exec(), or subprocess(..., shell=True) creates a benchmark-cheating and sandbox-escape vector."
  }
];

const RULE_MAP = Object.fromEntries(PROTOCOL_RULES.map((r) => [r.id, r]));

function round6(val) {
  return Math.round(Number(val) * 1e6) / 1e6;
}

function ensureFiniteNumber(val, name) {
  if (typeof val !== "number" || !Number.isFinite(val)) {
    throw new Error(`${name} must be a finite number`);
  }
  return val;
}

function ensureUnitInterval(val, name) {
  const num = ensureFiniteNumber(val, name);
  if (num < 0 || num > 1) {
    throw new Error(`${name} must be within [0, 1]`);
  }
  return num;
}

// Lanczos approximation for log-gamma (15-digit accuracy matching Python math.lgamma)
const LANCZOS_COEFFS = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7
];

export function lgamma(z) {
  if (z < 0.5) {
    return Math.log(Math.PI / Math.sin(Math.PI * z)) - lgamma(1 - z);
  }
  const zm1 = z - 1;
  let x = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i += 1) {
    x += LANCZOS_COEFFS[i] / (zm1 + i);
  }
  const t = zm1 + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (zm1 + 0.5) * Math.log(t) - t + Math.log(x);
}

function betacf(a, b, x) {
  const maxIter = 200;
  const eps = 3.0e-12;
  const fpmin = 1.0e-30;
  const qab = a + b;
  const qap = a + 1.0;
  const qam = a - 1.0;
  let c = 1.0;
  let d = 1.0 - (qab * x) / qap;
  if (Math.abs(d) < fpmin) d = fpmin;
  d = 1.0 / d;
  let h = d;
  for (let m = 1; m <= maxIter; m += 1) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1.0 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1.0 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1.0 + aa * d;
    if (Math.abs(d) < fpmin) d = fpmin;
    c = 1.0 + aa / c;
    if (Math.abs(c) < fpmin) c = fpmin;
    d = 1.0 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1.0) < eps) break;
  }
  return h;
}

export function regIncompleteBeta(x, a, b) {
  if (x <= 0.0) return 0.0;
  if (x >= 1.0) return 1.0;
  const bt = Math.exp(
    lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1.0 - x)
  );
  if (x < (a + 1.0) / (a + b + 2.0)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1.0 - (bt * betacf(b, a, 1.0 - x)) / b;
}

export function studentTTwoSidedPValue(tStat, df) {
  if (!Number.isInteger(df) || df < 1) {
    throw new Error("df must be an integer >= 1");
  }
  if (!Number.isFinite(tStat)) return 0.0;
  if (tStat === 0.0) return 1.0;
  const x = df / (df + tStat * tStat);
  const p = regIncompleteBeta(x, 0.5 * df, 0.5);
  return Math.max(0.0, Math.min(1.0, p));
}

export function studentTCriticalTwoSided(df, alpha = 0.05) {
  if (!Number.isInteger(df) || df < 1) {
    throw new Error("df must be an integer >= 1");
  }
  if (alpha <= 0 || alpha >= 1) {
    throw new Error("alpha must be in (0, 1)");
  }
  let lo = 0.0;
  let hi = 2.0;
  while (studentTTwoSidedPValue(hi, df) > alpha && hi < 1.0e6) {
    hi *= 2.0;
  }
  for (let i = 0; i < 90; i += 1) {
    const mid = 0.5 * (lo + hi);
    if (studentTTwoSidedPValue(mid, df) > alpha) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return 0.5 * (lo + hi);
}

function pairedTSummary(diffs) {
  const n = diffs.length;
  if (n < 2) throw new Error("at least 2 paired observations are required");
  const df = n - 1;
  const meanD = diffs.reduce((a, b) => a + b, 0) / n;
  const varD = diffs.reduce((a, b) => a + (b - meanD) ** 2, 0) / df;
  const sdD = Math.sqrt(Math.max(0.0, varD));
  const seD = sdD / Math.sqrt(n);
  const tCrit = studentTCriticalTwoSided(df, 0.05);

  let tStat;
  let pVal;
  let ciLo;
  let ciHi;
  let hedgesG;

  if (sdD === 0.0) {
    if (meanD === 0.0) {
      tStat = 0.0;
      pVal = 1.0;
      hedgesG = 0.0;
    } else {
      tStat = meanD > 0 ? 1.0e9 : -1.0e9;
      pVal = 0.0;
      hedgesG = meanD > 0 ? 1.0e9 : -1.0e9;
    }
    ciLo = meanD;
    ciHi = meanD;
  } else {
    tStat = meanD / seD;
    pVal = studentTTwoSidedPValue(tStat, df);
    ciLo = meanD - tCrit * seD;
    ciHi = meanD + tCrit * seD;
    const jCorr = 1.0 - 3.0 / (4 * df - 1);
    hedgesG = (meanD / sdD) * jCorr;
  }

  return {
    n,
    df,
    mean_diff: round6(meanD),
    sd_diff: round6(sdD),
    se_diff: round6(seD),
    t_stat: round6(tStat),
    t_crit_95: round6(tCrit),
    two_sided_p_value: round6(pVal),
    ci95_low: round6(ciLo),
    ci95_high: round6(ciHi),
    hedges_g: round6(hedgesG)
  };
}

function validateStrata(strata, label) {
  if (!Array.isArray(strata) || strata.length === 0) {
    throw new Error(`${label} must be a non-empty array`);
  }
  const seen = new Set();
  return strata.map((row, idx) => {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`${label}[${idx}] must be an object`);
    }
    if (typeof row.stratum_id !== "string" || !row.stratum_id.trim()) {
      throw new Error(`${label}[${idx}].stratum_id must be a non-empty string`);
    }
    const sid = row.stratum_id.trim();
    if (seen.has(sid)) {
      throw new Error(`duplicate stratum_id '${sid}' in ${label}`);
    }
    seen.add(sid);
    const weight = ensureFiniteNumber(row.weight === undefined ? 1.0 : row.weight, `${label}[${idx}].weight`);
    if (weight <= 0) throw new Error(`${label}[${idx}].weight must be > 0`);
    return {
      stratum_id: sid,
      weight,
      raw_score: ensureUnitInterval(row.raw_score, `${label}[${idx}].raw_score`),
      clean_score: ensureUnitInterval(row.clean_score, `${label}[${idx}].clean_score`),
      paraphrase_score: ensureUnitInterval(row.paraphrase_score, `${label}[${idx}].paraphrase_score`),
      ood_score: ensureUnitInterval(row.ood_score, `${label}[${idx}].ood_score`)
    };
  });
}

function medianOf(arr) {
  if (arr.length === 0) return 0.0;
  const sorted = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  return 0.5 * (sorted[mid - 1] + sorted[mid]);
}

function decomposeSingle(rows) {
  const totalW = rows.reduce((acc, r) => acc + r.weight, 0);
  const rawM = rows.reduce((acc, r) => acc + r.weight * r.raw_score, 0) / totalW;
  const cleanM = rows.reduce((acc, r) => acc + r.weight * r.clean_score, 0) / totalW;
  const paraM = rows.reduce((acc, r) => acc + r.weight * r.paraphrase_score, 0) / totalW;
  const oodM = rows.reduce((acc, r) => acc + r.weight * r.ood_score, 0) / totalW;

  const cVal = rawM - cleanM;
  const mVal = cleanM - paraM;
  const sVal = paraM - oodM;
  const oVal = oodM;
  const identityErr = Math.abs(cVal + mVal + sVal + oVal - rawM);

  const spuriousNum = Math.max(0.0, cVal) + Math.max(0.0, mVal);
  const spuriousFrac = rawM > 1.0e-12 ? spuriousNum / rawM : 0.0;
  const oodRetention = cleanM > 1.0e-12 ? oodM / cleanM : 0.0;
  const genGap = cleanM - oodM;

  let nonMono = 0;
  const perStratum = rows.map((r) => {
    const sc = r.raw_score - r.clean_score;
    const sm = r.clean_score - r.paraphrase_score;
    const ss = r.paraphrase_score - r.ood_score;
    const so = r.ood_score;
    const monotone = sc >= -1.0e-12 && sm >= -1.0e-12 && ss >= -1.0e-12;
    if (!monotone) nonMono += 1;
    return {
      stratum_id: r.stratum_id,
      weight: round6(r.weight),
      cheating_leakage: round6(sc),
      memorization: round6(sm),
      shallow_generalization: round6(ss),
      ood_generalization: round6(so),
      monotone
    };
  });

  return {
    summary: {
      n_strata: rows.length,
      total_weight: round6(totalW),
      raw_mean: round6(rawM),
      clean_mean: round6(cleanM),
      paraphrase_mean: round6(paraM),
      ood_mean: round6(oodM),
      buckets: {
        cheating_leakage: round6(cVal),
        memorization: round6(mVal),
        shallow_generalization: round6(sVal),
        ood_generalization: round6(oVal)
      },
      telescoping_identity_abs_error: round6(identityErr),
      spurious_fraction: round6(spuriousFrac),
      ood_retention_ratio: round6(oodRetention),
      generalization_gap: round6(genGap),
      non_monotone_strata_count: nonMono,
      per_stratum: perStratum
    },
    exact: { raw: rawM, c: cVal, m: mVal, s: sVal, o: oVal, gap: genGap }
  };
}

export function decomposeBenchmarkGains(strata, baselineStrata = null) {
  const candRows = validateStrata(strata, "strata");
  const cand = decomposeSingle(candRows);
  const result = {
    engine: ENGINE_NAME,
    version: ENGINE_VERSION,
    candidate: cand.summary,
    model_pair_gain: null
  };

  if (baselineStrata !== null && baselineStrata !== undefined) {
    const baseRows = validateStrata(baselineStrata, "baseline_strata");
    const baseById = new Map(baseRows.map((r) => [r.stratum_id, r]));
    if (baseById.size !== candRows.length || candRows.some((r) => !baseById.has(r.stratum_id))) {
      throw new Error("baseline_strata must have the exact same stratum_id set as strata");
    }
    const alignedBase = candRows.map((r) => baseById.get(r.stratum_id));
    const base = decomposeSingle(alignedBase);

    const dRaw = cand.exact.raw - base.exact.raw;
    const dC = cand.exact.c - base.exact.c;
    const dM = cand.exact.m - base.exact.m;
    const dS = cand.exact.s - base.exact.s;
    const dO = cand.exact.o - base.exact.o;
    const dErr = Math.abs(dC + dM + dS + dO - dRaw);
    const dGap = cand.exact.gap - base.exact.gap;
    const oodGainShare = Math.abs(dRaw) > 1.0e-12 ? round6(dO / dRaw) : null;

    const regMags = [];
    const regIds = [];
    for (let i = 0; i < candRows.length; i += 1) {
      if (candRows[i].ood_score < alignedBase[i].ood_score - 1.0e-12) {
        regMags.push(alignedBase[i].ood_score - candRows[i].ood_score);
        regIds.push(candRows[i].stratum_id);
      }
    }

    result.baseline = base.summary;
    result.model_pair_gain = {
      delta_raw: round6(dRaw),
      delta_buckets: {
        delta_cheating_leakage: round6(dC),
        delta_memorization: round6(dM),
        delta_shallow_generalization: round6(dS),
        delta_ood_generalization: round6(dO)
      },
      delta_telescoping_abs_error: round6(dErr),
      delta_generalization_gap: round6(dGap),
      ood_gain_share: oodGainShare,
      regression_strata_count: regIds.length,
      regression_incidence_rate: round6(regIds.length / candRows.length),
      median_ood_regression_magnitude: round6(medianOf(regMags)),
      regressed_stratum_ids: regIds
    };
  }
  return result;
}

export function computeCentaurLift(trials, valuePerQualityUnit = 100.0, humanTimeCostPerHour = 25.0) {
  if (!Array.isArray(trials) || trials.length < 2) {
    throw new Error("trials must be an array of at least 2 paired trial records");
  }
  const vUnit = ensureFiniteNumber(valuePerQualityUnit, "value_per_quality_unit");
  const wHour = ensureFiniteNumber(humanTimeCostPerHour, "human_time_cost_per_hour");
  if (vUnit <= 0 || wHour < 0) {
    throw new Error("value_per_quality_unit must be > 0 and human_time_cost_per_hour >= 0");
  }

  const hq = [];
  const aq = [];
  const cq = [];
  const ht = [];
  const atEff = [];
  const ctEff = [];
  const acost = [];
  const ccost = [];
  const skills = [];
  const diffsCH = [];
  const diffsCA = [];
  const seen = new Set();

  for (let i = 0; i < trials.length; i += 1) {
    const row = trials[i];
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      throw new Error(`trials[${i}] must be an object`);
    }
    if (typeof row.trial_id !== "string" || !row.trial_id.trim()) {
      throw new Error(`trials[${i}].trial_id must be a non-empty string`);
    }
    const tid = row.trial_id.trim();
    if (seen.has(tid)) throw new Error(`duplicate trial_id '${tid}'`);
    seen.add(tid);

    const sk = ensureUnitInterval(row.baseline_skill, `trials[${i}].baseline_skill`);
    const hQ = ensureUnitInterval(row.human_quality, `trials[${i}].human_quality`);
    const aQ = ensureUnitInterval(row.autonomous_quality, `trials[${i}].autonomous_quality`);
    const cQ = ensureUnitInterval(row.centaur_quality, `trials[${i}].centaur_quality`);

    const hS = ensureFiniteNumber(row.human_sec, `trials[${i}].human_sec`);
    const aS = ensureFiniteNumber(row.autonomous_sec, `trials[${i}].autonomous_sec`);
    const aRw = ensureFiniteNumber(row.autonomous_rework_sec ?? 0.0, `trials[${i}].autonomous_rework_sec`);
    const cS = ensureFiniteNumber(row.centaur_sec, `trials[${i}].centaur_sec`);
    const cFr = ensureFiniteNumber(row.centaur_friction_sec ?? 0.0, `trials[${i}].centaur_friction_sec`);
    const aUsd = ensureFiniteNumber(row.autonomous_compute_usd ?? 0.0, `trials[${i}].autonomous_compute_usd`);
    const cUsd = ensureFiniteNumber(row.centaur_compute_usd ?? 0.0, `trials[${i}].centaur_compute_usd`);

    if (hS <= 0 || aS <= 0 || cS <= 0 || aRw < 0 || cFr < 0 || aUsd < 0 || cUsd < 0) {
      throw new Error(`trials[${i}] durations must be positive and overheads/costs non-negative`);
    }

    skills.push(sk);
    hq.push(hQ);
    aq.push(aQ);
    cq.push(cQ);
    ht.push(hS);
    atEff.push(aS + aRw);
    ctEff.push(cS + cFr);
    acost.push(aUsd);
    ccost.push(cUsd);
    diffsCH.push(cQ - hQ);
    diffsCA.push(cQ - aQ);
  }

  const n = trials.length;
  const mean = (arr) => arr.reduce((a, b) => a + b, 0) / n;
  const mHq = mean(hq);
  const mAq = mean(aq);
  const mCq = mean(cq);
  const mHt = mean(ht);
  const mAt = mean(atEff);
  const mCt = mean(ctEff);
  const mAcost = mean(acost);
  const mCcost = mean(ccost);

  const chStats = pairedTSummary(diffsCH);
  const caStats = pairedTSummary(diffsCA);
  const synergy = mCq - Math.max(mHq, mAq);

  const mX = mean(skills);
  const mY = mean(diffsCH);
  let sXX = 0;
  let sYY = 0;
  let sXY = 0;
  for (let i = 0; i < n; i += 1) {
    sXX += (skills[i] - mX) ** 2;
    sYY += (diffsCH[i] - mY) ** 2;
    sXY += (skills[i] - mX) * (diffsCH[i] - mY);
  }
  const slope = sXX > 1.0e-12 ? sXY / sXX : 0.0;
  const intercept = mY - slope * mX;
  const pearsonR = sXX > 1.0e-12 && sYY > 1.0e-12 ? sXY / Math.sqrt(sXX * sYY) : 0.0;
  const eqRegime =
    slope < -0.05
      ? "skill_compression_lifts_novices"
      : slope > 0.05
        ? "expert_amplification"
        : "skill_neutral";

  const qatH = mHq / (mHt / 3600.0);
  const qatA = mAq / (mAt / 3600.0);
  const qatC = mCq / (mCt / 3600.0);
  const mplRatio = qatH > 1.0e-12 ? qatC / qatH : 0.0;
  const cVsAQat = qatA > 1.0e-12 ? qatC / qatA : 0.0;

  const uH = vUnit * mHq - wHour * (mHt / 3600.0);
  const uA = vUnit * mAq - wHour * (mAt / 3600.0) - mAcost;
  const uC = vUnit * mCq - wHour * (mCt / 3600.0) - mCcost;
  const uGainBest = uC - Math.max(uH, uA);

  return {
    engine: ENGINE_NAME,
    version: ENGINE_VERSION,
    n_trials: n,
    arm_means: {
      human_quality: round6(mHq),
      autonomous_quality: round6(mAq),
      centaur_quality: round6(mCq),
      human_effective_sec: round6(mHt),
      autonomous_effective_sec: round6(mAt),
      centaur_effective_sec: round6(mCt)
    },
    centaur_synergy_index: round6(synergy),
    centaur_strictly_superadditive: synergy > 0.0,
    centaur_over_human: chStats,
    centaur_over_autonomous: caStats,
    skill_equalization: {
      slope: round6(slope),
      intercept: round6(intercept),
      pearson_r: round6(pearsonR),
      regime: eqRegime
    },
    throughput_and_utility: {
      qat_human_per_hour: round6(qatH),
      qat_autonomous_per_hour: round6(qatA),
      qat_centaur_per_hour: round6(qatC),
      marginal_product_lift_ratio: round6(mplRatio),
      interactive_vs_autonomous_qat_ratio: round6(cVsAQat),
      net_utility_human_usd: round6(uH),
      net_utility_autonomous_usd: round6(uA),
      net_utility_centaur_usd: round6(uC),
      centaur_net_utility_gain_vs_best_alt_usd: round6(uGainBest)
    }
  };
}

// String-aware comment stripper preserving URLs and line numbers for Python (#) and JS (//, /* */)
export function stripCommentsPreserveLines(source) {
  let out = "";
  const len = source.length;
  let i = 0;
  let mode = "code";
  let quote = "";

  while (i < len) {
    const ch = source[i];
    const next = i + 1 < len ? source[i + 1] : "";
    const next2 = i + 2 < len ? source[i + 2] : "";

    if (mode === "code") {
      if ((ch === '"' && next === '"' && next2 === '"') || (ch === "'" && next === "'" && next2 === "'")) {
        mode = "triple";
        quote = ch;
        out += ch + next + next2;
        i += 3;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") {
        mode = "string";
        quote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === "#") {
        mode = "line_comment";
        i += 1;
        continue;
      }
      if (ch === "/" && next === "/") {
        mode = "line_comment";
        i += 2;
        continue;
      }
      if (ch === "/" && next === "*") {
        mode = "block_comment";
        i += 2;
        continue;
      }
      out += ch;
      i += 1;
    } else if (mode === "string") {
      out += ch;
      if (ch === "\\" && i + 1 < len) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote || (ch === "\n" && quote !== "`")) {
        mode = "code";
        quote = "";
      }
      i += 1;
    } else if (mode === "triple") {
      if (ch === "\\" && i + 1 < len) {
        out += ch + next;
        i += 2;
        continue;
      }
      if (ch === quote && next === quote && next2 === quote) {
        out += ch + next + next2;
        mode = "code";
        quote = "";
        i += 3;
        continue;
      }
      out += ch;
      i += 1;
    } else if (mode === "line_comment") {
      if (ch === "\n") {
        out += "\n";
        mode = "code";
      }
      i += 1;
    } else if (mode === "block_comment") {
      if (ch === "*" && next === "/") {
        mode = "code";
        i += 2;
        continue;
      }
      if (ch === "\n") out += "\n";
      i += 1;
    }
  }
  return out;
}

function collectTokens(text) {
  const toks = new Set();
  const normalized = text.toLowerCase().replace(/[^a-z0-9_]+/g, " ");
  for (const tok of normalized.split(" ")) {
    if (tok) toks.add(tok);
  }
  return toks;
}

export function buildSarifReport(findings, filename) {
  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: ENGINE_NAME,
            version: ENGINE_VERSION,
            rules: PROTOCOL_RULES.map((r) => ({
              id: r.id,
              shortDescription: { text: r.title },
              fullDescription: { text: r.description },
              defaultConfiguration: { level: r.severity }
            }))
          }
        },
        results: findings.map((f) => ({
          ruleId: f.rule_id,
          level: f.severity,
          message: { text: f.message },
          locations: [
            {
              physicalLocation: {
                artifactLocation: { uri: filename },
                region: { startLine: Math.max(1, Number(f.line) || 1) }
              }
            }
          ]
        }))
      }
    ]
  };
}

export function auditCentaurProtocolSource(sourceText, filename = "protocol.py", sarif = false) {
  if (typeof sourceText !== "string" || !sourceText.trim()) {
    throw new Error("source_text must be a non-empty string");
  }
  const stripped = stripCommentsPreserveLines(sourceText);
  const lines = stripped.split("\n");
  const toks = collectTokens(stripped);
  const findings = [];

  const add = (ruleId, line, detail) => {
    const rule = RULE_MAP[ruleId];
    findings.push({
      rule_id: ruleId,
      severity: rule.severity,
      category: rule.category,
      line,
      message: detail
    });
  };

  if (!toks.has("human_solo")) {
    add("CD-01", 1, "Missing human_solo control arm identifier in protocol specification.");
  }
  if (!toks.has("autonomous_ai") && !toks.has("set_and_forget")) {
    add("CD-02", 1, "Missing autonomous_ai (set-and-forget) comparison arm in protocol specification.");
  }
  if (!toks.has("ood_holdout") && !toks.has("post_cutoff") && !toks.has("ood_score")) {
    add("CD-03", 1, "Missing ood_holdout/post_cutoff stratum for true OOD decomposition.");
  }
  if (!toks.has("paraphrase_shift") && !toks.has("isomorphic_transform") && !toks.has("paraphrase_score")) {
    add("CD-04", 1, "Missing paraphrase_shift/isomorphic_transform stratum separating memorization from shallow generalization.");
  }
  if (!toks.has("clean_harness") && !toks.has("canary_scrubbed") && !toks.has("clean_score")) {
    add("CD-05", 1, "Missing clean_harness/canary_scrubbed baseline isolating cheating and harness leakage.");
  }
  if (
    !toks.has("counterbalance") &&
    !toks.has("latin_square") &&
    !toks.has("arm_order_schedule") &&
    !toks.has("counterbalanced_arms")
  ) {
    add("CD-06", 1, "Missing arm-order counterbalancing or Latin-square randomization schedule.");
  }
  const hasElapsed = toks.has("elapsed_sec") || toks.has("wall_clock_sec");
  const hasFriction = toks.has("verification_sec") || toks.has("rework_sec") || toks.has("friction_sec");
  if (!(hasElapsed && hasFriction)) {
    add("CD-07", 1, "Missing wall-clock elapsed_sec and verification_sec/rework_sec overhead telemetry.");
  }

  const seededPresent =
    /\brandom\.Random\s*\(\s*[^)\s]/.test(stripped) ||
    /\b(?:np|numpy)\.random\.default_rng\s*\(\s*[^)\s]/.test(stripped) ||
    /\brandom\.seed\s*\(\s*[^)\s]/.test(stripped);

  const unblindedLines = new Set();
  const cherryLines = new Set();
  const unseededLines = new Set();
  const silentExceptLines = new Set();
  const unsafeExecLines = new Set();

  for (let idx = 0; idx < lines.length; idx += 1) {
    const ln = idx + 1;
    const line = lines[idx];
    const nextLine = idx + 1 < lines.length ? lines[idx + 1] : "";

    if (
      !/^\s*(?:async\s+)?(?:def|function)\b/.test(line) &&
      /\b[A-Za-z_]*(?:grade|score|judge|evaluate|rate)[A-Za-z_0-9]*\s*\([^)]*\b(?:arm_label|is_ai_assisted|model_arm|treatment_arm)\b/.test(line)
    ) {
      unblindedLines.add(ln);
    }
    if (
      /\bif\b[^:\n]*(?:score|quality|failed|timeout|timed_out)[^:\n]*:/.test(line) &&
      (/\bcontinue\b/.test(line) || /\bcontinue\b/.test(nextLine) || /\b(?:drop|exclude)\b/i.test(nextLine))
    ) {
      cherryLines.add(ln);
    }
    if (/\[[^\]]*\bfor\b[^\]]*\bif\b[^\]]*(?:score|quality|failed|timeout)/.test(line)) {
      cherryLines.add(ln);
    }
    if (!seededPresent && /\b(?:random\.(?:shuffle|choice|sample)|(?:np|numpy)\.random\.permutation)\s*\(/.test(line)) {
      unseededLines.add(ln);
    }
    if (/^\s*except\s*:/.test(line) || (/^\s*except\b[^:]*:\s*$/.test(line) && /^\s*pass\s*$/.test(nextLine)) || /^\s*except\b[^:]*:\s*pass\b/.test(line)) {
      silentExceptLines.add(ln);
    }
    if (/\b(?:eval|exec)\s*\(/.test(line) || /\bsubprocess\.[A-Za-z_]+\s*\([^)]*\bshell\s*=\s*True\b/.test(line)) {
      unsafeExecLines.add(ln);
    }
  }

  for (const ln of [...unblindedLines].sort((a, b) => a - b)) {
    add("CD-08", ln, "Unblinded arm_label/is_ai_assisted passed directly into grading call.");
  }
  for (const ln of [...cherryLines].sort((a, b) => a - b)) {
    add("CD-09", ln, "Post-hoc score/failure filtering drops trajectories before aggregation.");
  }
  if (!toks.has("baseline_skill") && !toks.has("novice_expert_stratum") && !toks.has("skill_stratum")) {
    add("CD-10", 1, "Missing baseline_skill or novice_expert_stratum capture for skill-equalization analysis.");
  }
  for (const ln of [...unseededLines].sort((a, b) => a - b)) {
    add("CD-11", ln, "Unseeded random module call detected without explicit seeded RNG.");
  }
  if (!(toks.has("participant_id") && toks.has("task_id"))) {
    add("CD-12", 1, "Missing paired participant_id and task_id linkage fields.");
  }
  for (const ln of [...silentExceptLines].sort((a, b) => a - b)) {
    add("CD-13", ln, "Silent or bare except: pass handler suppresses failure telemetry.");
  }
  for (const ln of [...unsafeExecLines].sort((a, b) => a - b)) {
    add("CD-14", ln, "Unsafe dynamic code execution (eval/exec/shell=True) inside harness or grader.");
  }

  const distinctRules = [...new Set(findings.map((f) => f.rule_id))].sort();
  const errorCount = findings.filter((f) => f.severity === "error").length;
  const warningCount = findings.filter((f) => f.severity === "warning").length;
  const score = Math.max(0, 100 - errorCount * 10 - warningCount * 5);

  const out = {
    engine: ENGINE_NAME,
    version: ENGINE_VERSION,
    filename,
    rules_checked: PROTOCOL_RULES.length,
    finding_count: findings.length,
    distinct_rules_triggered: distinctRules,
    error_count: errorCount,
    warning_count: warningCount,
    protocol_score: score,
    passed: findings.length === 0,
    findings
  };
  if (sarif) {
    out.sarif = buildSarifReport(findings, filename);
  }
  return out;
}

export function getReferenceFixtures() {
  return {
    provenance_disclosure: PROVENANCE_DISCLOSURE,
    fixture_ids: ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05"],
    "CD-FIX-01": {
      description: "Synthetic single-model 4-bucket benchmark decomposition with high memorization and cheating overhead.",
      strata: [
        { stratum_id: "coding_synth", weight: 2.0, raw_score: 0.88, clean_score: 0.78, paraphrase_score: 0.56, ood_score: 0.34 },
        { stratum_id: "math_synth", weight: 1.0, raw_score: 0.82, clean_score: 0.76, paraphrase_score: 0.61, ood_score: 0.43 },
        { stratum_id: "ops_synth", weight: 1.0, raw_score: 0.76, clean_score: 0.68, paraphrase_score: 0.52, ood_score: 0.36 }
      ]
    },
    "CD-FIX-02": {
      description: "Synthetic model-pair M0 -> M1 gain decomposition exhibiting 1/3 OOD stratum regression despite +0.065 headline gain.",
      baseline_strata: [
        { stratum_id: "coding_synth", weight: 2.0, raw_score: 0.78, clean_score: 0.72, paraphrase_score: 0.55, ood_score: 0.40 },
        { stratum_id: "math_synth", weight: 1.0, raw_score: 0.74, clean_score: 0.70, paraphrase_score: 0.58, ood_score: 0.44 },
        { stratum_id: "ops_synth", weight: 1.0, raw_score: 0.76, clean_score: 0.70, paraphrase_score: 0.56, ood_score: 0.42 }
      ],
      candidate_strata: [
        { stratum_id: "coding_synth", weight: 2.0, raw_score: 0.88, clean_score: 0.78, paraphrase_score: 0.56, ood_score: 0.34 },
        { stratum_id: "math_synth", weight: 1.0, raw_score: 0.82, clean_score: 0.76, paraphrase_score: 0.64, ood_score: 0.50 },
        { stratum_id: "ops_synth", weight: 1.0, raw_score: 0.78, clean_score: 0.72, paraphrase_score: 0.60, ood_score: 0.48 }
      ]
    },
    "CD-FIX-03": {
      description: "Synthetic 3-arm super-additive centaur fixture where interactive human-AI lifts novices more than experts (skill compression).",
      trials: [
        { trial_id: "t01", baseline_skill: 0.20, human_quality: 0.38, human_sec: 1800, autonomous_quality: 0.62, autonomous_sec: 420, autonomous_rework_sec: 960, autonomous_compute_usd: 0.80, centaur_quality: 0.78, centaur_sec: 900, centaur_friction_sec: 180, centaur_compute_usd: 0.60 },
        { trial_id: "t02", baseline_skill: 0.35, human_quality: 0.48, human_sec: 1680, autonomous_quality: 0.64, autonomous_sec: 400, autonomous_rework_sec: 900, autonomous_compute_usd: 0.80, centaur_quality: 0.82, centaur_sec: 860, centaur_friction_sec: 160, centaur_compute_usd: 0.60 },
        { trial_id: "t03", baseline_skill: 0.50, human_quality: 0.58, human_sec: 1560, autonomous_quality: 0.66, autonomous_sec: 390, autonomous_rework_sec: 840, autonomous_compute_usd: 0.80, centaur_quality: 0.85, centaur_sec: 820, centaur_friction_sec: 150, centaur_compute_usd: 0.60 },
        { trial_id: "t04", baseline_skill: 0.65, human_quality: 0.68, human_sec: 1440, autonomous_quality: 0.65, autonomous_sec: 410, autonomous_rework_sec: 880, autonomous_compute_usd: 0.80, centaur_quality: 0.87, centaur_sec: 780, centaur_friction_sec: 140, centaur_compute_usd: 0.60 },
        { trial_id: "t05", baseline_skill: 0.80, human_quality: 0.79, human_sec: 1320, autonomous_quality: 0.67, autonomous_sec: 400, autonomous_rework_sec: 860, autonomous_compute_usd: 0.80, centaur_quality: 0.90, centaur_sec: 740, centaur_friction_sec: 130, centaur_compute_usd: 0.60 },
        { trial_id: "t06", baseline_skill: 0.90, human_quality: 0.85, human_sec: 1260, autonomous_quality: 0.66, autonomous_sec: 410, autonomous_rework_sec: 870, autonomous_compute_usd: 0.80, centaur_quality: 0.92, centaur_sec: 720, centaur_friction_sec: 120, centaur_compute_usd: 0.60 }
      ]
    },
    "CD-FIX-04": {
      description: "Synthetic negative-synergy friction-overhead fixture where verification friction makes centaur slower than solo human.",
      trials: [
        { trial_id: "f01", baseline_skill: 0.75, human_quality: 0.82, human_sec: 900, autonomous_quality: 0.58, autonomous_sec: 300, autonomous_rework_sec: 900, autonomous_compute_usd: 1.20, centaur_quality: 0.79, centaur_sec: 780, centaur_friction_sec: 600, centaur_compute_usd: 1.00 },
        { trial_id: "f02", baseline_skill: 0.80, human_quality: 0.85, human_sec: 880, autonomous_quality: 0.60, autonomous_sec: 310, autonomous_rework_sec: 860, autonomous_compute_usd: 1.20, centaur_quality: 0.81, centaur_sec: 760, centaur_friction_sec: 580, centaur_compute_usd: 1.00 },
        { trial_id: "f03", baseline_skill: 0.85, human_quality: 0.88, human_sec: 840, autonomous_quality: 0.59, autonomous_sec: 320, autonomous_rework_sec: 880, autonomous_compute_usd: 1.20, centaur_quality: 0.84, centaur_sec: 740, centaur_friction_sec: 560, centaur_compute_usd: 1.00 },
        { trial_id: "f04", baseline_skill: 0.90, human_quality: 0.90, human_sec: 820, autonomous_quality: 0.61, autonomous_sec: 300, autonomous_rework_sec: 840, autonomous_compute_usd: 1.20, centaur_quality: 0.86, centaur_sec: 720, centaur_friction_sec: 540, centaur_compute_usd: 1.00 }
      ]
    },
    "CD-FIX-05": {
      description: "Synthetic expert-amplification fixture where higher-skill humans extract greater marginal centaur lift.",
      trials: [
        { trial_id: "e01", baseline_skill: 0.25, human_quality: 0.44, human_sec: 1500, autonomous_quality: 0.60, autonomous_sec: 360, autonomous_rework_sec: 720, autonomous_compute_usd: 0.70, centaur_quality: 0.52, centaur_sec: 1080, centaur_friction_sec: 240, centaur_compute_usd: 0.50 },
        { trial_id: "e02", baseline_skill: 0.45, human_quality: 0.52, human_sec: 1440, autonomous_quality: 0.61, autonomous_sec: 360, autonomous_rework_sec: 700, autonomous_compute_usd: 0.70, centaur_quality: 0.66, centaur_sec: 980, centaur_friction_sec: 200, centaur_compute_usd: 0.50 },
        { trial_id: "e03", baseline_skill: 0.65, human_quality: 0.60, human_sec: 1380, autonomous_quality: 0.62, autonomous_sec: 360, autonomous_rework_sec: 680, autonomous_compute_usd: 0.70, centaur_quality: 0.82, centaur_sec: 880, centaur_friction_sec: 160, centaur_compute_usd: 0.50 },
        { trial_id: "e04", baseline_skill: 0.85, human_quality: 0.68, human_sec: 1320, autonomous_quality: 0.63, autonomous_sec: 360, autonomous_rework_sec: 660, autonomous_compute_usd: 0.70, centaur_quality: 0.96, centaur_sec: 780, centaur_friction_sec: 120, centaur_compute_usd: 0.50 }
      ]
    }
  };
}

export function runReferenceCalibrationSuite() {
  const fx = getReferenceFixtures();
  return {
    engine: ENGINE_NAME,
    version: ENGINE_VERSION,
    provenance_disclosure: PROVENANCE_DISCLOSURE,
    fixture_count: 5,
    fixture_ids: fx.fixture_ids,
    results: {
      "CD-FIX-01": decomposeBenchmarkGains(fx["CD-FIX-01"].strata),
      "CD-FIX-02": decomposeBenchmarkGains(fx["CD-FIX-02"].candidate_strata, fx["CD-FIX-02"].baseline_strata),
      "CD-FIX-03": computeCentaurLift(fx["CD-FIX-03"].trials),
      "CD-FIX-04": computeCentaurLift(fx["CD-FIX-04"].trials),
      "CD-FIX-05": computeCentaurLift(fx["CD-FIX-05"].trials)
    }
  };
}

export function listCentaurMethodology() {
  return {
    engine: ENGINE_NAME,
    version: ENGINE_VERSION,
    provenance_disclosure: PROVENANCE_DISCLOSURE,
    four_bucket_identity: "A_raw = C(raw-clean) + M(clean-paraphrase) + S(paraphrase-ood) + O(ood)",
    model_pair_gain_identity: "Delta_A_raw = Delta_C + Delta_M + Delta_S + Delta_O + regression_incidence_rate",
    centaur_synergy_formula: "Sigma_centaur = mean(q_C) - max(mean(q_H), mean(q_A))",
    paired_inference_formula: "Exact Student-t two-sided p-value via regularized incomplete beta I_{df/(df+t^2)}(df/2, 1/2) and Hedges' g",
    skill_equalization_formula: "OLS slope beta_1 of (q_C - q_H) on baseline_skill (< -0.05 skill compression, > 0.05 expert amplification)",
    marginal_product_formula: "QAT_k = mean(q_k) / ((mean(t_k) + mean(friction_k)) / 3600), MPL_ratio = QAT_C / QAT_H",
    rules_count: PROTOCOL_RULES.length,
    rules: PROTOCOL_RULES
  };
}
