"""Look-development renders from the player's chair: blender -b room.blend -P art/salon/stage.py -- <out.png> <view> [samples] [threads]"""
import sys
import bpy
from mathutils import Vector
VIEWS = {'front': ((0, -1.32, 1.2), (0, 1.2, .98), 20), 'left': ((0, -1.32, 1.2), (-3.4, .6, 1.25), 22), 'right': ((0, -1.32, 1.2), (3.4, .3, 1.25), 22), 'rear': ((0, 2.6, 1.6), (0, -3.6, 1.3), 18), 'over': ((-3.9, -3.3, 2.7), (1.2, 1.2, .6), 18), 'down': ((0, -1.32, 1.2), (0, -.2, .6), 24)}
def render(path, view='front', samples=40, size=(960, 540)):
    sc = bpy.context.scene; pos, aim, lens = VIEWS[view]
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam; cam.location = pos; cam.data.lens = lens; cam.data.clip_start = .02
    cam.rotation_euler = (Vector(aim) - Vector(pos)).to_track_quat('-Z', 'Y').to_euler()
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0, 0, 0, 1)
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 5; sc.cycles.sample_clamp_indirect = 4
    sc.render.resolution_x, sc.render.resolution_y = size; sc.view_settings.view_transform = 'AgX'; sc.view_settings.look = 'AgX - Medium High Contrast'; sc.render.filepath = path
    bpy.ops.render.render(write_still=True)

if __name__ == '__main__' and '--' in sys.argv:
    # One process, scene kept in memory: <folder> <view,view,...> [samples] [width]
    a = sys.argv[sys.argv.index('--') + 1:]; bpy.context.scene.render.use_persistent_data = True; w = int(a[3]) if len(a) > 3 else 640
    for v in a[1].split(','): render(f'{a[0]}/r_{v}.png', v, int(a[2]) if len(a) > 2 else 16, (w, w * 9 // 16))
