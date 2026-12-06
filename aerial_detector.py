"""Experimental ONNX runtime pass; metadata is sourced from the published model card."""
from functools import lru_cache
import hashlib
from pathlib import Path
import numpy as np
import onnxruntime as ort
from PIL import Image
from detector import Detection, deduplicate

SIZE=960
THRESHOLD=.36
CLASSES={3:'car',4:'van',5:'truck',8:'bus'}
MODEL_PATH=Path(__file__).resolve().parent/'weights'/'skycount-rtdetrv4s-960.onnx'
SHA256='541c094d6dc44eed951f6aaf7b340adf9d98ce0ac4759e89f64bd33c0d030408'

@lru_cache(maxsize=1)
def session():
    with MODEL_PATH.open('rb') as f:
        if hashlib.file_digest(f,'sha256').hexdigest()!=SHA256:
            raise ValueError('Unexpected aerial model checksum.')
    opt=ort.SessionOptions()
    opt.intra_op_num_threads=3
    opt.inter_op_num_threads=1
    return ort.InferenceSession(str(MODEL_PATH),sess_options=opt,providers=['CPUExecutionProvider'])

def cars_and_vehicles(image):
    resized=image.resize((SIZE,SIZE),Image.Resampling.BILINEAR)
    x=np.ascontiguousarray(np.asarray(resized,dtype=np.float32).transpose(2,0,1)[None]/255.)
    labels,boxes,scores=session().run(None,{'image':x})
    found=[]
    for label,box,confidence in zip(labels[0],boxes[0],scores[0]):
        if confidence<THRESHOLD:
            continue
        x1,y1,x2,y2=(float(t) for t in np.clip(box/SIZE,0,1))
        if x1<x2 and y1<y2:
            found.append(Detection((x1,y1,x2,y2),float(confidence),CLASSES.get(label,'other')))
    return [d for d in deduplicate(found,.45) if d.label!='other']

def top_down_cars(image):
    """Frozen Potsdam calibration: 960 px tiles, 240 px overlap and 90° test-time rotation."""
    from itertools import product
    from detector import tile_starts
    w,h=image.size
    tile=960
    starts=[tile_starts(k,tile,240) for k in (w,h)]
    edges=[[0,*[(a+tile+b)/2 for a,b in zip(s,s[1:])],n] for s,n in zip(starts,(w,h))]
    candidates=[]
    for (i,x),(j,y) in product(enumerate(starts[0]),enumerate(starts[1])):
        crop=image.crop((x,y,min(x+tile,w),min(y+tile,h)))
        tw,th=crop.size
        for rotated in (False,True):
            view=crop.transpose(Image.Transpose.ROTATE_90) if rotated else crop
            view=view.resize((SIZE,SIZE),Image.Resampling.BILINEAR)
            inp=np.ascontiguousarray(np.asarray(view,dtype=np.float32).transpose(2,0,1)[None]/255.)
            labels,boxes,scores=session().run(None,{'image':inp})
            for label,box,confidence in zip(labels[0],boxes[0],scores[0]):
                if confidence<.42:
                    continue
                l,t,r,b=(float(u) for u in np.clip(box/SIZE,0,1))
                if rotated:
                    l,t,r,b=1-b,l,1-t,r
                if not (l<r and t<b):
                    continue
                cx=x+(l+r)*tw/2
                cy=y+(t+b)*th/2
                if edges[0][i]<=cx<edges[0][i+1] and edges[1][j]<=cy<edges[1][j+1]:
                    candidates.append(Detection(
                        ((x+l*tw)/w,(y+t*th)/h,(x+r*tw)/w,(y+b*th)/h),
                        float(confidence),'car' if label==3 else 'other'))
    return [d for d in deduplicate(candidates,.40) if d.label=='car'],len(starts[0])*len(starts[1])
