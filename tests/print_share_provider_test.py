"""Regression: printing must use the configured Web/Drive provider, not only Drive."""
import ast
from pathlib import Path
import unittest

src=Path("backend/camera_server.py").read_text(encoding="utf-8")
tree=ast.parse(src)
fn=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=="_preferred_share_url")
policy={"share":"web"}
env={"media_storage_policy":policy}
exec(compile(ast.Module(body=[fn],type_ignores=[]),"<preferred share URL>","exec"),env)
pick=env["_preferred_share_url"]

class PrintShareProviderTests(unittest.TestCase):
    def test_web_gallery_can_supply_print_qr_without_drive(self):
        sample={"web_url":"https://gallery.example/session/abc","drive_url":None,
                "drive_qr_enabled":True}
        self.assertEqual(pick(sample),sample["web_url"])
        self.assertTrue(pick(sample).startswith("https://"))

    def test_drive_mode_retains_drive_link(self):
        policy["share"]="drive"
        sample={"drive_url":"https://drive.google.com/drive/folders/example",
                "web_url":"https://gallery.example/session/abc"}
        self.assertEqual(pick(sample),sample["drive_url"])

    def test_missing_provider_url_requires_explicit_feedback(self):
        policy["share"]="web"
        self.assertEqual(pick({"web_url":None,"drive_url":"https://drive.google.com/example"}),"")
        # A user may deliberately require a QR on the paper. No silent
        # substitution with a different provider or omission of QR is allowed.

    def test_print_handler_never_requires_drive_for_web_mode(self):
        start=src.index("if path.startswith('/api/session/') and path.endswith('/print'):")
        end=src.index("if bool(data.get('auto_print'))",start)
        segment=src[start:end]
        self.assertNotIn("if not manifest.get('drive_url'):",segment)
        self.assertIn("share_url=_preferred_share_url(manifest)",segment)
        self.assertIn("if not share_url.startswith('https://')",segment)
        self.assertIn("'code':'PRINT_QR_LINK_NOT_READY'",segment)
        self.assertIn("'code':'PRINT_TEXT_NOT_READY'",segment)
        self.assertIn("deadline=time.monotonic()+25.0",segment)
        self.assertIn("if text_ready: break",segment)
        self.assertIn("manifest.get('output_text_revision') == manifest.get('print_text_revision')",segment)
        self.assertIn("image_path=os.path.join(folder,'output_print_qr.jpg')",segment)

if __name__=="__main__":
    unittest.main()
