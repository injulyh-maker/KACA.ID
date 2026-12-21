"""Verify five customer print rules without waiting for Live/GIF or upload."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
import camera_server as server


class PrintPriorityAssetTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.folder=Path(self.tmp.name)
        (self.folder/'output.jpg').write_bytes(b'final-jpg')
        self.state={'id':'case-print-012345','status':'finished',
                    'print_still_ready':True,'render_status':'processing',
                    'live_photo_enabled':True,'drive_qr_enabled':False,
                    'print_text':None,'render_revision':'final-1'}

    def check(self):
        return server._print_asset_requirements(self.state,str(self.folder))

    def test_a_no_qr_no_text_prints_before_live_ready(self):
        result=self.check()
        self.assertTrue(result['ready'])
        self.assertEqual(result['path'],str(self.folder/'output.jpg'))

    def test_b_qr_only_must_wait_for_url_and_embedded_qr(self):
        self.state['drive_qr_enabled']=True
        self.assertEqual(self.check()['stage'],'share')
        self.state['drive_url']='https://example.org/session/abc'
        with patch.object(server,'_preferred_share_url',return_value=self.state['drive_url']):
            with patch.object(server,'_refresh_drive_qr_output',return_value=False):
                self.assertEqual(self.check()['stage'],'qr')
            def render_qr(session):
                (self.folder/'output_print_qr.jpg').write_bytes(b'final-jpg-with-qr')
                session['print_qr_source_revision']='final-1'
                return True
            with patch.object(server,'_refresh_drive_qr_output',side_effect=render_qr):
                asset=self.check()
                self.assertTrue(asset['ready'])
                self.assertEqual(Path(asset['path']).name,'output_print_qr.jpg')

    def test_c_text_only_must_be_baked_before_printing(self):
        self.state['print_text']={'text':'The wedding of Aldi & Diah'}
        self.assertEqual(self.check()['stage'],'text')
        self.state['print_text_rendered']=True
        self.assertTrue(self.check()['ready'])

    def test_d_qr_and_actual_text_require_both(self):
        self.state.update({'drive_qr_enabled':True,'print_text':{'text':'Wedding'},
                           'print_text_rendered':False})
        self.assertEqual(self.check()['stage'],'text')
        self.state['print_text_rendered']=True
        self.assertEqual(self.check()['stage'],'share')
        self.state['web_url']='https://example.org/session/test'
        with patch.object(server,'_preferred_share_url',return_value=self.state['web_url']):
            with patch.object(server,'_refresh_drive_qr_output',return_value=False):
                self.assertEqual(self.check()['stage'],'qr')

    def test_e_enabled_but_empty_text_skips_text_gate(self):
        self.state.update({'drive_qr_enabled':True,
                           'print_text':{'text':'   '},
                           'print_text_rendered':False})
        self.assertEqual(self.check()['stage'],'share')
        self.state['web_url']='https://example.org/session/test'
        with patch.object(server,'_preferred_share_url',return_value=self.state['web_url']):
            def render_qr(session):
                (self.folder/'output_print_qr.jpg').write_bytes(b'qr-jpg')
                session['print_qr_source_revision']='final-1'
                return True
            with patch.object(server,'_refresh_drive_qr_output',side_effect=render_qr):
                self.assertTrue(self.check()['ready'])

    def test_never_accept_old_revision_qr(self):
        self.state['drive_qr_enabled']=True
        self.state['drive_url']='https://example.org/session/test'
        (self.folder/'output_print_qr.jpg').write_bytes(b'old-qr')
        self.state['print_qr_source_revision']='old-revision'
        with patch.object(server,'_preferred_share_url',return_value=self.state['drive_url']):
            with patch.object(server,'_refresh_drive_qr_output',return_value=True):
                self.assertEqual(self.check()['stage'],'qr')

    def test_f_ar_qr_reprint_is_separate_from_the_normal_print_asset(self):
        self.state.update({'ar_qr_enabled':True,'ar_url':'https://injulyh-maker.github.io/KACA.ID/?ar=abcdefgh1234'})
        self.assertEqual(server._print_asset_requirements(self.state,str(self.folder),include_ar=True)['stage'],'ar_qr')
        def render_ar(session):
            (self.folder/'output_print_ar_qr.jpg').write_bytes(b'final-jpg-with-ar-qr')
            session['ar_print_qr_source_revision']='final-1'
            return True
        with patch.object(server,'_refresh_ar_qr_output',side_effect=render_ar):
            asset=server._print_asset_requirements(self.state,str(self.folder),include_ar=True)
        self.assertTrue(asset['ready'])
        self.assertEqual(Path(asset['path']).name,'output_print_ar_qr.jpg')
        normal=server._print_asset_requirements(self.state,str(self.folder))
        self.assertEqual(Path(normal['path']).name,'output.jpg')

    def test_unfinished_still_blocks_even_with_qr_and_text_flags(self):
        self.state.update({'print_still_ready':False,'print_text_rendered':True,
                           'drive_qr_enabled':True,'print_qr_ready':True})
        self.assertEqual(self.check()['stage'],'still')


if __name__=='__main__':
    unittest.main()
