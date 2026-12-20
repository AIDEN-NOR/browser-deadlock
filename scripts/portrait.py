"""Continuous facial surface in game space, with the eye line as the origin."""
from math import sin, cos, pi, exp

def portrait(sulfur, ringstack, oval, pipe):
    eye = 1.861 if sulfur else 1.738
    hair = 13 if sulfur else 3
    jaw = .89 if sulfur else 1.
    # Chin to crown. Dense samples around the eyes and mouth, sparse at the scalp.
    rows=[]
    for h,w,d in [(-132,19,126),(-126,42,137),(-114,64,142),(-101,78,139),
                  (-88,86,142),(-79,91,144),(-72,94,146),(-65,98,145),
                  (-57,101,145),(-50,104,144),(-44,106,144),(-38,108,144),
                  (-31,111,144),(-21,114,144),(-12,115,143),(-5,116,142),
                  (1,116,141),(9,116,142),(17,116,143),(25,116,144),
                  (33,116,143),(51,118,141),(77,116,135),(106,107,117),
                  (131,85,91),(145,56,66),(153,22,30)]:
        row=[]
        for i in range(88):
            a=2*pi*i/88
            x=w*cos(a)*(jaw if h < -90 else 1)
            f=-sin(a)
            def bump(u,v,s,t):
                return exp(-((abs(x)-u)/s)**2-((h-v)/t)**2)
            sculpt=(-2*bump(41,10,20,4)+3*bump(64,-28,24,16)-2*bump(37,-67,6,9)+10*bump(60,-22,35,20)-9*bump(48,1,29,13)
                    +6*bump(45,22,38,12)-6*bump(75,-64,21,24)
                    +18*bump(0,-11,15,34)+(21 if sulfur else 25)*bump(0,-36,16,12)
                    +12*bump(14,-42,11,8)+5*bump(0,-72,32,12)
                    -3*bump(0,-56,6,9)-4*bump(0,-90,26,6)
                    +4*bump(0,-107,36,13)-3*bump(32,-55,9,15))
            z=13+(d-13)*f+max(0,f)**2*sculpt
            row.append((x*.001,eye+h*(.00091 if sulfur else .001),z*.001))
        rows.append(row)
    ringstack(rows,7)
    for s in [-1,1]:
        # Almond eyelids, coloured iris, pupil and catchlight.
        oval(s*.045,eye,.126,.024,.008,.009,6,14)
        oval(s*.043,eye,.133,.007,.007,.004,1,10)
        oval(s*.043,eye,.136,.0045,.006,.003,3,8)
        oval(s*.041,eye+.003,.139,.002,.002,.001,6,6)
        for side in (-1,1):
            prev=None
            for j in range(9):
                t=j/8
                pt=(s*(.019+.054*t),eye+.003*t+side*.009*sin(pi*t),.142-.032*t*t-.004*t)
                if prev: pipe(prev,pt,.0028 if side>0 else .002,3 if side>0 else 8,n=5)
                prev=pt
        prev=None
        for j in range(8):
            t=j/7
            pt=(s*(.018+.066*t),eye+.016+.009*sin(t*2.7),.149-.043*t*t-.012*t)
            if prev:pipe(prev,pt,.005-.002*t,hair,.005-.003*t,6)
            prev=pt
        oval(s*.012,eye-(.039 if sulfur else .044),.16,.005,.002,.003,8,7)
        if sulfur:
            for j in range(4):
                x=.044+j*.009
                oval(s*x,eye-.02-.005*sin(j*4),.15-4.9*x*x,.0018,.0016,.002,8,6)
        lip=11 if sulfur else 8
        y=eye-(.066 if sulfur else .076)
        # Lower lip rolls inward towards the corners.
        for j in range(5):
            def lower(t):
                return (s*.031*t,y-.005+.006*t*t,.151-.008*t*t)
            pipe(lower(j/5),lower((j+1)/5),.004-j*.0006,8,n=6)
        for j in range(6):
            def mouth(t):
                return (s*.034*t,y+.003*t*t+.002*sin(2*pi*t),.152-.009*t*t)
            pipe(mouth(j/6),mouth((j+1)/6),.004-j*.00045,lip,n=6)
