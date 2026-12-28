"""Build and independently replay the local release and its private research companion."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from tempfile import TemporaryDirectory
import sqlite3,shutil,subprocess,os,sys,json,hashlib
root=Path(__file__).resolve().parents[1]
out=Path(sys.argv[1]).resolve()
out.mkdir(parents=True,exist_ok=True)
prefix='MarginWatch-v4.3'
skip={'node_modules','var','preview','dist','.git','__pycache__','raw','.idea','.vscode'}
proof=json.loads((root/'server/evidence43.json').read_text())
with TemporaryDirectory(dir=root/'var') as temp:
    dest=Path(temp)
    t=dest/'app.zip'
    with ZipFile(t,'w',ZIP_DEFLATED,compresslevel=6) as z:
        for base,dirs,files in os.walk(root):
            dirs[:]=[x for x in dirs if x not in skip]
            for name in sorted(files):
                f=Path(base)/name
                if name.startswith(('.env','.upstox-analytics')) or f.suffix in ['.tsbuildinfo','.sqlite','.zip','.parquet','.pyc','.key','.pem','.log','.db']:continue
                z.write(f,Path('MarginWatch-Web')/f.relative_to(root))
    with ZipFile(t) as z:
        assert z.testzip() is None
        for f in ['src/Signals.tsx','server/rank43.mjs','server/factors.mjs','server/signal-agent.mjs','server/evidence43.json','research/test43.mjs','research/audit43.py','research/seal43.json','RELEASE-43.md','tests/release43.test.mjs','Dockerfile']:
            assert 'MarginWatch-Web/'+f in z.namelist()
        assert all('/var/' not in n and '/.env' not in n and '.upstox-analytics' not in n for n in z.namelist())
        print(len(z.namelist()),'sources and assets')
        z.extractall(dest)
    check=dest/'MarginWatch-Web'
    subprocess.run(['node','server/snapshot.mjs'],cwd=check,check=True)
    assert (check/'var/current').read_bytes()==(root/'var/current').read_bytes()
    inputs=dest/'inputs.zip'
    with ZipFile(inputs,'w',ZIP_DEFLATED,compresslevel=6) as pack:
        for name in ['research-v43-train','v43-unseen']:
            file=name+'.sqlite'
            db=sqlite3.connect((root/'var'/file).as_uri()+'?mode=ro',uri=True)
            clean=sqlite3.connect(dest/file)
            query="select report,meta,url,published,hash,revised,status,code,symbol,period from filings where status='ready'"
            clean.execute('CREATE TABLE filings(report TEXT,meta TEXT,url TEXT PRIMARY KEY,published TEXT,hash TEXT,revised INTEGER,status TEXT,code TEXT,symbol TEXT,period TEXT)')
            clean.executemany('INSERT INTO filings VALUES(?,?,?,?,?,?,?,?,?,?)',db.execute(query))
            clean.commit()
            clean.close()
            db.close()
            pack.write(dest/file,'var/'+file)
        db=sqlite3.connect((root/'var/sealed-signals43.sqlite').as_uri()+'?mode=ro',uri=True)
        tables={x[0] for x in db.execute("select name from sqlite_master where type='table'")}
        assert tables=={'ranges','signals','quotes','pink','tape','jobs','sectors'},tables
        db.close()
        for file in ['v43-split.json','sealed-signals43.sqlite']:
            pack.write(root/'var'/file,'var/'+file)
    with ZipFile(inputs) as pack:
        assert len(pack.namelist())==4 and pack.testzip() is None
        pack.extractall(check)
    subprocess.run(['node','research/test43.mjs'],cwd=check,check=True,stdout=subprocess.DEVNULL)
    subprocess.run([sys.executable,'-B','research/audit43.py'],cwd=check,check=True)
    for label in ['development','transfer']:
        file=label+'-43.csv'
        b=(check/'var'/file).read_bytes()
        assert b==(root/'var'/file).read_bytes()
        assert hashlib.sha256(b).hexdigest()==proof[label]['file']
        shutil.copyfile(root/'var'/file,out/(prefix+'-'+label+'.csv'))
    print('Both CSVs reproduced byte for byte. Source ZIP',t.stat().st_size,'audit inputs',inputs.stat().st_size)
    shutil.copyfile(t,out/(prefix+'.zip'))
    shutil.copyfile(inputs,out/(prefix+'-research-inputs.zip'))
    shutil.copyfile(root/'RELEASE-43.md',out/(prefix+'-guide.md'))
    shutil.copyfile(root/'server/evidence43.json',out/(prefix+'-evidence.json'))
