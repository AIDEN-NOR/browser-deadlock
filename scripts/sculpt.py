"""Dense tailoring profiles for the close hero meshes, in metres."""
from math import sin,cos,pi

def trouser(rows,side):
    rings=[]
    for j,(x,y,z,w,d) in enumerate(rows):
        if j:
            X,Y,Z,W,D=rows[j-1]
            if y-Y>.06:
                for t in (.25,.5,.75):
                    belly=.009*sin(pi*t)
                    rings.append((X+t*(x-X),Y+t*(y-Y),Z+t*(z-Z)+belly,W+t*(w-W)+belly*.45,D+t*(d-D)+belly))
        rings.append((x,y,z,w,d))
    def point(row,a):
        x,y,z,w,d=row
        crease=max(0,1-abs(y-.605)/.17)
        ridge=.005*cos(4*a+11*y)+crease*.008*sin(72*y+side*2*cos(a))
        return x+(w+ridge)*cos(a), y+crease*.014*side*cos(a),z-(d+ridge)*sin(a)
    return [[point(row,i*pi/18) for i in range(36)] for row in rings]

def sleeve(a,b,r,tip,u,v):
    # Oblique compression folds taper away from the elbow and cuffs.
    def point(t,angle):
        bulge=.125*sin(pi*t)
        fold=.064*sin(31*t+1.6*cos(angle))*sin(pi*t)**2
        radius=(r+(tip-r)*t)*(1+bulge+fold)
        return a.lerp(b,t)+radius*(u*cos(angle)+v*sin(angle))
    return [[point(i/18,j*pi/14) for j in range(28)] for i in range(19)]
