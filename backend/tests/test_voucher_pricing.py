"""Tests for noncash voucher value and optional percent/nominal coupons."""
import sys
from pathlib import Path
import unittest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from voucher_pricing import normalized_discount,voucher_quote


class VoucherPriceTests(unittest.TestCase):
    def test_default_full_face_value(self):
        self.assertEqual(voucher_quote({},120000)['voucher_face_value_idr'],120000)

    def test_nominal(self):
        r=voucher_quote({'discount_type':'nominal','discount_value':25000},150000)
        self.assertEqual((r['voucher_face_value_idr'],r['voucher_discount_idr']),(125000,25000))

    def test_percent(self):
        r=voucher_quote({'discount_type':'percent','discount_value':30},150000)
        self.assertEqual((r['voucher_face_value_idr'],r['voucher_discount_idr']),(105000,45000))

    def test_discount_capped(self):
        r=voucher_quote({'discount_type':'nominal','discount_value':999999},10000)
        self.assertEqual(r['voucher_face_value_idr'],0)

    def test_reject_invalid(self):
        for kind,amount in [('percent',101),('nominal',-1),('invalid',0),('none',100),('percent','3.5')]:
            with self.subTest(kind=kind,amount=amount), self.assertRaises(ValueError):
                normalized_discount(kind,amount)

if __name__=='__main__':
    unittest.main()
