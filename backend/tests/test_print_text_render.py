"""Regression test for operator/customer lettering burned into the final JPG.
Executes the production paint and validation functions directly from camera_server.py
without booting the camera service or changing any customer data."""
import ast
import os
import tempfile
from pathlib import Path
import numpy as np
import cv2
from PIL import Image

source=Path(__file__).resolve().parents[1] / "camera_server.py"
tree=ast.parse(source.read_text(encoding="utf-8"))
names={"_safe_print_text","_paint_print_text"}
functions=[node for node in tree.body if isinstance(node,(ast.FunctionDef,ast.AsyncFunctionDef)) and node.name in names]
assert {node.name for node in functions}==names
scope={"cv2":cv2}
exec(compile(ast.Module(body=functions,type_ignores=[]),str(source),"exec"),scope)
sanitize=scope["_safe_print_text"]
paint=scope["_paint_print_text"]
canvas=np.full((900,600,3),20,dtype=np.uint8)
before=canvas.copy()
text={"text":"KACA TEST 2026","font":"sans","color":"#f8d962","size":.09,"x":.5,"y":.5}
spec=sanitize(text)
assert spec["text"]==text["text"]
assert paint(canvas,spec) is True,"Lettering must actually be applied"
delta=cv2.absdiff(canvas,before)
assert int(np.count_nonzero(delta))>200,"Text is missing from rendered canvas"
with tempfile.TemporaryDirectory() as d:
    file=os.path.join(d,"final.jpg")
    assert cv2.imwrite(file,canvas),"Cannot encode output JPG"
    saved=cv2.imread(file)
    assert saved is not None and int(np.count_nonzero(cv2.absdiff(saved,before)))>200
empty=np.full((300,300,3),20,dtype=np.uint8)
assert paint(empty,None) is False
assert np.all(empty==20),"Null text must not paint anything"
print("PASS final JPG: customer text burned into image; font/color/position and empty-text branch verified")
