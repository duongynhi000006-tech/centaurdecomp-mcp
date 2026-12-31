from __future__ import annotations

import ast
import json
import math
import sys
import typing
import unittest
from pathlib import Path

STAGE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(STAGE_ROOT))

from python_core import centaur_decomp_engine as eng  # noqa: E402
from python_core import generate_paradigm3_pdf as pdfgen  # noqa: E402


class TestCentaurPythonCore(unittest.TestCase):
    def test_01_zero_assert_and_clean_type_hints(self) -> None:
        for rel in [
            "python_core/centaur_decomp_engine.py",
            "python_core/generate_paradigm3_pdf.py",
            "tests/test_centaur_python_core.py",
        ]:
            src = (STAGE_ROOT / rel).read_text(encoding="ascii")
            tree = ast.parse(src, filename=rel)
            asserts = [n for n in ast.walk(tree) if isinstance(n, ast.Assert)]
            self.assertEqual(len(asserts), 0, f"Found ast.Assert in {rel}")
        # Verify runtime typing.get_type_hints resolves cleanly on public functions
        for fn in [
            eng.decompose_benchmark_gains,
            eng.compute_centaur_lift,
            eng.audit_centaur_protocol_source,
            eng.run_reference_calibration_suite,
            pdfgen.render_paradigm3_proposal_pdf_bytes,
        ]:
            hints = typing.get_type_hints(fn)
            self.assertIn("return", hints)

    def test_02_student_t_critical_exact_textbook_values(self) -> None:
        # Exact textbook two-sided alpha=0.05 t critical values
        self.assertAlmostEqual(eng.student_t_critical_two_sided(1, 0.05), 12.706205, places=5)
        self.assertAlmostEqual(eng.student_t_critical_two_sided(5, 0.05), 2.570582, places=5)
        self.assertAlmostEqual(eng.student_t_critical_two_sided(10, 0.05), 2.228139, places=5)
        self.assertAlmostEqual(eng.student_t_critical_two_sided(30, 0.05), 2.042272, places=5)
        self.assertAlmostEqual(eng.student_t_two_sided_pvalue(2.570581836, 5), 0.05, places=5)

    def test_03_four_bucket_single_model_telescoping(self) -> None:
        fx = json.loads((STAGE_ROOT / "fixtures/synthetic_benchmark_4bucket_fixture.json").read_text(encoding="ascii"))
        res = eng.decompose_benchmark_gains(fx["CD-FIX-01"]["strata"])
        cand = res["candidate"]
        self.assertEqual(cand["telescoping_identity_abs_error"], 0.0)
        self.assertAlmostEqual(cand["raw_mean"], 0.835, places=6)
        self.assertAlmostEqual(cand["clean_mean"], 0.75, places=6)
        self.assertAlmostEqual(cand["paraphrase_mean"], 0.5625, places=6)
        self.assertAlmostEqual(cand["ood_mean"], 0.3675, places=6)
        b = cand["buckets"]
        self.assertAlmostEqual(b["cheating_leakage"], 0.085, places=6)
        self.assertAlmostEqual(b["memorization"], 0.1875, places=6)
        self.assertAlmostEqual(b["shallow_generalization"], 0.195, places=6)
        self.assertAlmostEqual(b["ood_generalization"], 0.3675, places=6)
        self.assertAlmostEqual(cand["ood_retention_ratio"], 0.49, places=6)

    def test_04_four_bucket_model_pair_regression_tracking(self) -> None:
        fx = json.loads((STAGE_ROOT / "fixtures/synthetic_benchmark_4bucket_fixture.json").read_text(encoding="ascii"))
        res = eng.decompose_benchmark_gains(fx["CD-FIX-02"]["candidate_strata"], fx["CD-FIX-02"]["baseline_strata"])
        mp = res["model_pair_gain"]
        self.assertIsNotNone(mp)
        self.assertEqual(mp["delta_telescoping_abs_error"], 0.0)
        self.assertAlmostEqual(mp["delta_raw"], 0.075, places=6)
        self.assertAlmostEqual(mp["delta_buckets"]["delta_ood_generalization"], 0.0, places=6)
        self.assertEqual(mp["regression_strata_count"], 1)
        self.assertEqual(mp["regressed_stratum_ids"], ["coding_synth"])
        self.assertAlmostEqual(mp["regression_incidence_rate"], 0.333333, places=6)
        self.assertAlmostEqual(mp["median_ood_regression_magnitude"], 0.06, places=6)

    def test_05_centaur_superadditive_and_skill_compression(self) -> None:
        fx = json.loads((STAGE_ROOT / "fixtures/synthetic_centaur_3arm_fixture.json").read_text(encoding="ascii"))
        res = eng.compute_centaur_lift(fx["CD-FIX-03"]["trials"])
        self.assertTrue(res["centaur_strictly_superadditive"])
        self.assertGreater(res["centaur_synergy_index"], 0.2)
        self.assertLess(res["centaur_over_human"]["two_sided_p_value"], 0.01)
        self.assertLess(res["centaur_over_autonomous"]["two_sided_p_value"], 0.001)
        self.assertEqual(res["skill_equalization"]["regime"], "skill_compression_lifts_novices")
        self.assertLess(res["skill_equalization"]["slope"], -0.4)
        self.assertGreater(res["throughput_and_utility"]["marginal_product_lift_ratio"], 2.0)

    def test_06_centaur_friction_negative_synergy(self) -> None:
        fx = json.loads((STAGE_ROOT / "fixtures/synthetic_centaur_3arm_fixture.json").read_text(encoding="ascii"))
        res = eng.compute_centaur_lift(fx["CD-FIX-04"]["trials"])
        self.assertFalse(res["centaur_strictly_superadditive"])
        self.assertLess(res["centaur_synergy_index"], 0.0)
        self.assertLess(res["throughput_and_utility"]["marginal_product_lift_ratio"], 1.0)
        self.assertLess(res["throughput_and_utility"]["centaur_net_utility_gain_vs_best_alt_usd"], 0.0)

    def test_07_centaur_expert_amplification_regime(self) -> None:
        fx = json.loads((STAGE_ROOT / "fixtures/synthetic_centaur_3arm_fixture.json").read_text(encoding="ascii"))
        res = eng.compute_centaur_lift(fx["CD-FIX-05"]["trials"])
        self.assertEqual(res["skill_equalization"]["regime"], "expert_amplification")
        self.assertGreater(res["skill_equalization"]["slope"], 0.3)
        self.assertGreater(res["skill_equalization"]["pearson_r"], 0.99)

    def test_08_ast_audit_catches_all_14_confounded_rules(self) -> None:
        src = (STAGE_ROOT / "fixtures/confounded_centaur_protocol.py").read_text(encoding="ascii")
        res = eng.audit_centaur_protocol_source(src, "confounded_centaur_protocol.py", sarif=True)
        self.assertEqual(res["rules_checked"], 14)
        self.assertEqual(len(res["distinct_rules_triggered"]), 14)
        self.assertEqual(res["protocol_score"], 0)
        self.assertFalse(res["passed"])
        self.assertEqual(res["sarif"]["version"], "2.1.0")
        self.assertEqual(len(res["sarif"]["runs"][0]["results"]), res["finding_count"])

    def test_09_ast_audit_zero_false_positives_on_hardened(self) -> None:
        src = (STAGE_ROOT / "fixtures/hardened_centaur_protocol.py").read_text(encoding="ascii")
        res = eng.audit_centaur_protocol_source(src, "hardened_centaur_protocol.py", sarif=True)
        self.assertEqual(res["finding_count"], 0)
        self.assertEqual(res["protocol_score"], 100)
        self.assertTrue(res["passed"])

    def test_10_invalid_inputs_rejected_cleanly(self) -> None:
        with self.assertRaises(ValueError):
            eng.decompose_benchmark_gains([])
        with self.assertRaises(ValueError):
            eng.decompose_benchmark_gains(
                [{"stratum_id": "s1", "raw_score": 1.2, "clean_score": 0.5, "paraphrase_score": 0.4, "ood_score": 0.3}]
            )
        with self.assertRaises(ValueError):
            eng.compute_centaur_lift(
                [{"trial_id": "only_one", "baseline_skill": 0.5, "human_quality": 0.5, "human_sec": 60, "autonomous_quality": 0.5, "autonomous_sec": 60, "centaur_quality": 0.6, "centaur_sec": 60}]
            )

    def test_11_reference_calibration_suite_matches_json_fixtures(self) -> None:
        suite = eng.run_reference_calibration_suite()
        self.assertEqual(suite["fixture_count"], 5)
        self.assertEqual(suite["provenance_disclosure"], eng.PROVENANCE_DISCLOSURE)
        self.assertEqual(suite["fixture_ids"], ["CD-FIX-01", "CD-FIX-02", "CD-FIX-03", "CD-FIX-04", "CD-FIX-05"])

    def test_12_non_monotone_stratum_flagged_without_breaking_identity(self) -> None:
        res = eng.decompose_benchmark_gains(
            [{"stratum_id": "nm1", "weight": 1.0, "raw_score": 0.60, "clean_score": 0.65, "paraphrase_score": 0.55, "ood_score": 0.50}]
        )
        cand = res["candidate"]
        self.assertEqual(cand["non_monotone_strata_count"], 1)
        self.assertEqual(cand["telescoping_identity_abs_error"], 0.0)
        self.assertAlmostEqual(cand["buckets"]["cheating_leakage"], -0.05, places=6)

    def test_13_pdf_generator_deterministic_pure_ascii_and_no_overflow(self) -> None:
        pdf_bytes_a, meta_a = pdfgen.render_paradigm3_proposal_pdf_bytes()
        pdf_bytes_b, meta_b = pdfgen.render_paradigm3_proposal_pdf_bytes()
        self.assertEqual(pdf_bytes_a, pdf_bytes_b)
        self.assertEqual(meta_a["pages"], 1)
        self.assertEqual(meta_a["non_ascii_bytes"], 0)
        self.assertGreaterEqual(meta_a["final_body_y"], pdfgen.MIN_BODY_Y)
        self.assertTrue(pdf_bytes_a.startswith(b"%PDF-1.4\n"))
        self.assertNotIn(b"/JavaScript", pdf_bytes_a)
        disk_path = STAGE_ROOT / "public/CentaurDecomp_MCP_Paradigm3_1Page_Proposal.pdf"
        self.assertTrue(disk_path.is_file())
        self.assertEqual(disk_path.read_bytes(), pdf_bytes_a)
        self.assertEqual(meta_a["sha256"], meta_b["sha256"])

    def test_14_cli_self_test_entrypoint_returns_zero(self) -> None:
        rc = eng.main(["centaur_decomp_engine.py", "--self-test"])
        self.assertEqual(rc, 0)
        rc_zero = eng.main(["centaur_decomp_engine.py"])
        self.assertEqual(rc_zero, 3)


if __name__ == "__main__":
    unittest.main()
