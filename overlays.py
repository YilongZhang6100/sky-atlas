"""Tile Milky Way contours in the two J2000 equatorial hemispheres."""
import numpy as np
from shapely import Polygon, Point, box, get_parts


def milky_way(features, hemisphere=1):
    # Neither celestial pole is inside the band, preserving ring parity.
    horizon = Point(0, 0).buffer(1, quad_segs=180)
    edges = np.linspace(-1, 1, 9)
    tiles = [box(x, y, x + .25, y + .25) for x in edges[:-1] for y in edges[:-1]]
    levels = []
    for feature in features:
        mask = Polygon()
        for rings in feature['geometry']['coordinates']:
            for ring in rings:
                ra, dec = np.deg2rad(np.asarray(ring).T)
                radius = np.tan((np.pi/2 - hemisphere * dec) / 2)
                xy = np.c_[radius*np.cos(ra), radius*np.sin(ra)]
                mask = mask.symmetric_difference(Polygon(xy).buffer(0))
        visible = mask.intersection(horizon).simplify(.00045, preserve_topology=True)
        level = []
        for tile in tiles:
            # Small patches remain local on screen even when the user faces
            # the horizon and the antipode of the view approaches the band.
            for patch in get_parts(visible.intersection(tile)):
                if patch.geom_type != 'Polygon' or patch.is_empty:
                    continue
                for ring in [patch.exterior, *patch.interiors]:
                    x, y = np.asarray(ring.segmentize(.017).coords).T
                    r2 = x*x + y*y
                    vec = np.c_[2*x, 2*y, hemisphere*np.maximum(0, 1-r2)] / (1+r2)[:, None]
                    level.append(vec[:-1].round(6).tolist())
        levels.append(level)
    return levels
