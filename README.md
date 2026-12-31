# CentaurDecomp-MCP v1.0.0

**Open-Source 4-Bucket Benchmark Gain Decomposition, 3-Arm Centaur Marginal Lift & Protocol Confounder Verification Engine** (MIT License, Zero External Dependencies, Dual Python 3.10+ AST + Pure Web-Standard Cloudflare Pages MCP Server).

## 1. Scientific Scope

Headline AI benchmark scores frequently mix harness leakage, verbatim recall, shallow pattern matching, and genuine out-of-distribution (OOD) generalization. Meanwhile, autonomous ("set-and-forget") agent benchmarks rarely measure whether interactive human-AI ("centaur") workflows actually lift human marginal product once verification and rework latency are accounted for.

`CentaurDecomp-MCP v1.0.0` provides three complementary, zero-dependency, deterministic engines with verified mathematical parity (`< 1e-9`) across Python (`python_core/centaur_decomp_engine.py`) and pure Web-Standard JavaScript (`lib/centaur_decomp_edge_engine.mjs`):

1. **Exact 4-Bucket Benchmark Gain Decomposition (`decompose_benchmark_gains`)**:
   - Telescopes weighted stratum scores across four matched evaluation regimes (`raw`, `clean`, `paraphrase`, `ood`):
     ```text
     A_raw = C(raw - clean) + M(clean - paraphrase) + S(paraphrase - ood) + O(ood)
     ```
   - Reports exact telescoping identity error (`< 1e-12`), spurious gain fraction `(max(0, C) + max(0, M)) / A_raw`, OOD retention ratio `O / A_clean`, generalization gap `A_clean - O`, and non-monotone stratum diagnostics.
   - For successive model pairs (`M0 -> M1`), decomposes the headline gain `Delta_A_raw = Delta_C + Delta_M + Delta_S + Delta_O` and reports **OOD Stratum Regression Incidence Rate** and median regression magnitude.
2. **3-Arm Centaur Marginal Lift & Synergy Engine (`compute_centaur_lift`)**:
   - Evaluates paired trials across **Human Solo (`H`)**, **Autonomous Set-and-Forget AI (`A`)**, and **Interactive Centaur (`C`)**.
   - Computes **Centaur Synergy Index** (`Sigma_centaur = mean(q_C) - max(mean(q_H), mean(q_A))`), exact paired **Student-t two-sided p-value & 95% CI** via regularized incomplete beta `I_{df/(df+t^2)}(df/2, 1/2)`, small-sample bias-corrected **Hedges' `g`**, **OLS Skill-Equalization Slope** (classifying novice skill compression vs expert amplification), and friction-adjusted **Quality-Adjusted Throughput (QAT)** & net economic utility.
3. **14-Rule Trial Protocol & Confounder Static Verifier (`audit_centaur_protocol`, `CD-01..CD-14`)**:
   - Real Python `ast.NodeVisitor` and string-aware JS analyzer (stripping Python `#`, JS `//`, and `/* */` comments while preserving URLs and triple-quoted strings) outputting structured diagnostics and **OASIS SARIF `2.1.0`**.
   - Detects missing `human_solo` / `autonomous_ai` / `ood_holdout` / `paraphrase_shift` / `clean_harness` controls, missing Latin-square arm-order counterbalancing, missing elapsed + verification/rework telemetry, unblinded rater arm-label leakage, post-hoc survivor-bias filtering, missing baseline skill stratification, unseeded RNG, missing paired IDs, silent `except: pass`, and unsafe `eval`/`exec`/`shell=True`.

## 2. Stateless Cloudflare Pages MCP Server (`5` Tools)

- `GET /health`: Service metadata and rule/tool counts.
- `POST /mcp`: JSON-RPC 2.0 Streamable HTTP (`GET /mcp` returns `405` with `Allow: POST`; invalid JSON returns `400`; payloads `> 64 KiB` return `413`).
- `GET /.well-known/mcp/server-card.json`: MCP discovery card.
- `GET /CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf`: Deterministic Pure-ASCII 1-page research proposal PDF.

Exposed MCP tools:
1. `decompose_benchmark_gains`
2. `compute_centaur_lift`
3. `audit_centaur_protocol`
4. `run_reference_calibration_suite`
5. `list_centaur_methodology`

## 3. Honest Pre-Grant Provenance Notice

All calibration results included in `v1.0.0` run strictly on five deterministic synthetic unit fixtures (`CD-FIX-01..05`). No live human-subject trial data or frontier LLM rollout metrics are claimed prior to funded empirical execution.

## 4. Quickstart & Verification

```bash
# Node verification (0 external deps)
node scripts/centaurdecomp_cli.mjs --verify-stage
node scripts/centaurdecomp_cli.mjs --self-test
node scripts/centaurdecomp_cli.mjs --verify-email
node tests/test_centaurdecomp_mcp.mjs

# Python 3.10+ verification (-O -B -W error, 0 external deps)
python3 -O -B -W error python_core/centaur_decomp_engine.py --self-test
python3 -O -B -W error python_core/generate_paradigm3_pdf.py --check
python3 -O -B -W error -m unittest discover -s tests -p "test_*.py" -v
```
