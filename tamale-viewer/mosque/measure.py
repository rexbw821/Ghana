"""Measure the buildings of central Tamale -> measured.json (position fix, height, buildings the map misses).
Heights: Google Open Buildings 2.5D Temporal, 2023, CC BY 4.0. Only the pieces covering this area are fetched
(about 10 MB the first time) and kept in height-cache/. Needs numpy, scipy and pillow. Run: python measure.py"""
import json, math, struct, time, urllib.request as U, zlib
from pathlib import Path
import numpy as np
from scipy import ndimage as N
from PIL import Image, ImageDraw
HERE = Path(__file__).parent; D = HERE / "height-cache"; D.mkdir(exist_ok=True)
BUCKET = "https://storage.googleapis.com/open-buildings-temporal-data/v1/"
if not (D / "man.json").exists():
    (D / "man.json").write_bytes(U.urlopen(BUCKET + "manifests/0f_EPSG_32630_2023_06_30.json", timeout=180).read())
if not (D/'h.npz').exists():
    m=json.load(open(D/'man.json'))
    box=(737079-420,1040004-280,737079+330,1040004+700)
    hit=[]
    for t in m['tilesets']:
      for s in t['sources']:
        a=s['affineTransform'];w,h=s['dimensions']['width']*.5,s['dimensions']['height']*.5;x,y=a['translateX'],a['translateY']
        if x<box[2] and x+w>box[0] and y>box[1] and y-h<box[3]: hit.append((t['id'],s['uris'][0],x,y))
    base='https://storage.googleapis.com/open-buildings-temporal-data/v1/geotiffs/0'
    def rd(u,o,n):
      return U.urlopen(U.Request(u,headers={'Range':f'bytes={o}-{o+n-1}'}),timeout=90).read()
    for id,uri,x,y in hit:
      u=base+uri;b=rd(u,0,65536);E='<' if b[:2]==b'II' else '>';big=struct.unpack(E+'H',b[2:4])[0]==43
      off=struct.unpack(E+('Q' if big else 'I'),b[8:16] if big else b[4:8])[0]
      if off+4000>len(b): c=rd(u,off,4096);bo=off
      else: c,bo=b,0
      p=off-bo;n=struct.unpack(E+('Q' if big else 'H'),c[p:p+(8 if big else 2)])[0];p+=8 if big else 2;T={}
      for i in range(n):
        e=c[p:p+(20 if big else 12)];tag,ty=struct.unpack(E+'HH',e[:4]);cnt=struct.unpack(E+('Q' if big else 'I'),e[4:12] if big else e[4:8])[0];val=e[12:] if big else e[8:]
        T[tag]=(ty,cnt,val);p+=20 if big else 12
      sz={1:1,2:1,3:2,4:4,5:8,12:8,16:8,11:4,7:1};fm={1:'B',3:'H',4:'I',16:'Q',11:'f',12:'d'}
      def get(t):
        ty,cnt,v=T[t];L=sz[ty]*cnt
        if L>len(v): o=struct.unpack(E+('Q' if big else 'I'),v)[0];v=rd(u,o,L)
        return struct.unpack(E+str(cnt)+fm[ty],v[:L]) if ty in fm else v[:L]
    id,uri,X0,Y0=hit[0];u=base+uri
    off=get(324);cnt=get(325);per=49*49
    bx0,by0,bx1,by1=box
    c0,c1=int((bx0-X0)/256),int((bx1-X0)/256);r0,r1=int((Y0-by1)/256),int((Y0-by0)/256)
    from concurrent.futures import ThreadPoolExecutor as Pool
    want=[b*per+r*49+c for b in(1,2) for r in range(r0,r1+1) for c in range(c0,c1+1)]
    with Pool(6) as pool: got=dict(zip(want,pool.map(lambda i:rd(u,off[i],cnt[i]),want)))
    res={}
    for b in(1,2):
      A=np.zeros(((r1-r0+1)*512,(c1-c0+1)*512),'f4')
      for r in range(r0,r1+1):
        for c in range(c0,c1+1):
          i=b*per+r*49+c;raw=np.frombuffer(zlib.decompress(got[i]),'u1').reshape(512,2048)
          q=np.cumsum(raw,axis=1,dtype='u1').reshape(512,4,512)
          A[(r-r0)*512:(r-r0+1)*512,(c-c0)*512:(c-c0+1)*512]=np.ascontiguousarray(q.transpose(0,2,1)).view('>f4')[...,0]
      res[b]=A
    np.savez_compressed(D/'h.npz',h=res[1],p=res[2],x0=X0+c0*256,y0=Y0-r0*256)
