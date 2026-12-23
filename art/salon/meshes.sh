#!/bin/sh
# Shrink exported meshes: weld, then store positions, normals and UVs as small integers.
# The runtime needs no decoder for this. Usage: meshes.sh <bake-folder> <out-folder> <group...>
# Needs @gltf-transform/cli 4 on PATH (npm i -g @gltf-transform/cli@4).
set -e; from=$1; to=$2; shift 2
for g in "$@"; do
  gltf-transform weld "$from/$g.glb" "/tmp/$g.w.glb" >/dev/null
  gltf-transform quantize "/tmp/$g.w.glb" "$to/$g.glb" --quantize-position 15 --quantize-normal 10 --quantize-texcoord 14 >/dev/null
  rm "/tmp/$g.w.glb"
done
