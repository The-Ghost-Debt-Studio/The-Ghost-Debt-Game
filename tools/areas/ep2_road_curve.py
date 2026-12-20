"""Shared curving road centerline for Episode 2 Scene I (The Road to Wat Prey Sre).

Mirrors src/episodes/ep2/road/roadCurve.ts identically so the authored Blender terrain,
ground mask, buildings, power poles, puddles, undergrowth, far forest, and runtime haunts
all follow the exact same winding Cambodian rural road.

Runtime / Blender plan: x = east (+X), z = south (+Z, Blender Y).
"""
import math
import numpy as np

# Control knots (z, x, dx/dz) in ascending z order.
# Flat zero-slope tangents at Ta Saing's shophouse (z -3.5..2.5) and across the concrete
# bridge (z 37.2..43.2); gentle realistic S-curves everywhere else.
KNOTS = (
    (-156.0, 22.0, -0.10),
    (-122.0, 17.5, -0.15),
    (-72.0, 10.5, -0.15),
    (-36.0, 5.0, -0.15),
    (-11.0, 0.9, -0.13),
    (-3.5, 0.0, 0.00),
    (2.5, 0.0, 0.00),
    (19.0, -3.2, 0.00),
    (37.2, 0.0, 0.00),
    (43.2, 0.0, 0.00),
    (55.0, 2.1, 0.18),
    (68.0, 3.9, 0.04),
    (78.0, 3.0, -0.18),
    (90.0, -0.4, -0.28),
    (104.0, -4.4, -0.26),
    (134.0, -11.5, -0.20),
    (216.0, -24.0, -0.12),
)

_KZ = np.array([k[0] for k in KNOTS], dtype=np.float64)
_KX = np.array([k[1] for k in KNOTS], dtype=np.float64)
_KM = np.array([k[2] for k in KNOTS], dtype=np.float64)


def road_x(z):
    """Road centerline X at runtime Z (scalar float or numpy array)."""
    if np.ndim(z) == 0:
        zf = float(z)
        if zf <= _KZ[0]:
            return float(_KX[0] + _KM[0] * (zf - _KZ[0]))
        if zf >= _KZ[-1]:
            return float(_KX[-1] + _KM[-1] * (zf - _KZ[-1]))
        i = int(np.searchsorted(_KZ, zf, side="right")) - 1
        i = max(0, min(i, len(_KZ) - 2))
        h = _KZ[i + 1] - _KZ[i]
        t = (zf - _KZ[i]) / h
        t2 = t * t
        t3 = t2 * t
        h00 = 2.0 * t3 - 3.0 * t2 + 1.0
        h10 = t3 - 2.0 * t2 + t
        h01 = -2.0 * t3 + 3.0 * t2
        h11 = t3 - t2
        return float(h00 * _KX[i] + h10 * h * _KM[i] + h01 * _KX[i + 1] + h11 * h * _KM[i + 1])

    za = np.asarray(z, dtype=np.float64)
    idx = np.clip(np.searchsorted(_KZ, za, side="right") - 1, 0, len(_KZ) - 2)
    z0 = _KZ[idx]
    h = _KZ[idx + 1] - z0
    t = np.clip((za - z0) / h, 0.0, 1.0)
    t2 = t * t
    t3 = t2 * t
    val = ((2.0 * t3 - 3.0 * t2 + 1.0) * _KX[idx]
           + (t3 - 2.0 * t2 + t) * h * _KM[idx]
           + (-2.0 * t3 + 3.0 * t2) * _KX[idx + 1]
           + (t3 - t2) * h * _KM[idx + 1])
    val = np.where(za < _KZ[0], _KX[0] + _KM[0] * (za - _KZ[0]), val)
    val = np.where(za > _KZ[-1], _KX[-1] + _KM[-1] * (za - _KZ[-1]), val)
    return val


def road_slope(z):
    """Derivative dx/dz of the road centerline at runtime Z (scalar float or numpy array)."""
    if np.ndim(z) == 0:
        zf = float(z)
        if zf <= _KZ[0]:
            return float(_KM[0])
        if zf >= _KZ[-1]:
            return float(_KM[-1])
        i = int(np.searchsorted(_KZ, zf, side="right")) - 1
        i = max(0, min(i, len(_KZ) - 2))
        h = _KZ[i + 1] - _KZ[i]
        t = (zf - _KZ[i]) / h
        t2 = t * t
        dh00 = (6.0 * t2 - 6.0 * t) / h
        dh10 = 3.0 * t2 - 4.0 * t + 1.0
        dh01 = (-6.0 * t2 + 6.0 * t) / h
        dh11 = 3.0 * t2 - 2.0 * t
        return float(dh00 * _KX[i] + dh10 * _KM[i] + dh01 * _KX[i + 1] + dh11 * _KM[i + 1])

    za = np.asarray(z, dtype=np.float64)
    idx = np.clip(np.searchsorted(_KZ, za, side="right") - 1, 0, len(_KZ) - 2)
    z0 = _KZ[idx]
    h = _KZ[idx + 1] - z0
    t = np.clip((za - z0) / h, 0.0, 1.0)
    t2 = t * t
    val = (((6.0 * t2 - 6.0 * t) / h) * _KX[idx]
           + (3.0 * t2 - 4.0 * t + 1.0) * _KM[idx]
           + ((-6.0 * t2 + 6.0 * t) / h) * _KX[idx + 1]
           + (3.0 * t2 - 2.0 * t) * _KM[idx + 1])
    val = np.where(za < _KZ[0], _KM[0], val)
    val = np.where(za > _KZ[-1], _KM[-1], val)
    return val


def road_offset(x, z):
    """Signed perpendicular distance from the road centerline (positive east, negative west)."""
    dx = x - road_x(z)
    m = road_slope(z)
    return dx / np.sqrt(1.0 + m * m)


def road_yaw(z):
    """Rotation about Z (radians) aligning local +y with the road tangent (+z direction)
    and local +x with the outward east road normal."""
    return -math.atan(road_slope(float(z)))


def road_point(z, lateral):
    """World (x, z) point at centerline station `z` shifted perpendicularly by `lateral` metres
    (+east, -west) along the curve normal."""
    cx = road_x(float(z))
    m = road_slope(float(z))
    inv = 1.0 / math.hypot(1.0, m)
    # Unit tangent along +z is (m, 1) * inv; east normal (+x when m=0) is (1, -m) * inv.
    return cx + lateral * inv, float(z) - lateral * m * inv
