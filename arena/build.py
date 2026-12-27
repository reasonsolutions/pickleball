"""Night Final arena kit -> ../arena.json (binary glTF as base64 in JSON, like crowd.json).
Run: /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P arena/build.py
Blender -Y is the game's +Z (towards the court). Each object is one instanced piece, coloured by vertex colour."""
import bpy, bmesh, base64, json, math, os, tempfile
from mathutils import Vector, Matrix

bpy.ops.wm.read_factory_settings(use_empty=True)
HERE = os.path.dirname(os.path.abspath(__file__))
MAT = bpy.data.materials.new('kit')

def tube(bm, a, b, r, n):
    a, b = Vector(a), Vector(b); d = b - a
    m = Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=n, radius1=r, radius2=r, depth=d.length, matrix=m)

def box(bm, c, s, rot=None):
    m = Matrix.Translation(c) @ (rot or Matrix()) @ Matrix.Diagonal((*s, 1))
    return bmesh.ops.create_cube(bm, size=1, matrix=m)['verts']

def finish(name, bm, col=(1, 1, 1), bevel=0, smooth=False):
    if bevel: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    me.materials.append(MAT)
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT')
    for d in ca.data: d.color = (*col, 1)
    ob = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(ob)
    return ob

# stadium seat: tipped pan and a curved back on a pedestal; pan top at 0.40 m, where the spectators sit
bm = bmesh.new()
box(bm, (0, 0, .375), (.44, .40, .05), Matrix.Rotation(math.radians(-4), 4, 'X'))
box(bm, (0, .06, .17), (.12, .14, .34))
rows = []
for z, y in ((.38, .19), (.62, .235), (.80, .27)):
    w = .22 if z < .7 else .19
    rows.append([bm.verts.new((x * w, y - .05 * x * x, z)) for x in (-1, -.5, 0, .5, 1)])
back = [bm.faces.new((rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i])) for j in range(2) for i in range(4)]
bmesh.ops.solidify(bm, geom=back, thickness=.03)
seat = finish('seat', bm)
for v, d in zip(seat.data.vertices, seat.data.color_attributes['Col'].data):  # shade falls off towards the floor
    k = .25 + .75 * min(1, max(0, v.co.z / .55)); d.color = (k, k, k, 1)

# box truss, 2 m along X, 0.4 m square, hung by its centre
bm = bmesh.new(); h = .2; N = 4
for y in (-h, h):
    for z in (-h, h): tube(bm, (-1, y, z), (1, y, z), .026, 6)
for i in range(N):
    x0, x1 = -1 + 2 * i / N, -1 + 2 * (i + 1) / N; s = 1 if i % 2 else -1
    for k in (-h, h):
        tube(bm, (x0, k, -h * s), (x1, k, h * s), .013, 4)
        tube(bm, (x0, -h * s, k), (x1, h * s, k), .013, 4)
finish('truss', bm, (.34, .36, .42), smooth=True)

# moving-head light: fixed yoke, aimed head, separate lens so it can glow
bm = bmesh.new()
box(bm, (0, 0, -.06), (.30, .22, .12)); [box(bm, (x, 0, -.25), (.03, .10, .30)) for x in (-.17, .17)]
finish('yoke', bm, (.05, .052, .06), bevel=.008)
bm = bmesh.new()
for z, r1, r2, d in ((.06, .10, .13, .14), (-.08, .13, .145, .14), (-.17, .145, .16, .05)):
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=r2, radius2=r1, depth=d, matrix=Matrix.Translation((0, 0, z)))
finish('head', bm, (.06, .062, .07))
bm = bmesh.new()
bmesh.ops.create_circle(bm, cap_ends=True, segments=16, radius=.135, matrix=Matrix.Translation((0, 0, -.2)) @ Matrix.Rotation(math.pi, 4, 'X'))
finish('lens', bm)

# scoreboard housing for an 8.5 x 2.2 m screen, with hanging rods
bm = bmesh.new(); W, H, B = 8.5, 2.2, .16
for z in (-1, 1): box(bm, (0, .12, z * (H + B) / 2), (W + 2 * B, .4, B))
for x in (-1, 1): box(bm, (x * (W + B) / 2, .12, 0), (B, .4, H))
box(bm, (0, .3, 0), (W, .05, H))
bmesh.ops.bevel(bm, geom=list(bm.edges), offset=.025, segments=2, affect='EDGES', clamp_overlap=True)
for x in (-3, 3): tube(bm, (x, .12, H / 2 + B), (x, .12, H / 2 + 3), .03, 6)
finish('frame', bm, (.07, .075, .09))

tmp = os.path.join(tempfile.mkdtemp(), 'arena.glb')
bpy.ops.export_scene.gltf(filepath=tmp, export_format='GLB', export_yup=True, export_vertex_color='ACTIVE', export_animations=False)
glb = open(tmp, 'rb').read()
json.dump({'glb': base64.b64encode(glb).decode()}, open(os.path.join(HERE, '..', 'arena.json'), 'w'))
for o in bpy.context.scene.objects:
    o.data.calc_loop_triangles(); print('KIT', o.name, len(o.data.loop_triangles), 'tris', [round(x, 2) for x in o.dimensions])
print('KIT bytes', len(glb))
