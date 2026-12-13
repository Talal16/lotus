# ghost-mannequin body collider (z-up, front -y), size M
import numpy as np, trimesh, sys
from skimage import measure
from scipy.interpolate import PchipInterpolator
ARM=float(sys.argv[1]) if len(sys.argv)>1 else 50   # arm angle from vertical, degrees
OUT=sys.argv[2] if len(sys.argv)>2 else 'body.ply'
V=0.006
xs=np.arange(-0.62,0.62,V);ys=np.arange(-0.2,0.2,V);zs=np.arange(0.70,1.72,V)
X,Y,Z=np.meshgrid(xs,ys,zs,indexing='ij',sparse=True)
def P(pts): a=np.array(pts);f=PchipInterpolator(a[:,0],a[:,1]);return f(np.clip(Z,a[0,0],a[-1,0]))
rx=P([(0.7,.172),(0.9,.168),(1.05,.152),(1.2,.165),(1.3,.172),(1.38,.17),(1.44,.16)])
ry=np.where(Y<0,P([(0.7,.11),(0.9,.11),(1.05,.102),(1.2,.118),(1.3,.122),(1.38,.112),(1.44,.098)]),
               P([(0.7,.115),(0.9,.112),(1.05,.104),(1.2,.11),(1.3,.112),(1.38,.108),(1.44,.098)]))
p=2.4;ax=np.abs(X)/rx+1e-6;ay=np.abs(Y)/ry+1e-6;q=(ax**p+ay**p)**(1/p)
gx=q**(1-p)*ax**(p-1)/rx;gy=q**(1-p)*ay**(p-1)/ry;d=(q-1)/np.sqrt(gx*gx+gy*gy)
def smin(a,b,k):h=np.clip(.5+.5*(b-a)/k,0,1);return b*(1-h)+a*h-k*h*(1-h)
ztop=1.515-0.32*np.sqrt(X*X+0.0016)
d=-smin(-d,-(Z-ztop),0.03)
th=np.radians(ARM);dv=np.array([np.sin(th),0,-np.cos(th)])
for s in (1,-1):
    J=np.array([0.165*s,0.0,1.405])
    d=smin(d,np.sqrt((X-J[0])**2+(Y*1.05)**2+(Z-J[2])**2)-0.058,0.04)       # deltoid
    v=dv*np.array([s,1,1]);px,py,pz=X-J[0],Y-J[1],Z-J[2];u=np.clip(px*v[0]+py*v[1]+pz*v[2],0,0.52)
    r=0.050-0.018*u/0.52
    d=smin(d,np.sqrt((px-v[0]*u)**2+(py-v[1]*u)**2+(pz-v[2]*u)**2)-r,0.03)
d=smin(d,np.maximum(np.sqrt(X*X+((Y-0.01)*1.1)**2)-0.056,np.maximum(1.42-Z,Z-1.66)),0.025)  # neck
d=np.maximum(d,0.74-Z)
vv,f,_,_=measure.marching_cubes(d,0,spacing=(V,V,V));vv+=[xs[0],ys[0],zs[0]]
m=trimesh.Trimesh(vv,f);trimesh.smoothing.filter_taubin(m,iterations=10);m.export(OUT);print(len(m.faces))
