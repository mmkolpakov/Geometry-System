"""Signal-level regression checks: python3 -m unittest scripts.test_concert_audit."""

import array
import math
import unittest

from scripts.audit_concert_tracks import P13_MIN_EVOLUTION, spectral_evolution


def quarters(frequencies):
    return array.array('f', (
        gain * math.sin(math.tau * hz * i / 16000)
        for gain, hz in zip((.125, .5, 1., .25), frequencies)
        for i in range(16000)
    ))


class QuarterProfiles(unittest.TestCase):
    def test_gain_changes_do_not_count(self):
        self.assertAlmostEqual(spectral_evolution(quarters([440] * 4)), 0.)

    def test_distinct_registers(self):
        self.assertGreater(spectral_evolution(quarters([90, 330, 880, 2450])), P13_MIN_EVOLUTION)

    def test_silence(self):
        self.assertEqual(spectral_evolution(array.array('f', [0.]) * 4096), 0.)
