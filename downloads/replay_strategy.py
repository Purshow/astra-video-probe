"""Offline model for a video_read sequence. Run next to astra-reproduce.zip,
in the unzipped experiment kit or in the source directory. Requires numpy, Pillow.
The only measured input for the predictor is each uncompressed request length.
"""
from pathlib import Path
import json,csv,io,zipfile
from PIL import Image
import numpy as np

def blocks(a):
    """Pad bottom and right with zeros and return row-major 32 x 32 RGB cells."""
    h,w=a.shape[:2]
    a=np.pad(a,((0,-h%32),(0,-w%32),(0,0))).astype(np.float64)
    return a.reshape((h+31)//32,32,(w+31)//32,32,3).transpose(0,2,1,3,4).reshape(-1,1024,3)

def difference(a,b):
    x,y=blocks(a),blocks(b)
    u,v=x.mean(1),y.mean(1)
    x-=u[:,None,:]
    y-=v[:,None,:]
    c1,c2=(.01*255)**2,(.03*255)**2
    light=(2*u*v+c1)/(u*u+v*v+c1)
    contrast=(2*(x*y).mean(1)+c2)/((x*x).mean(1)+(y*y).mean(1)+c2)
    return 1-(light*contrast).mean(1)

def cost(k):
    """Only the part varying with the number of cells."""
    return 6*k//5

def compare(a,b,q=.05):
    if q<=0 or a.shape!=b.shape:
        return dict(gain=0,reason='disabled' if q<=0 else 'different_size')
    d=difference(a,b)
    n=len(d)
    mask=set(np.flatnonzero(d>q).tolist())
    kept=mask|{0,n-1}
    m=len(kept)
    return dict(n=n,m=m,mask=sorted(mask),kept=sorted(kept),extra=sorted(kept-mask),
                gain=cost(n)-cost(m),reason='pair' if m<n else 'full')

def plan(frames,q=.05):
    ops=[]
    i=saved=0
    while i<len(frames):
        b=i+1 if i+1<len(frames) else None
        op=compare(frames[i],frames[b],q) if b is not None else dict(gain=0,reason='last')
        take=2 if op['reason']=='pair' else 1
        saved+=op['gain']
        ops.append(dict(first=i+1,second=None if b is None else b+1,take=take,saved=saved,**op))
        i+=take
    return ops

ROOT=Path(__file__).resolve().parent
def read(name):
    for path in (ROOT/'retest'/name, ROOT/'astra-reproduce'/'retest'/name):
        if path.is_file():return path.read_bytes()
    with zipfile.ZipFile(ROOT/'astra-reproduce.zip') as z:
        return z.read(next(k for k in z.namelist() if k.endswith('retest/'+name)))

def replay():
    records={r['label']:r for r in csv.DictReader(io.StringIO(read('data/observations.csv').decode('utf-8-sig'))) if r['status']=='200'}
    result={'samples':{},'textures':{}}
    for row in json.loads(read('meta/heldout.json')):
        label=row['label']
        frames=[np.asarray(Image.open(io.BytesIO(read('frames/'+row['png_'+str(i)]))).convert('RGB'))
                for i in range(1,9) if row['png_'+str(i)]]
        baseline=int(records[label+'_off']['input_tokens'])
        steps=plan(frames,float(row['compression']))
        expected=baseline-steps[-1]['saved']
        actual=int(records[label+'_on']['input_tokens'])
        result['samples' if len(frames)==8 else 'textures'][label]=dict(
            steps=steps,baseline=baseline,predicted=expected,actual=actual)
        print(label, expected, actual, 'error',expected-actual)
        assert expected==actual==int(row['input_tokens']),label
    assert len(result['samples'])==12 and len(result['textures'])==8
    return result
if __name__=='__main__':
    output=ROOT/'data'/'steps.json' if (ROOT/'data').is_dir() else ROOT/'steps.json'
    output.write_text(json.dumps(replay(),indent=2)+'\n')
    print('Saved',output)
