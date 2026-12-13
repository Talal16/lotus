import numpy as np, trimesh, scipy.sparse as sp
def taubin(V,F,it=20,lam=0.5,mu=-0.53,fix=None):
    n=len(V); e=np.vstack([F[:,[0,1]],F[:,[1,2]],F[:,[2,0]]]); e=np.vstack([e,e[:,::-1]])
    A=sp.coo_matrix((np.ones(len(e)),(e[:,0],e[:,1])),shape=(n,n)).tocsr(); A.data[:]=1
    deg=np.asarray(A.sum(1)).ravel(); W=sp.diags(1/np.maximum(deg,1))@A
    V=V.copy(); free=np.ones(n,bool) if fix is None else ~fix
    for i in range(it):
        for f in (lam,mu):
            L=W@V-V; V[free]+=f*L[free]
    return V
def boundary(F,n):
    m=trimesh.Trimesh(np.zeros((n,3)),F,process=False)
    eg=trimesh.grouping.group_rows(m.edges_sorted,require_count=1)
    b=np.zeros(n,bool); b[m.edges_sorted[eg].ravel()]=True; return b
if __name__=='__main__':
    import sys
    m=trimesh.load(sys.argv[1],process=False); V,F=np.asarray(m.vertices),np.asarray(m.faces)
    b=boundary(F,len(V))
    V=taubin(V,F,int(sys.argv[3]) if len(sys.argv)>3 else 20,fix=b)
    V[b]=taubin(V,F,6)[b]   # light smoothing on rims too
    trimesh.Trimesh(V,F,process=False).export(sys.argv[2])
