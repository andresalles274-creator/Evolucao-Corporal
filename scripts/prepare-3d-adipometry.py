"""Crop the approved two anatomical boards into equal 600×1000 view plates.
Usage: python scripts/prepare-3d-adipometry.py male_board.png female_board.png
No anatomy is generated, retouched or reconstructed; the crops preserve proportions.
"""
import sys
from pathlib import Path
from PIL import Image

destination = Path(__file__).resolve().parents[1] / "adipometry-assets"
# All crops have a 3:5 ratio and exclude the original board headings/labels.
crops = {
    "male": {"front": (150, 64, 612, 834), "back": (637, 64, 1099, 834), "lateral": (1082, 64, 1544, 834)},
    "female": {"front": (148, 68, 628, 868), "back": (599, 68, 1079, 868), "lateral": (1053, 68, 1533, 868)},
}
# The female board's labels begin at y=855, so the bottom is cropped to 846
# and the original image is proportionally fitted inside the view plate.
for sex, src in zip(("male", "female"), sys.argv[1:], strict=True):
    im = Image.open(src).convert("RGB")
    if im.size != (1672,941):
        raise ValueError(f"Unexpected source size: {im.size}")
    for view, (x0,y0,x1,y1) in crops[sex].items():
        if sex == "female":
            y1 = 846
        crop = im.crop((x0,y0,x1,y1))
        crop.thumbnail((600,1000), Image.Resampling.LANCZOS)
        # thumbnail doesn't enlarge; use a proportional resize.
        scale=min(600/crop.width,1000/crop.height)
        crop=crop.resize((round(crop.width*scale),round(crop.height*scale)),Image.Resampling.LANCZOS)
        plate=Image.new("RGB",(600,1000),im.getpixel((x0,y0)))
        plate.paste(crop,((600-crop.width)//2,(1000-crop.height)//2))
        plate.save(destination / f"{sex}-{view}.webp", "WEBP", quality=90, method=6)
