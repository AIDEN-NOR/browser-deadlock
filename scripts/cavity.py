"""Bake short-range occlusion in metres, independent of the street lighting."""
from math import cos, sin, sqrt
from mathutils.bvhtree import BVHTree

def bake(mesh):
    tree = BVHTree.FromPolygons([v.co for v in mesh.vertices],
                                [p.vertices[:] for p in mesh.polygons])
    samples = []
    for i in range(24):
        r = sqrt((i+.5)/24)
        angle = i*2.39996323
        samples.append((r*cos(angle),r*sin(angle),sqrt(1-r*r)))
    values = []
    for v in mesh.vertices:
        n = v.normal
        u = n.orthogonal().normalized()
        w = n.cross(u)
        origin = v.co + n*.001
        shadow = 0.
        for x,y,z in samples:
            distance = tree.ray_cast(origin,u*x+w*y+n*z,.072)[3]
            if distance is not None:
                shadow += (1-distance/.072)**2
        values.append(shadow/len(samples))
    layer = mesh.attributes.new('_CAVITY','FLOAT','POINT')
    layer.data.foreach_set('value',values)
    return values
