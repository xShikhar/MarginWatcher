"""Verify local input snapshots. Optionally download missing data after reviewing the source terms."""
import argparse
import hashlib
from pathlib import Path
from urllib.request import urlopen

OPEN='https://huggingface.co/datasets/ttchopper/openfundex/resolve/main/'
FLIAR='https://huggingface.co/datasets/HarshitKZ/'
INPUTS={
 'mw_train_clean.parquet':(OPEN+'train_clean.parquet','6621DB0A20448BAC0ABDB0E963D2C1535809E60B0EACBFEAA9AA05DEEC00F168'),
 'mw_validation_clean.parquet':(OPEN+'validation_clean.parquet','D074A97FC3E0F88A718EBA1F3D9F881846024500793F1CC422ADBBC1455453FF'),
 'mw_test_clean.parquet':(OPEN+'test_clean.parquet','987125E5E966D01E152D3841AE44BC70004DB0E6768B0CABC9A229C8AD889C69'),
 'mw_recent_clean.parquet':(OPEN+'recent_clean.parquet','3AC9C658E0227427077EA406D162E50C713C6017F0A348C2D71C3F550911F5F0'),
 'mw_quarters.parquet':(FLIAR+'india-quarterly-results-2019-2026/resolve/main/data/train.parquet','0801FFE842C5ECC442CA2B1B9D029A520267E85E9CD9895CC65F77CF214AC6B6'),
 'mw_us.parquet':(FLIAR+'us-quarterly-earnings-2019-2026/resolve/main/data/train.parquet','1B23F0F4110871EED02D03D936021817D98113BDB88BF14D8A66FE55D7615A2A')
}

def verify(folder,download):
    if download:folder.mkdir(parents=True,exist_ok=True)
    for name,(url,digest) in INPUTS.items():
        target=folder/name
        if not target.exists() and download:
            with urlopen(url,timeout=90) as response:
                content=response.read(100_000_000)
            if hashlib.sha256(content).hexdigest().upper()!=digest:
                raise ValueError('Input changed. Check the source revision before updating '+name)
            with target.open('xb') as file:file.write(content)
        with target.open('rb') as file:
            if hashlib.file_digest(file,'sha256').hexdigest().upper()!=digest:
                raise ValueError('Local snapshot differs for '+name)
        print('Verified',name)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('folder',type=Path)
    parser.add_argument('--download',action='store_true',help='Fetch missing public snapshots for noncommercial research')
    args=parser.parse_args()
    verify(args.folder,args.download)
