"""Turns the renders into the app's WebP photographs: python photos.py <folder with the PNGs>"""
import glob, os, sys

from PIL import Image
for p in glob.glob(os.path.join(sys.argv[1], '*.png')):
    n=os.path.basename(p)[:-4]; o=os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'art', 'photos', n + '.webp')
    im=Image.open(p).convert('RGB').resize((1600,1000),Image.LANCZOS)   # the room light is already the app's teal
    im.save(o,quality=82,method=6); print(n,os.path.getsize(o)//1024,'KB')
