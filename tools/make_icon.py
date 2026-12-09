# -*- coding: utf-8 -*-
"""生成 CC 桌面端专属图标（.ico + .png）——深色底 + 薄荷绿 CC + 盾形轮廓"""
from PIL import Image, ImageDraw, ImageFont
import os

OUT = r'D:/node/claudecodeui/public/cc-icon'
S = 512
BG = (21, 23, 28)          # 界面同款深色
GREEN = (63, 191, 143)     # CC 绿
GREEN_D = (34, 138, 100)

img = Image.new('RGBA', (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)

# 圆角底板
r = 96
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=BG + (255,))

# 内圈微光
d.rounded_rectangle([10, 10, S - 11, S - 11], radius=r - 10, outline=(255, 255, 255, 22), width=3)

# 盾形轮廓（守护者意象）——收窄、上移，给 CC 字让位
shield = [(256, 46), (386, 96), (386, 226), (256, 372), (126, 226), (126, 96)]
d.polygon(shield, outline=GREEN_D + (255,), width=10)

# CC 字（盾牌中央偏上）
f = ImageFont.truetype(r'C:/Windows/Fonts/segoeuib.ttf', 186)
box = d.textbbox((0, 0), 'CC', font=f)
tw, th = box[2] - box[0], box[3] - box[1]
d.text((256 - tw / 2 - box[0], 214 - th / 2 - box[1]), 'CC', font=f, fill=GREEN + (255,))

os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.save(OUT + '.png')
img.save(OUT + '.ico', sizes=[(256, 256), (128, 128), (64, 64), (48, 48), (32, 32), (16, 16)])
print('icon written:', OUT + '.ico')
