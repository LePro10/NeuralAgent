# The start page's landscape: one place at four hours and at first light, from Poly Haven's 16k panoramas of the Qwantani reservoir (CC0, photographs
# Greg Zaal, processing Jarod Guest): qwantani_noon, _sunset, _dusk_2, _moonrise. Same camera for all, one grade per hour.
# Run in a folder that holds the four .hdr files (16k); needs numpy, ffmpeg and cwebp:
#   python3 <repo>/scripts/site-landscape.py <repo>/apps/web/src/site/media [noon golden ...]     then: node scripts/site-place.mjs
import os, subprocess, sys
import numpy as np

def save(a,f):
    H,W=a.shape[:2]; subprocess.run(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-i','-',f],input=np.clip(a+.5,0,255).astype(np.uint8).tobytes())

W=16384; Y0=1500; HH=4200   # rows kept: elevation +57 .. -35 degrees
def loadhdr(s):
    b=subprocess.run(['ffmpeg','-v','error','-i',f'{s}.hdr','-vf',f'crop={W}:{HH}:0:{Y0}','-f','rawvideo','-pix_fmt','gbrpf32le','-'],capture_output=True)
    a=np.frombuffer(b.stdout,'<f4').reshape(3,HH,W)
    return np.stack([a[2],a[0],a[1]],-1).astype('f2')
def view(im,yaw,pitch,hfov,W2,H2,ss=1,band=300):
    out=np.zeros((H2,W2,3),'f4'); f=W2/2/np.tan(np.radians(hfov)/2); p=np.radians(pitch)
    for y0 in range(0,H2,band):
        x,y=np.meshgrid(np.arange(W2)-W2/2+.5,np.arange(y0,min(H2,y0+band))-H2/2+.5)
        Y=-y*np.cos(p)+f*np.sin(p); Z=f*np.cos(p)+y*np.sin(p)
        u=((np.arctan2(x,Z)+np.radians(yaw))/(2*np.pi)+.5)*W-.5; v=(.5-np.arctan2(Y,np.hypot(x,Z))/np.pi)*8192-.5-Y0
        u0=np.floor(u).astype(int); v0=np.floor(v).astype(int); a=(u-u0)[...,None].astype('f4'); b=(v-v0)[...,None].astype('f4')
        g=lambda i,j: im[np.clip(v0+j,0,HH-1),(u0+i)%W].astype('f4')
        out[y0:y0+band]=(g(0,0)*(1-a)+g(1,0)*a)*(1-b)+(g(0,1)*(1-a)+g(1,1)*a)*b
    return out

# s: file, k: grey at the median, wb, sat, con: contrast around grey, top: how far the zenith is darkened, hi: shoulder
G={
 'noon':  dict(s='qwantani_noon',     k=.25, wb=(.90,1.0,1.10), sat=1.28, con=1.15, top=.55, land=1.15),
 'golden':dict(s='qwantani_sunset',   k=.16, wb=(1.10,.95,.99), sat=1.12, con=1.12, top=.60, land=1.8),
 'blue':  dict(s='qwantani_dusk_2',   k=.105,wb=(.70,.94,1.42), sat=1.25, con=1.08, top=.50, land=2.4),
 'night': dict(s='qwantani_moonrise', k=.034,wb=(.66,.92,1.22), sat=.92, con=1.12, top=.62, land=1.0),
 'dawn':  dict(s='qwantani_dusk_2',   k=.082,wb=(.98,.90,1.20), sat=1.35, con=1.12, top=.72, land=1.7),   # first light, the end on a dark system
}
def blur(x,r):
    for ax in (0,1):
        c=np.cumsum(np.concatenate([np.zeros_like(np.take(x,[0],ax)),x],ax),ax,dtype='f8'); n=x.shape[ax]
        i=np.clip(np.arange(n)+r+1,0,n); j=np.clip(np.arange(n)-r,0,n)
        x=((np.take(c,i,ax)-np.take(c,j,ax))/(i-j).reshape([-1,1,1] if ax==0 else [1,-1,1])).astype('f4')
    return x
def smooth(a,b,x): t=np.clip((x-a)/(b-a),0,1); return t*t*(3-2*t)
def grade(n,scale=1):
    g=G[n]; v=np.load(f"v-{g['s']}.npy").astype('f4')
    v=np.nan_to_num(v,nan=6e4,posinf=6e4)
    if scale>1: v=v[::scale,::scale]
    H,W=v.shape[:2]
    v=v/np.median(v[:H//2].mean(-1))*g['k']*2
    y=np.linspace(0,1,H)[:,None,None]
    if n=='night':                                   # the stars of the photograph, drawn out of the sky's glow
        r=max(2,12//scale); star=np.maximum(v-blur(v,r)*1.12,0)*(1-smooth(.55,.62,y)); v=v+star*9
    if n=='golden': v=v/(1+np.maximum(v.max(-1,keepdims=True)-1.6*g['k'],0)*.85)   # the sky around the sun keeps its colour
    v=v*(1-g['top']*(1-smooth(0,.6,y)))             # the zenith, as a graduated filter
    v=v*(1+(g['land']-1)*smooth(.63,.68,y))          # the ground under the ridge
    v=v*np.array(g['wb'],'f4')
    L=(v @ np.array([.2126,.7152,.0722],'f4'))[...,None]
    v=np.maximum(L+(v-L)*g['sat'],0)
    v=.18*(v/.18)**g['con']
    a=2.51;b=.03;c=2.43;d=.59;e=.14; v=v*.72          # filmic shoulder (Narkowicz)
    v=np.clip(v*(a*v+b)/(v*(c*v+d)+e),0,1)
    if n=='golden':                                  # near the sun: apricot, not lemon (red runs into the end of the scale before green does)
        r=v[...,:1]; w=smooth(.30,.95,r); v=v*(1-w)+w*r*np.array([1,.66,.33],'f4')
    v=np.where(v<.0031308,v*12.92,1.055*v**(1/2.4)-.055)
    if n=='golden':                                  # the sun itself: warm, or it turns into a grey spot under the veil of the page
        raw=np.nan_to_num(np.load(f"v-{g['s']}.npy").astype('f4'),nan=6e4,posinf=6e4)
        raw=(raw[::scale,::scale] if scale>1 else raw).max(-1,keepdims=True)*(y<.62)
        w=smooth(np.log(150),np.log(6000),np.log(raw+1e-3)); v=v*(1-w)+np.array([1,.86,.56],'f4')*w
    return v*255

OFF={'qwantani_noon':0,'qwantani_sunset':67.8,'qwantani_dusk_2':72.9,'qwantani_moonrise':-96.8}   # each panorama begins elsewhere
if __name__=='__main__':
    rng=np.random.default_rng(1)
    for n,g in G.items():
        if sys.argv[2:] and n not in sys.argv[2:]: continue
        if not os.path.exists(f"v-{g['s']}.npy"): np.save(f"v-{g['s']}.npy",view(loadhdr(g['s']),-9+OFF[g['s']],9,78,3840,2400).astype('f2'))
        im=grade(n); im+=rng.normal(0,.9,im.shape[:2])[...,None]; save(im,f'full-{n}.png')
        for tail,q,size in [('',84,'-resize 2880 1800'),('-small',84,'-resize 1600 1000'),('-tall',82,'-crop 700 0 1180 2400 -resize 984 2000')]:
            subprocess.run(['cwebp','-quiet','-q',str(q),'-sharp_yuv','-m','6',*size.split(),f'full-{n}.png','-o',f'{sys.argv[1]}/hour-{n}{tail}.webp'],check=True)
        print(n,flush=True)
