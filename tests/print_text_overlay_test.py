"""Print text validation and raster regression without starting camera hardware."""
import ast, pathlib, types
import numpy as np
import cv2

root=pathlib.Path(__file__).resolve().parents[1]
source=(root/'backend/camera_server.py').read_text(encoding='utf-8')
tree=ast.parse(source)
names={'_safe_print_text','_paint_print_text'}
selected=[node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name in names]
assert len(selected)==2, 'backend text renderer absent'
namespace={'cv2':cv2}
exec(compile(ast.Module(body=selected,type_ignores=[]),'camera_print_text_unit','exec'),namespace)
clean=namespace['_safe_print_text']
paint=namespace['_paint_print_text']

assert clean({'text':'Halo KACA','font':'serif','color':'#f00f00','size':.05})['text']=='Halo KACA'
assert clean({'text':''}) is None
assert clean({'text':'X'*200})['text']==('X'*100)
assert clean({'text':'OK','x':-50,'y':99,'size':900})['x']==0
assert clean({'text':'OK','x':-50,'y':99,'size':900})['y']==1
assert clean({'text':'OK','x':-50,'y':99,'size':900})['size']==.15
assert clean({'text':'OK','color':'red'})['color']=='#ffffff'
assert clean({'text':'OK','font':'nonexistent'})['font']=='sans'

canvas=np.full((400,600,3),64,dtype='uint8')
original=canvas.copy()
paint(canvas,{'text':'KACA STUDIO','font':'sans','color':'#ffffff','size':.08,'x':.5,'y':.5})
assert np.any(canvas!=original), 'print JPG pixels were not modified'
blank=original.copy()
paint(blank,{'text':''})
assert np.array_equal(blank,original), 'blank print text modified original pixels'
print('PRINT TEXT RASTER/VALIDATION: PASS')
