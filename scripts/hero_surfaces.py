"""Bake repeating RGBA detail maps for the two character shaders."""
from math import cos, sin, tau, exp
from pathlib import Path
from random import Random
import struct
import zlib

rng = Random(774)
size = 256
cells = 30
sites = [(rng.random(), rng.random()) for _ in range(cells**2)]
metal = [rng.gauss(0, 10) for _ in range(size)]
marks = [0] * size**2
for _ in range(95):
    x, y = rng.randrange(size), rng.randrange(size)
    slope = rng.uniform(-.8, .8)
    length = rng.randrange(4, 62)
    for i in range(length):
        j = (y + round(i*slope)) % size * size + (x+i) % size
        marks[j] = int(104*sin(i*tau/2/length))
        marks[(j+size) % size**2] = -marks[j]//2

def leather(u, v):
    distances = []
    for y in range(int(v)-1, int(v)+2):
        for x in range(int(u)-1, int(u)+2):
            a, b = sites[(y % cells)*cells + x % cells]
            distances.append((x+a-u)**2 + (y+b-v)**2)
    a, b = sorted(distances)[:2]
    return 149 - 79*exp(-13*(b-a)) - 24*a

raw = bytearray()
for y in range(size):
    raw.append(0)
    for x in range(size):
        u, v = x*tau/size, y*tau/size
        grain = rng.gauss(0, 10)
        skin = 129 + 12*cos(3*u+sin(5*v)) + grain - 54*(rng.random()<.028)
        warp = cos(64*u) if (x//4+y//4)%4<2 else cos(64*v)
        cloth = 127 + 41*warp + 25*sin(16*(v+u)) + grain*.4
        hide = leather(x*cells/size, y*cells/size) + grain
        wear = 127 + metal[y] + marks[y*size+x] + 21*sin(5*u+sin(4*v))*cos(3*v) + grain
        raw.extend(max(12,min(255,round(value))) for value in (skin,cloth,hide,wear))

def chunk(tag, data):
    return struct.pack('>I',len(data))+tag+data+struct.pack('>I',zlib.crc32(tag+data))

header = struct.pack('>IIBBBBB',size,size,8,6,0,0,0)
Path('assets/heroes/surfaces.png').write_bytes(
    b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',header)+chunk(b'IDAT',zlib.compress(raw,9))+chunk(b'IEND',b''))
