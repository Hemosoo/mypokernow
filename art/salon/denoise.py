"""Denoise baked light with OpenImageDenoise: blender -b -P denoise.py -- <in.npy> <out.npy>"""
import bpy, sys, numpy as np
src, dst = sys.argv[sys.argv.index('--') + 1:][:2]
a = np.load(src).astype('f4'); h, w, _ = a.shape
bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
im = bpy.data.images.new('in', w, h, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(np.dstack([a, np.ones((h, w), 'f4')]).ravel()); im.update()
tmp = dst + '.exr'; im.filepath_raw = tmp; im.file_format = 'OPEN_EXR'; im.save(); loaded = bpy.data.images.load(tmp); loaded.colorspace_settings.name = 'Non-Color'
sc.use_nodes = True; nt = sc.node_tree; nt.nodes.clear(); i = nt.nodes.new('CompositorNodeImage'); i.image = loaded; d = nt.nodes.new('CompositorNodeDenoise'); d.use_hdr = True; o = nt.nodes.new('CompositorNodeComposite'); nt.links.new(i.outputs[0], d.inputs[0]); nt.links.new(d.outputs[0], o.inputs[0])
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
sc.render.resolution_x, sc.render.resolution_y = w, h; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'; sc.view_settings.view_transform = 'Raw'; sc.render.filepath = tmp; sc.render.engine = 'CYCLES'; sc.cycles.samples = 1
bpy.ops.render.render(write_still=True)
r = bpy.data.images.load(tmp, check_existing=False); r.colorspace_settings.name = 'Non-Color'; out = np.empty(w * h * 4, 'f4'); r.pixels.foreach_get(out); np.save(dst, out.reshape(h, w, 4)[..., :3].astype('f2')); print('DENOISED', src, float(a.mean()), float(out.reshape(h, w, 4)[..., :3].mean()))
import os; os.remove(tmp)
