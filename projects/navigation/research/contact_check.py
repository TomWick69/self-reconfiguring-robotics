"""Offline MuJoCo tracking test for a solved Morph Lab SI frame export."""
import argparse
import json
from pathlib import Path
import subprocess

import mujoco as mj
import numpy as np


def run(path, backlash, stiffness, torque, radius):
    sampler = Path(__file__).with_name('contact-samples.js')
    data = json.loads(subprocess.check_output(['node', sampler, path]))
    p, terrain = data['p'], data['map']
    targets = np.asarray(data['samples'])
    dt = data['dt']
    pitch, m = p['pitch'], p['mass']
    n = targets.shape[1]
    size = pitch * .46
    # A free body can lift, yaw and tip. Translational force acts at the
    # bottom of each module. Tangential floor drag approximates rolling.
    geoms = ['<geom type="plane" size="0 0 .1" name="floor"/>']
    for i, wall in enumerate(terrain['walls']):
        if wall:
            x, y = i % terrain['W'], i // terrain['W']
            geoms.append(f'<geom type="box" name="wall{i}" pos="{x*pitch} {y*pitch} {pitch/2}" '
                         f'size="{pitch/2} {pitch/2} {pitch/2}"/>')
    for i, (x, y) in enumerate(targets[0]):
        geoms.append(f'<body name="unit{i}" pos="{x} {y} {size}"><freejoint/>'
                     f'<geom type="box" size="{size} {size} {size}" mass="{m}"/></body>')
    xml = (f'<mujoco><option timestep="{dt/5}" integrator="implicitfast"/>'
           f'<default><geom friction="{p["rolling"]} .001 .0001" solref=".005 1"/></default>'
           '<worldbody>' + ''.join(geoms) + '</worldbody></mujoco>')
    model = mj.MjModel.from_xml_string(xml)
    state = mj.MjData(model)
    mj.mj_forward(model, state)
    limit = min(p['force'], m * 9.81 * p['grip'], torque / radius)
    damp = 2 * np.sqrt(stiffness * m)
    peak = tilt = compression = clipped = wall_hits = 0
    for a, b in zip(targets, targets[1:]):
        velocity = (b-a)/dt
        for j in range(5):
            error = a + (b-a)*j/5 - state.xpos[1:, :2]
            gap = np.maximum(0, np.abs(error)-backlash) * np.sign(error)
            need = stiffness*gap + damp*(velocity-state.qvel.reshape(n, 6)[:, :2])
            norm = np.linalg.norm(need, axis=1)
            clipped += int(np.count_nonzero(norm > limit))
            force = need * np.minimum(1., limit/np.maximum(1e-9, norm))[:, None]
            state.xfrc_applied[1:, :2] = force
            state.xfrc_applied[1:, 3] = size * force[:, 1]
            state.xfrc_applied[1:, 4] = -size * force[:, 0]
            mj.mj_step(model, state)
            peak = max(peak, float(np.linalg.norm(error, axis=1).max()))
            tilt = max(tilt, float(np.arccos(np.clip(state.xmat[1:, 8].min(), -1, 1))))
            for contact in state.contact:
                compression = max(compression, -contact.dist)
                if any(0 < g < model.ngeom-n for g in contact.geom):
                    wall_hits += 1
    final = np.linalg.norm(targets[-1]-state.xpos[1:, :2],axis=1)
    return dict(modules=n, seconds=round(state.time,3), force_limit_N=limit,
                peak_lag_mm=peak*1000, end_lag_mm=float(final.max())*1000,
                max_tilt_deg=float(np.degrees(tilt)), contact_overlap_mm=compression*1000,
                wall_contact_samples=wall_hits, saturated_module_steps=clipped,
                within_clearance=bool(peak <= pitch*.04 and not wall_hits))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mission', type=Path)
    parser.add_argument('--backlash', type=float, default=.0005, help='servo deadband in m')
    parser.add_argument('--stiffness', type=float, default=350., help='tracking gain in N/m')
    parser.add_argument('--torque', type=float, default=.02, help='per motor, N m')
    parser.add_argument('--radius', type=float, default=.025, help='wheel radius in m')
    args = parser.parse_args()
    if min(args.stiffness, args.torque, args.radius) <= 0 or args.backlash < 0:
        parser.error('Positive gains, torque and radius and nonnegative backlash required')
    print(json.dumps(run(args.mission,args.backlash,args.stiffness,args.torque,args.radius),indent=2))
