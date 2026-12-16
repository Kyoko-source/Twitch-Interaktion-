"""Downloads the two voices while the image is built and refuses anything that has changed."""
import hashlib
import os
import urllib.request

BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/58a8b9408e89ae616f72cdef2df05ebce43aa58d/de/de_DE"
FILES = {
    "thorsten.onnx": "fd270eb3d1ebf91d763f8a0f949b1b1bebdfefaea18c3aaf8577dd34536e064f",
    "thorsten.onnx.json": "e5bb7410dcbbcc0be6f4544f6bc66612b315ab5cb3099ec44bb46d860bc7cca9",
    "kerstin.onnx": "c56d70475fb99248a20e60dafbcd107475e60d7e01deec18ba65201d288d015d",
    "kerstin.onnx.json": "cf620f4fa16400f7e49d16b08fda3979d50f12d245870c0657e3b2e7ebf05081",
}
os.makedirs("/voices", exist_ok=True)
for name, checksum in FILES.items():
    voice = name.split(".")[0]
    data = urllib.request.urlopen(f"{BASE}/{voice}/medium/de_DE-{voice}-medium{name[len(voice):]}", timeout=300).read()
    if hashlib.sha256(data).hexdigest() != checksum:
        raise SystemExit(f"{name}: wrong checksum")
    with open(f"/voices/{name}", "wb") as file:
        file.write(data)
