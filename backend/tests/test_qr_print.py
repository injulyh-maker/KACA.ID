"""Isolated QR integration regression: uses the QR composite functions from camera_server source, without starting the server."""
import ast, hashlib, json, os, re, shutil, tempfile, unittest, threading
from pathlib import Path
import numpy as np
import cv2

SERVER=Path(__file__).resolve().parents[1]/'camera_server.py'
module=ast.parse(SERVER.read_text(encoding='utf8'),str(SERVER))
names={'_blend_drive_qr','_refresh_drive_qr_output','_refresh_drive_qr_output_locked','_blend_ar_qr','_refresh_ar_qr_output','_refresh_ar_qr_output_locked','_print_asset_requirements'}
functions=[node for node in module.body if isinstance(node,ast.FunctionDef) and node.name in names]
assert len(functions)==len(names)
class QRTests(unittest.TestCase):
    def test_print_qr_in_saved_position_and_late_archive(self):
        with tempfile.TemporaryDirectory() as tmp:
            sessions=Path(tmp)/'sessions';frames=Path(tmp)/'frames'
            sid='qr-session-012345';folder=sessions/sid;folder.mkdir(parents=True);frames.mkdir()
            source=np.full((900,600,3),140,dtype=np.uint8)
            assert cv2.imwrite(str(folder/'output.jpg'),source)
            archive=Path(tmp)/'customer';archive.mkdir()
            env={'__builtins__':__builtins__,'cv2':cv2,'os':os,'re':re,'json':json,
                 'hashlib':hashlib,'shutil':shutil,'np':np,'_cached_frame_png':lambda _id:None,'SESSIONS_DIR':str(sessions),'FRAMES_DIR':str(frames),
                 'print_qr_render_lock':threading.RLock(),
                 '_preferred_share_url':lambda data:data.get('drive_url',''),'_safe_print_text':lambda value:value if value and str(value.get('text','')).strip() else None}
            exec(compile(ast.Module(body=functions,type_ignores=[]),str(SERVER),'exec'),env)
            manifest={'id':sid,'drive_qr_enabled':True,'drive_url':'https://drive.google.com/drive/folders/TEST012345',
                      'drive_qr_layout':{'x':.1,'y':.2,'w':.2,'h':.2},
                      'local_archive_path':str(archive)}
            self.assertTrue(env['_refresh_drive_qr_output'](manifest))
            output=cv2.imread(str(folder/'output_print_qr.jpg'))
            self.assertIsNotNone(output)
            self.assertTrue((archive/'Final_Results'/'Hasil_Frame_Dengan_QR.jpg').is_file())
            # The QR belongs to x=.1..3 and y=.2..4, not a forced 200px area.
            difference=np.max(abs(output.astype(np.int16)-source.astype(np.int16)),axis=2)
            self.assertGreater(int(np.count_nonzero(difference[190:330,65:180])),100)
            self.assertLess(int(np.count_nonzero(difference[:100, :])),10)
            self.assertLess(int(np.count_nonzero(difference[:, 350:])),10)
            self.assertTrue(manifest['print_qr_ready'])
    def test_ar_qr_is_composed_separately_and_keeps_legacy_drive_qr(self):
        with tempfile.TemporaryDirectory() as tmp:
            sessions=Path(tmp)/'sessions';frames=Path(tmp)/'frames'
            sid='ar-qr-session-0123';folder=sessions/sid;folder.mkdir(parents=True);frames.mkdir()
            source=np.full((900,600,3),140,dtype=np.uint8)
            assert cv2.imwrite(str(folder/'output.jpg'),source)
            env={'__builtins__':__builtins__,'cv2':cv2,'np':np,'os':os,'re':re,'json':json,
                 'hashlib':hashlib,'shutil':shutil,'SESSIONS_DIR':str(sessions),'FRAMES_DIR':str(frames),
                 'print_qr_render_lock':threading.RLock(),'_cached_frame_png':lambda _id:None,
                 '_preferred_share_url':lambda data:data.get('drive_url','')}
            exec(compile(ast.Module(body=functions,type_ignores=[]),str(SERVER),'exec'),env)
            manifest={'id':sid,'drive_qr_enabled':True,
                      'drive_url':'https://drive.google.com/drive/folders/LEGACY12345',
                      'drive_qr_layout':{'x':.70,'y':.70,'w':.20,'h':.20},
                      'ar_qr_enabled':True,
                      'ar_url':'https://injulyh-maker.github.io/KACA.ID/?ar=abcdefgh1234',
                      'ar_qr_layout':{'x':.05,'y':.70,'w':.20,'h':.20}}
            self.assertTrue(env['_refresh_drive_qr_output'](manifest))
            self.assertTrue(env['_refresh_ar_qr_output'](manifest))
            legacy=cv2.imread(str(folder/'output_print_qr.jpg'))
            combined=cv2.imread(str(folder/'output_print_ar_qr.jpg'))
            self.assertIsNotNone(legacy);self.assertIsNotNone(combined)
            self.assertTrue(manifest['ar_print_qr_ready'])
            self.assertTrue(manifest['ar_qr_embedded'])
            self.assertTrue(np.array_equal(cv2.imread(str(folder/'output.jpg')),source))
            diff=np.max(abs(combined.astype(np.int16)-legacy.astype(np.int16)),axis=2)
            self.assertGreater(int(np.count_nonzero(diff[620:830,10:190])),100)
            self.assertLess(int(np.count_nonzero(diff[:100,:])),10)

    def test_ar_qr_reprint_selects_separate_asset_only_when_requested(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder=Path(tmp)
            (folder/'output.jpg').write_bytes(b'base-photo')
            env={'__builtins__':__builtins__,'os':os,'_safe_print_text':lambda value:value if value and str(value.get('text','')).strip() else None}
            exec(compile(ast.Module(body=[node for node in module.body
                if isinstance(node,ast.FunctionDef) and node.name=='_print_asset_requirements'],
                type_ignores=[]),str(SERVER),'exec'),env)
            # The normal queue keeps using the untouched digital/standard print.
            state={'print_still_ready':True,'print_text':None,'drive_qr_enabled':False,
                   'ar_qr_enabled':True,'ar_url':'https://injulyh-maker.github.io/KACA.ID/?ar=abcdefgh1234',
                   'render_revision':'final-1'}
            normal=env['_print_asset_requirements'](state,str(folder))
            self.assertEqual(Path(normal['path']).name,'output.jpg')
            (folder/'output_print_ar_qr.jpg').write_bytes(b'photo-with-ar-qr')
            state['ar_print_qr_source_revision']='final-1'
            env['_refresh_ar_qr_output']=lambda _state:True
            ar=env['_print_asset_requirements'](state,str(folder),include_ar=True)
            self.assertTrue(ar['ready'])
            self.assertEqual(Path(ar['path']).name,'output_print_ar_qr.jpg')

if __name__=='__main__':unittest.main()