A=json.load(open(HERE/'area.json'));Z=np.load(D/'h.npz');H,P,X0,Y0=Z['h'],Z['p'],float(Z['x0']),float(Z['y0'])
def utm(lat,lon,lon0=-3):
  a,f=6378137,1/298.257223563;e=f*(2-f);ep=e/(1-e);p=math.radians(lat);l=math.radians(lon-lon0)
  N=a/math.sqrt(1-e*math.sin(p)**2);T=math.tan(p)**2;C=ep*math.cos(p)**2;A=math.cos(p)*l
  M=a*((1-e/4-3*e*e/64-5*e**3/256)*p-(3*e/8+3*e*e/32+45*e**3/1024)*math.sin(2*p)+(15*e*e/256+45*e**3/1024)*math.sin(4*p)-(35*e**3/3072)*math.sin(6*p))
  k=.9996;return 500000+k*N*(A+(1-T+C)*A**3/6+(5-18*T+T*T+72*C-58*ep)*A**5/120),k*(M+N*math.tan(p)*(A*A/2+(5-T+9*C+4*C*C)*A**4/24+(61-58*T+T*T+600*C-330*ep)*A**6/720))
K=111320*math.cos(math.radians(9.4018));u0=utm(9.4018,-.8411);ux=utm(9.4018,-.8411+100/K);uz=utm(9.4018-100/111320,-.8411)
M=np.array([[ (ux[0]-u0[0])/100,(uz[0]-u0[0])/100],[(ux[1]-u0[1])/100,(uz[1]-u0[1])/100]])
def pix(x,z): e=u0[0]+M[0,0]*x+M[0,1]*z;n=u0[1]+M[1,0]*x+M[1,1]*z;return (e-X0)/.5-.5,(Y0-n)/.5-.5
def smp(G,x,z): c,r=pix(np.asarray(x),np.asarray(z));return N.map_coordinates(G,[r,c],order=1,mode='constant')
def pts(p,holes=(),step=1.0):
  p=np.array(p);x,z=np.meshgrid(np.arange(p[:,0].min(),p[:,0].max(),step)+step/2,np.arange(p[:,1].min(),p[:,1].max(),step)+step/2);x,z=x.ravel(),z.ravel()
  def ins(q):
    c=np.zeros(len(x),bool)
    for i in range(len(q)):
      (a,b),(e,f)=q[i-1],q[i]
      if b!=f: c^=((b>z)!=(f>z))&(x<(e-a)*(z-b)/(f-b)+a)
    return c
  k=ins(p)
  for h in holes:k&=~ins(np.array(h))
  return x[k],z[k]
def ring(p,o=2.0):
  out=[]
  s=sum(p[i-1][0]*p[i][1]-p[i][0]*p[i-1][1] for i in range(len(p)));g=1 if s>0 else -1
  for i in range(len(p)):
    a,b=np.array(p[i-1]),np.array(p[i]);L=math.hypot(*(b-a))
    if L<2:continue
    n=np.array([(b-a)[1],-(b-a)[0]])/L*g*o
    for t in np.arange(1,L,1.5): out.append(a+(b-a)*t/L+n)
  return np.array(out) if out else np.zeros((0,2))
B=[b for b in A['buildings'] if -380<b['p'][0][0]<290 and -660<b['p'][0][1]<250]
def at(G,x,z):
  c,r=pix(x,z);r=np.clip(np.rint(r).astype(int),0,G.shape[0]-1);c=np.clip(np.rint(c).astype(int),0,G.shape[1]-1);return G[r,c]
