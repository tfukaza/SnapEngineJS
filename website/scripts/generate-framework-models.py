"""Build editable, untextured logo sculptures and their self-contained glTF exports.

Run in an isolated Blender background process. Blender XY is the logo plane;
final roots rotate it to XZ, facing -Y, which glTF exports facing +Z with +Y up.
"""
import bpy
import math
import tempfile
import xml.etree.ElementTree as ET
from pathlib import Path
from mathutils import Vector, Matrix

root = Path(__file__).resolve().parents[1]
source = root / 'artwork/framework-models'
output = root / 'static/models/framework'
source.mkdir(parents=True, exist_ok=True)
output.mkdir(parents=True, exist_ok=True)
bpy.context.preferences.filepaths.save_version = 0


def material(name, gray):
    """Create a neutral matte material whose shading survives glTF export."""
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (gray, gray, gray, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value = (gray, gray, gray, 1)
    shader.inputs['Roughness'].default_value = 0.72
    return mat


def reset():
    """Reset only this isolated authoring process between model exports."""
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for mat in list(bpy.data.materials):
        bpy.data.materials.remove(mat)


def svg_paths(path, indices):
    """Import selected authored paths, preserving SVG holes and original artwork."""
    tree = ET.parse(path)
    paths = tree.findall('.//{http://www.w3.org/2000/svg}path')
    objects = []
    for index in indices:
        svg = ET.Element('svg', xmlns='http://www.w3.org/2000/svg', viewBox=tree.getroot().get('viewBox'), width=tree.getroot().get('width', '260'), height=tree.getroot().get('height', '260'))
        ET.SubElement(svg, 'path', d=paths[index].get('d'), fill='#000000')
        with tempfile.NamedTemporaryFile(suffix='.svg') as temp:
            ET.ElementTree(svg).write(temp.name)
            before = set(bpy.data.objects)
            bpy.ops.import_curve.svg(filepath=temp.name)
            objects.extend(obj for obj in bpy.data.objects if obj not in before)
    return objects


def apply_mesh(obj):
    """Convert evaluated curves and modifiers to the actual exported mesh."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    return bpy.context.object


def finish(name):
    """Normalize bounds, preserve named parts, and save source and delivered geometry."""
    objects = [obj for obj in bpy.context.scene.objects if obj.type in {'MESH', 'CURVE', 'FONT'}]
    meshes = [apply_mesh(obj) for obj in objects]
    points = [obj.matrix_world @ Vector(corner) for obj in meshes for corner in obj.bound_box]
    low = Vector(tuple(min(p[axis] for p in points) for axis in range(3)))
    high = Vector(tuple(max(p[axis] for p in points) for axis in range(3)))
    center = (low + high) / 2
    scale = 2 / max(high.x - low.x, high.y - low.y)
    rotation = Matrix.Rotation(math.pi / 2, 4, 'X')
    transform = rotation @ Matrix.Scale(scale, 4) @ Matrix.Translation(-center)
    parent = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(parent)
    parent['logoId'] = name
    for obj in meshes:
        obj.data.transform(transform @ obj.matrix_world)
        obj.matrix_world = Matrix.Identity(4)
        obj.parent = parent
        obj['partId'] = obj.name
        for polygon in obj.data.polygons:
            polygon.use_smooth = True
        triangulate = obj.modifiers.new('Export triangles', 'TRIANGULATE')
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=triangulate.name)
    bpy.context.scene.unit_settings.system = 'METRIC'
    bpy.ops.wm.save_as_mainfile(filepath=str(source / f'{name}.blend'))
    bpy.ops.object.select_all(action='DESELECT')
    parent.select_set(True)
    for obj in meshes:
        obj.select_set(True)
    bpy.ops.export_scene.gltf(filepath=str(output / f'{name}.glb'), export_format='GLB', use_selection=True, export_animations=False, export_extras=True, export_texcoords=False, export_normals=True, export_cameras=False, export_lights=False)


def typescript():
    """Make a substantial tile with raised TS letter meshes from the original SVG."""
    reset()
    dark = material('Tile graphite', 0.18)
    light = material('Raised lettering', 0.7)
    # The blue SVG path contains the tile boundary followed by the two letter outlines.
    curve = svg_paths(root / 'static/typescript.svg', [1])[0]
    bpy.context.view_layer.update()
    points = [curve.matrix_world @ Vector(corner) for corner in curve.bound_box]
    low = Vector(tuple(min(p[a] for p in points) for a in range(3)))
    high = Vector(tuple(max(p[a] for p in points) for a in range(3)))
    assert len(curve.data.splines) == 3, 'Expected tile, T, and S outlines'
    curve.data.splines.remove(curve.data.splines[0])
    curve.name = 'TS raised lettering'
    curve.data.resolution_u = 3
    curve.data.extrude = 0.0012
    curve.data.bevel_depth = 0.0003
    curve.data.bevel_resolution = 2
    curve.location.z = 0.008
    curve.data.materials.clear()
    curve.data.materials.append(light)
    bpy.ops.mesh.primitive_cube_add(size=1, location=((low.x+high.x)/2, (low.y+high.y)/2, 0))
    tile = bpy.context.object
    tile.name = 'TS beveled tile'
    tile.dimensions = (high.x-low.x, high.y-low.y, 0.014)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    tile.data.materials.append(dark)
    bevel = tile.modifiers.new('Soft tile edge', 'BEVEL')
    bevel.width = 0.0015
    bevel.segments = 3
    finish('typescript')


def react():
    """Build shallow tilted orbital tubes around a spherical nucleus."""
    reset()
    mat = material('Atom ceramic', 0.4)
    for index in range(3):
        curve = bpy.data.curves.new(f'Orbit {index+1}', 'CURVE')
        curve.dimensions = '3D'
        curve.bevel_depth = 0.052
        curve.bevel_resolution = 2
        curve.resolution_u = 1
        spline = curve.splines.new('POLY')
        spline.points.add(63)
        transform = Matrix.Rotation(index*math.pi/3, 4, 'Z') @ Matrix.Rotation(math.radians((-15, 15, 0)[index]), 4, 'X')
        for point, step in zip(spline.points, range(64)):
            angle = step * math.tau / 64
            p = transform @ Vector((math.cos(angle), 0.37*math.sin(angle), 0))
            point.co = (*p, 1)
        spline.use_cyclic_u = True
        obj = bpy.data.objects.new(f'Orbital tube {index+1}', curve)
        bpy.context.collection.objects.link(obj)
        curve.materials.append(mat)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=12, radius=0.19)
    bpy.context.object.name = 'Atom nucleus'
    bpy.context.object.data.materials.append(mat)
    finish('react')


def svelte():
    """Extrude the original ribbon silhouette and cut its white openings through the volume."""
    reset()
    mat = material('Ribbon ceramic', 0.38)
    objects = svg_paths(root / 'static/icon/svelte.svg', [0, 1])
    for obj in objects:
        obj.data.resolution_u = 3
        obj.data.extrude = 0.004
    outer, cutter = [apply_mesh(obj) for obj in objects]
    outer.name = 'Svelte sculptural ribbon'
    cutter.scale.z = 5
    bpy.context.view_layer.objects.active = outer
    boolean = outer.modifiers.new('Open ribbon channels', 'BOOLEAN')
    boolean.operation = 'DIFFERENCE'
    boolean.object = cutter
    bpy.ops.object.modifier_apply(modifier=boolean.name)
    bpy.data.objects.remove(cutter, do_unlink=True)
    outer.data.materials.clear()
    outer.data.materials.append(mat)
    bevel = outer.modifiers.new('Rounded ribbon edge', 'BEVEL')
    bevel.width = 0.00065
    bevel.segments = 2
    finish('svelte')


typescript()
react()
svelte()
print('MODEL_BYTES', sum(p.stat().st_size for p in output.glob('*.glb')))
