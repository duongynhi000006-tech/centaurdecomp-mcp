# Paradigm 3 Research Grants Direct Email Pitch & Application Package

- **Target Program**: Paradigm 3 Research Grants (`https://www.paradigm3.org/research/fund`)
- **Verified Contact**: `hi@paradigm3.org` (Gavin Leech, Max Henderson & Paradigm 3 Research Team)
- **Applicant**: Nguyen Quang Huy (`duongynhi000005@gmail.com`, Independent AI Evaluation Researcher, Vietnam)
- **Project**: `CentaurDecomp-MCP v1.0.0` (MIT License, 0 external dependencies)
- **Live Artifacts (Deploy Before Sending Email)**:
  - GitHub Repository: `https://github.com/duongynhi000006-tech/centaurdecomp-mcp`
  - Cloudflare Pages MCP: `https://centaurdecomp-mcp.pages.dev` (`POST /mcp`, `GET /health`)
  - 1-Page Executive Proposal PDF: `https://centaurdecomp-mcp.pages.dev/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf`
- **Requested Funding**: `$30,000 USD` / `6 Months` (modular `$15,000 USD` / `3 Months` Phase-1 option; `$0` upfront, `$0` overhead)

---

## 1. Ready-to-Send Direct Email (`hi@paradigm3.org`)

**To**: `hi@paradigm3.org`
**Subject**: `Grant Inquiry ($30k / 6m): CentaurDecomp-MCP - Open 4-Bucket Eval Decomposition & Centaur Lift Engine`

```text
Hi Gavin, Max, and the Paradigm 3 team,

I am an independent AI evaluation researcher in Vietnam proposing a 6-month, $30,000 USD open-source research grant (with a $15,000 / 3-month Phase-1 option) targeting three questions on your /research/fund list: (1) decomposing benchmark gains into cheating, memorization, shallow generalization, and OOD generalization; (2) standardized 3-arm centaur evals measuring marginal human lift; and (3) tracking whether interactive human-AI tools beat set-and-forget automation once rework and verification friction are priced in.

To show concrete execution up front, I built and open-sourced CentaurDecomp-MCP v1.0.0 (MIT, zero external dependencies, dual Python AST + stateless Cloudflare Pages MCP server):
- 1-Page Proposal PDF: https://centaurdecomp-mcp.pages.dev/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf
- Live Stateless MCP Server: https://centaurdecomp-mcp.pages.dev (POST /mcp, GET /health)
- MIT Code & Tests: https://github.com/duongynhi000006-tech/centaurdecomp-mcp

What is already implemented (calibrated strictly on 5 deterministic synthetic fixtures CD-FIX-01..05, with zero live human or LLM rollout claims prior to funding):
1. Exact 4-bucket telescoping gain decomposition (A_raw = C + M + S + O) plus successive model-pair OOD stratum regression incidence.
2. 3-arm Centaur Lift engine (Human Solo vs Set-and-Forget AI vs Interactive Centaur) computing Synergy Index, exact Student-t p-values & 95% CIs, Hedges' g, OLS skill-equalization slope, and friction-adjusted QAT.
3. 14-rule AST/static trial confounder verifier (CD-01..CD-14 + SARIF 2.1.0) catching unrandomized arm order, unblinded raters, and survivor-bias filtering.

Funding covers 720h Vietnam-COL PI time ($18k), blinded 30-participant centaur pilot stipends ($6k), matched API eval credits ($4k), and open replication artifacts ($2k), governed by 3 pre-registered falsification rules (P3-F1..P3-F3).

Best regards,
Nguyen Quang Huy
duongynhi000005@gmail.com
```

---

## 2. Detailed Unit-Rate Budget (`$30,000 USD` / `6 Months`)

| Line Item | Unit Basis & Deliverable Tie-In | Amount (USD) |
| --- | --- | ---: |
| PI Researcher Labor (Months 1-6) | Nguyen Quang Huy, 720 hours @ `$25/hr` (Vietnam COL independent rate) | `$18,000` |
| Blinded Human-Centaur Pilot Stipends | 30 participants x 3 tasks (Latin-square counterbalanced) + double-blind rubric graders | `$6,000` |
| API Eval & 4-Bucket Perturbation Credits | Paired raw / clean / paraphrase / OOD and autonomous-vs-centaur evaluations | `$4,000` |
| Open Replication Bundle & CI Hosting | Public dataset mirrors, FORRT-style replication scripts, Cloudflare Pages | `$2,000` |
| **Total (Full 6-Month Program)** | **Optional 3-Month Phase-1 Milestone Pack Available at `$15,000 USD`** | **`$30,000`** |

---

## 3. Pre-Registered Quantitative Falsification Criteria (`P3-F1..P3-F3`)

1. **`P3-F1` (4-Bucket Decomposition Rank Stability)**: If OOD retention rankings across two independent paraphrase/isomorphic transform generators exhibit Spearman rank correlation `< 0.85` on the Phase-1 benchmark strata, halt benchmark expansion and publish the instability diagnostic openly.
2. **`P3-F2` (Protocol Confounder Detector Accuracy)**: On a blinded test corpus of 40 real-world evaluation scripts (20 intentionally confounded, 20 clean), `CD-01..CD-14` must achieve `>= 95%` recall and `<= 5%` false-positive rate; any shortfall triggers an open rule-refinement release before v2.0.
3. **`P3-F3` (Null & Negative Centaur Synergy Publication Commitment)**: Every 3-arm blinded pilot outcome -- including regimes where verification/authentication friction makes the interactive centaur slower or worse than solo human (`Sigma_centaur <= 0`) -- will be published verbatim with paired Student-t confidence intervals and anonymized logs.

---

## 4. Honest Pre-Grant Provenance Disclosure

All numerical outputs shipped in `CentaurDecomp-MCP v1.0.0` are verified exclusively against five deterministic synthetic mathematical calibration fixtures (`CD-FIX-01..05`). No live human-subject study data or frontier LLM rollout benchmark numbers are claimed prior to funded empirical execution.
