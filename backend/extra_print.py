"""Local extra-print payments with server-verified QRIS and operator PIN.

The single-use QRIS invoice is bound to a session and exact copy count. No
browser success event is trusted. A completed print means Windows accepted the
spool request, not that physical paper was delivered.
"""
import datetime as dt
import hashlib
import hmac
import json
import os
import re
import secrets
import threading


class ExtraPrintManager:
    def __init__(self, data_dir, doku, midtrans, qris_config):
        self.lock=threading.RLock()
        self.pricing_path=os.path.join(data_dir,'extra-print-pricing.json')
        self.intent_path=os.path.join(data_dir,'extra-print-invoices.json')
        self.price=self._read(self.pricing_path)
        self.intents=self._read(self.intent_path)
        self.doku=doku
        self.midtrans=midtrans
        self.qris_config=qris_config

    @staticmethod
    def _read(path):
        try:
            with open(path,encoding='utf-8') as inp: value=json.load(inp)
            return value if isinstance(value,dict) else {}
        except (OSError,ValueError): return {}

    @staticmethod
    def _save(path,value):
        os.makedirs(os.path.dirname(path),exist_ok=True)
        tmp=path+'.tmp'
        with open(tmp,'w',encoding='utf-8') as out:
            json.dump(value,out,ensure_ascii=False)
            out.flush()
            os.fsync(out.fileno())
        os.replace(tmp,path)

    @staticmethod
    def _pin_hash(value,salt):
        return hashlib.pbkdf2_hmac('sha256',value.encode('utf-8'),
                                  bytes.fromhex(salt),180000).hex()

    def configuration(self):
        return {'ok':True,'price_per_copy':int(self.price.get('price_per_copy') or 0),
                'cash_pin_configured':bool(self.price.get('pin_hash'))}

    def configure(self,price,pin=''):
        price=int(price)
        if price<0 or price>50000000:raise ValueError('Harga tambah cetak tidak valid.')
        pin=str(pin or '')
        if pin and not re.fullmatch(r'[0-9]{4,8}',pin):
            raise ValueError('PIN Cash harus 4–8 digit.')
        with self.lock:
            self.price['price_per_copy']=price
            if pin:
                salt=secrets.token_hex(16)
                self.price.update(pin_salt=salt,pin_hash=self._pin_hash(pin,salt))
            self._save(self.pricing_path,self.price)
            return self.configuration()

    def total(self,copies):
        copies=int(copies)
        if copies<1 or copies>20:raise ValueError('Jumlah salinan tidak valid.')
        price=int(self.price.get('price_per_copy') or 0)
        if price<0 or price>50000000:raise ValueError('Harga cetak tidak valid.')
        return price*copies

    def create_checkout(self,sid,copies,manifest):
        if not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',str(sid)) or not manifest:
            raise ValueError('Sesi foto tidak ditemukan.')
        with self.lock:
            total=self.total(copies)
            if total<=0:raise ValueError('Harga Rp0 tidak membutuhkan QRIS.')
            mode=self.qris_config.get('mode','static_manual')
            if mode not in ('midtrans_snap','doku_checkout'):
                raise ValueError('Tambah cetak QRIS membutuhkan pembayaran otomatis DOKU atau Midtrans.')
            provider=self.midtrans if mode=='midtrans_snap' else self.doku
            checkout=provider.create(total)
            invoice=str(checkout['invoice'])
            self.intents[invoice]={'session':sid,'copies':int(copies),
                'amount':total,'mode':mode,'state':'pending'}
            self._save(self.intent_path,self.intents)
            return {'ok':True,**checkout}

    def prepare(self,sid,copies,data):
        method=str(data.get('extra_payment_method') or '')
        with self.lock:
            total=self.total(copies)
            if method=='free':
                if total:raise ValueError('Tambah cetak memerlukan pembayaran.')
                return {'method':'free','amount':0,'invoice':''}
            if method=='cash':
                salt=str(self.price.get('pin_salt') or '')
                digest=str(self.price.get('pin_hash') or '')
                if not salt or not digest:
                    raise ValueError('Atur PIN operator untuk pembayaran Cash pada menu Harga.')
                pin=str(data.get('operator_pin') or '')
                if not hmac.compare_digest(self._pin_hash(pin,salt),digest):
                    raise ValueError('PIN operator salah. Pembayaran Cash ditolak.')
                return {'method':'cash','amount':total,'invoice':''}
            if method!='qris':
                raise ValueError('Metode tambah cetak tidak dikenal.')
            invoice=str(data.get('extra_payment_invoice') or '')
            intent=self.intents.get(invoice)
            if not intent or intent['session']!=sid or intent['copies']!=int(copies):
                raise ValueError('Invoice tidak sesuai sesi atau jumlah cetak.')
            if intent['state']!='pending':
                raise ValueError('Invoice sedang diproses atau sudah digunakan.')
            if intent['amount']!=total:
                raise ValueError('Harga telah berubah. Buat pembayaran baru.')
            provider=self.midtrans if intent['mode']=='midtrans_snap' else self.doku
            provider.check(invoice)
            with provider.lock:
                row=provider.ledger.get(invoice)
                if not row or row.get('status')!='paid' or row.get('consumed') or int(row.get('amount') or 0)!=total:
                    raise ValueError('QRIS belum terverifikasi atau nominal tidak sesuai.')
            intent['state']='printing'
            self._save(self.intent_path,self.intents)
            return {'method':'qris','amount':total,'invoice':invoice,'provider':provider}

    def failed(self,tx):
        if not tx:return
        invoice=tx.get('invoice')
        if not invoice:return
        with self.lock:
            intent=self.intents.get(invoice)
            if intent and intent['state']=='printing':
                intent['state']='pending'
                self._save(self.intent_path,self.intents)

    def completed(self,tx):
        if not tx:return
        invoice=tx.get('invoice')
        if not invoice:return
        with self.lock:
            intent=self.intents.get(invoice)
            if not intent or intent['state']!='printing':
                raise ValueError('Invoice tidak siap diselesaikan.')
            # Printer spool acceptance has already occurred. A failed consume
            # keeps the local invoice blocked, not falsely reusable.
            tx['provider'].consume_paid(invoice)
            intent['state']='submitted'
            intent['printed_at']=dt.datetime.now().isoformat(timespec='seconds')
            self._save(self.intent_path,self.intents)
