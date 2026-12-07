"""Isolated, offline authorization and accounting tests for paid extra prints."""
import tempfile
import threading
import unittest
from pathlib import Path
from backend.extra_print import ExtraPrintManager


class FakeProvider:
    def __init__(self):
        self.lock=threading.RLock()
        self.ledger={}
        self.created=0
    def create(self,amount):
        self.created+=1
        invoice='FAKE-EXTRA-'+str(self.created)
        self.ledger[invoice]={'status':'pending','amount':amount,'consumed':False}
        return {'invoice':invoice,'provider':'midtrans','amount':amount,
                'checkout_url':'https://gateway.example/pay/'+invoice}
    def check(self,invoice):
        return self.ledger[invoice]
    def consume_paid(self,invoice):
        row=self.ledger[invoice]
        if row['status']!='paid' or row['consumed']:
            raise ValueError('already consumed')
        row['consumed']=True


class ExtraPrintTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.doku=FakeProvider()
        self.midtrans=FakeProvider()
        self.config={'mode':'midtrans_snap'}
        self.manager=ExtraPrintManager(
            self.tmp.name,self.doku,self.midtrans,self.config)
        self.session={'id':'a1b2c3'}
    def tearDown(self):
        self.tmp.cleanup()

    def test_qris_amount_is_server_side_and_single_use(self):
        self.manager.configure(15000,'123456')
        purchase=self.manager.create_checkout('a1b2c3',2,self.session)
        invoice=purchase['invoice']
        self.assertEqual(purchase['amount'],30000)
        with self.assertRaisesRegex(ValueError,'belum terverifikasi'):
            self.manager.prepare('a1b2c3',2,{'extra_payment_method':'qris',
                                             'extra_payment_invoice':invoice})
        self.midtrans.ledger[invoice]['status']='paid'
        with self.assertRaisesRegex(ValueError,'jumlah'):
            self.manager.prepare('a1b2c3',1,{'extra_payment_method':'qris',
                                             'extra_payment_invoice':invoice})
        payload={'extra_payment_method':'qris','extra_payment_invoice':invoice}
        tx=self.manager.prepare('a1b2c3',2,payload)
        with self.assertRaisesRegex(ValueError,'sedang diproses'):
            self.manager.prepare('a1b2c3',2,payload)
        self.manager.completed(tx)
        self.assertTrue(self.midtrans.ledger[invoice]['consumed'])
        with self.assertRaisesRegex(ValueError,'sudah digunakan'):
            self.manager.prepare('a1b2c3',2,payload)

    def test_failed_spool_may_retry_same_paid_invoice(self):
        self.manager.configure(20000,'123456')
        checkout=self.manager.create_checkout('a1b2c3',1,self.session)
        invoice=checkout['invoice']
        self.midtrans.ledger[invoice]['status']='paid'
        payload={'extra_payment_method':'qris','extra_payment_invoice':invoice}
        tx=self.manager.prepare('a1b2c3',1,payload)
        self.manager.failed(tx)
        tx2=self.manager.prepare('a1b2c3',1,payload)
        self.manager.completed(tx2)

    def test_cash_requires_operator_pin_and_free_requires_zero(self):
        self.manager.configure(7500,'4321')
        with self.assertRaisesRegex(ValueError,'PIN operator salah'):
            self.manager.prepare('a1b2c3',2,{'extra_payment_method':'cash',
                                             'operator_pin':'9999'})
        tx=self.manager.prepare('a1b2c3',2,{'extra_payment_method':'cash',
                                            'operator_pin':'4321'})
        self.assertEqual(tx['amount'],15000)
        with self.assertRaisesRegex(ValueError,'memerlukan pembayaran'):
            self.manager.prepare('a1b2c3',2,{'extra_payment_method':'free'})
        self.manager.configure(0)
        self.assertEqual(self.manager.prepare('a1b2c3',1,
            {'extra_payment_method':'free'})['amount'],0)

    def test_persist_price_and_no_raw_pin(self):
        self.manager.configure(10000,'1234')
        raw=Path(self.tmp.name,'extra-print-pricing.json').read_text()
        self.assertNotIn('1234',raw)
        restarted=ExtraPrintManager(self.tmp.name,self.doku,self.midtrans,self.config)
        self.assertEqual(restarted.total(3),30000)
        self.assertTrue(restarted.configuration()['cash_pin_configured'])


if __name__=='__main__':
    unittest.main()