R=(-345,252,-628,215);C=lambda b:np.mean(b['p'],0)
B=[b for b in B if R[0]-30<C(b)[0]<R[1]+30 and R[2]-30<C(b)[1]<R[3]+30]
S=np.arange(-4,5);Q=[];W=[];cen=np.array([C(b) for b in B]);IN=[]
for b in B:
  x,z=pts(b['p'],b.get('h',[]),1.0);r=ring(b['p']);IN.append((x,z));q=np.zeros((9,9))
  if len(x)>8 and len(r)>4:
    dx,dz=np.meshgrid(S,S,indexing='ij');q=at(H,x[:,None,None]+dx,z[:,None,None]+dz).mean(0)-at(H,r[:,0][:,None,None]+dx,r[:,1][:,None,None]+dz).mean(0)
  Q.append(q);W.append(min(20,math.sqrt(max(1,len(x)))))
Q=np.array(Q);W=np.array(W);out={};pen=(S[:,None]**2+S[None,:]**2)*.012
for i,b in enumerate(B):
  d2=((cen-cen[i])**2).sum(1);w=W*np.exp(-d2/900)*.35;w[i]=W[i];q=(Q*w[:,None,None]).sum(0)/w.sum()-pen
  a,c=np.unravel_index(q.argmax(),q.shape);dx,dz=int(S[a]),int(S[c]);x,z=IN[i];e={'d':[dx,dz]}
  if len(x)>4:
    h=at(H,x+dx,z+dz);p=at(P,x+dx,z+dz);k=p>.35;e['cover']=round(float(k.mean()),2)
    if k.sum()>4:e['h']=round(float(np.percentile(h[k],70)),1);e['top']=round(float(np.percentile(h[k],95)),1)
  out[b['id']]=e
print('aligned',len(out),'buildings')
# what stands there that the map does not have
mask=np.zeros(H.shape,bool)
im=Image.new('1',(H.shape[1],H.shape[0]));g=ImageDraw.Draw(im)
for b in B:
  dx,dz=out[b['id']]['d'];q=[tuple(float(v) for v in pix(p[0]+dx,p[1]+dz)) for p in b['p']];g.polygon(q,fill=1)
cov=N.binary_dilation(np.array(im),iterations=3)
left=(P>.5)&(H>1.8)&~cov;left=N.binary_opening(left,structure=N.generate_binary_structure(2,1),iterations=4)
lab,n=N.label(left);ex=[];Mi=np.linalg.inv(M)
for i,s in enumerate(N.find_objects(lab),1):
  m=lab[s]==i;a=m.sum()*.25
  if a<40: continue
  r,c=np.nonzero(m);r=r+s[0].start;c=c+s[1].start;best=None
  for t in range(0,90,3):
    k,l=math.cos(math.radians(t)),math.sin(math.radians(t));u=c*k+r*l;v=-c*l+r*k;u0_,u1_,v0_,v1_=np.percentile(u,1),np.percentile(u,99),np.percentile(v,1),np.percentile(v,99);A2=(u1_-u0_)*(v1_-v0_)*.25
    if best is None or A2<best[0]:best=(A2,k,l,u0_,u1_,v0_,v1_)
  A2,k,l,a0,a1,b0,b1=best
  if a/A2<.68 or min(a1-a0,b1-b0)*.5<4: continue
  p=[]
  for u,v in((a0,b0),(a1,b0),(a1,b1),(a0,b1)):
    cc,rr=u*k-v*l,u*l+v*k;w=Mi@np.array([(cc+.5)*.5+X0-u0[0],Y0-(rr+.5)*.5-u0[1]]);p.append([round(float(w[0]),1),round(float(w[1]),1)])
  x,z=np.mean(p,0)
  if R[0]+6<x<R[1]-6 and R[2]+6<z<R[3]-6: ex.append({'p':p,'h':round(float(np.percentile(H[r,c],70)),1),'a':round(float(a))})
gone=[i for i,e in out.items() if e.get('cover',1)<.15]
json.dump({'b':out,'extra':ex},open(HERE/'measured.json','w'),separators=(',',':'))

print('added',len(ex),'missing buildings')
