#!/usr/bin/env python3
"""Baja texturas, cielos y modelos CC0 de Poly Haven a assets/ y empaqueta los modelos en GLB."""
import json, pathlib, subprocess, sys, urllib.request, shutil, tempfile
BASE = pathlib.Path(__file__).resolve().parent; A = BASE / "assets"; A.mkdir(exist_ok=True)
CLI = sys.argv[1] if len(sys.argv) > 1 else "gltf-transform"
TEX = dict(wood="wood_floor", walnut="rosewood_veneer1", tile="large_floor_tiles_02", marble="marble_01", stone="white_sandstone_blocks_02",
           plaster="white_plaster_02", concrete="concrete_floor_02", asphalt="asphalt_02", deck="wood_floor_deck", fabric="fabric_pattern_07")
HDRI = dict(day="kloofendal_48d_partly_cloudy_puresky", night="satara_night")
MODELS = ["sofa_02", "sofa_03", "modern_arm_chair_01", "modern_coffee_table_01", "dining_chair_02", "dining_table", "bar_chair_round_01",
          "potted_plant_01", "potted_plant_02", "potted_plant_04", "metal_office_desk", "modern_wooden_cabinet", "mid_century_lounge_chair"]
def get(url, dest=None):
    data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "house-viewer"}), timeout=120).read()
    if dest: dest.parent.mkdir(parents=True, exist_ok=True); dest.write_bytes(data)
    return data
files = lambda n: json.loads(get(f"https://api.polyhaven.com/files/{n}"))
for k, n in TEX.items():
    f = files(n)
    for suf, key in (("diff", "Diffuse"), ("nor", "nor_gl"), ("rough", "Rough")):
        if key in f: get(f[key]["1k"]["jpg"]["url"], A / f"{k}_{suf}.jpg")
    print("textura", k)
for k, n in HDRI.items():
    get(files(n)["hdri"]["1k"]["hdr"]["url"], A / f"{k}.hdr"); print("cielo", k)
for n in MODELS:
    g = files(n)["gltf"]["1k"]["gltf"]
    with tempfile.TemporaryDirectory() as t:
        t = pathlib.Path(t); get(g["url"], t / "m.gltf")
        for rel, inc in g["include"].items():
            p = (t / rel).resolve(); assert p.is_relative_to(t.resolve()); get(inc["url"], p)
        subprocess.run([CLI, "optimize", str(t / "m.gltf"), str(A / f"{n}.glb"), "--compress", "false", "--texture-size", "512",
                        "--texture-compress", "auto", "--simplify", "false"], check=True, capture_output=True)
    print("modelo", n)
