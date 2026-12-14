#!/bin/bash
# Simulated garments (Blender cloth). Each fit takes ~4-12 min on CPU; they can run in parallel.
set -e; cd "$(dirname "$0")"; mkdir -p out
python make_tee.py regular    out/regular.glb    160 50 r
python make_tee.py oversize   out/oversize.glb   160 50 r
python make_tee.py slim       out/slim.glb       160 50 r
python make_tee.py crop       out/crop.glb       160 50 r
python make_garment.py longsleeve out/longsleeve.glb 170 35 r
python make_garment.py polo       out/polo.glb       160 50 r
python make_garment.py hoodie     out/hoodie.glb     180 35 r
