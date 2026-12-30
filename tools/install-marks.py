"""Install optional, private issuer icons. No watchlist is read or sent."""
import hashlib
import io
import json
import re
import struct
import subprocess
import sys
import urllib.request
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

REV = "399ada53c1434a650e88096a5fc2e6f9c9a586cf"
URL = "https://codeload.github.com/shareperks/indian-listed-company-logos/zip/" + REV
SHA = "4b043867917d40d549f445c225cb3b1d1155d3bcfb6058bcf8398e8d6897729d"
SAFE_TAGS = set("path svg stop linearGradient defs circle ellipse rect g mask radialGradient clipPath".split())
SAFE_ATTR = set("width height viewBox fill d id x1 y1 x2 y2 gradientUnits stop-color offset fill-opacity stop-opacity fill-rule cx cy r rx ry opacity maskUnits x y mask stroke stroke-width gradientTransform clip-rule transform clip-path".split())


def verify_icon(data):
    if len(data) > 100000 or b"<?" in data or b"<!DOCTYPE" in data.upper():
        return False
    root = ET.fromstring(data)
    if root.tag != "{http://www.w3.org/2000/svg}svg":
        return False
    for element in root.iter():
        if element.tag not in {"{http://www.w3.org/2000/svg}" + tag for tag in SAFE_TAGS}:
            return False
        for key, value in element.attrib.items():
            if key not in SAFE_ATTR or re.search(r"[:\\]", value):
                return False
            if "url" in value.lower() and not re.fullmatch(r"url\(#[\w.-]+\)", value):
                return False
    return True


def pack(raw):
    if hashlib.sha256(raw).hexdigest() != SHA:
        raise ValueError("Unexpected archive checksum. Existing marks were preserved.")
    index, body = {}, bytearray()
    root = f"indian-listed-company-logos-{REV}/"
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        rows = json.loads(archive.read(root + "data/logos.json"))["logos"]
        for row in sorted(rows, key=lambda x: x["exchange"] != "NSE"):
            isin = row["isin"] or ""
            if not re.fullmatch(r"IN[A-Z0-9]{9}[0-9]", isin) or isin in index:
                continue
            svg = archive.read(root + row["file"])
            if verify_icon(svg):
                index[isin] = [len(body), len(svg)]
                body.extend(svg)
    header = json.dumps(index, separators=(",", ":")).encode()
    print(len(index), "unique verified ISIN entries.", len(body), "bytes on local disk.")
    return struct.pack(">I", len(header)) + header + body


if __name__ == "__main__":
    if len(sys.argv) > 1:
        raw = Path(sys.argv[1]).read_bytes()
    else:
        with urllib.request.urlopen(URL, timeout=45) as request:
            raw = request.read(10000000)
    payload = pack(raw)
    # Only write the pack file in the existing local Compose volume.
    install = """
    const fs=require('node:fs'),crypto=require('node:crypto')
    if(process.env.MW_LOCAL_ONLY!=='1'||process.env.MW_STATE!=='/data'||process.env.MW_PUBLIC_ORIGIN)throw Error('Local service required')
    const content=fs.readFileSync(0)
    const path='/data/issuer-marks.pack',tmp=path+'.'+crypto.randomUUID()
    if(crypto.createHash('sha256').update(content).digest('hex')!==process.argv[1])throw Error('Incomplete transfer')
    fs.writeFileSync(tmp,content,{mode:0o600,flag:'wx'})
    fs.renameSync(tmp,path)
    """
    subprocess.run(["docker", "compose", "-p", "marginwatch-app", "exec", "-T", "marginwatch",
                    "node", "-e", install, hashlib.sha256(payload).hexdigest()],
                   input=payload, check=True)
    print("Installed locally. Refresh Terminal to see issuer marks.")
