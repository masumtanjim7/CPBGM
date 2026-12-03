"""Compose Play graphics using actual Android captures and the project logo."""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

PROJECT = Path(__file__).resolve().parents[1]
STORE = (Path(sys.argv[1]) if len(sys.argv) > 1 else PROJECT / "play-release") / "store"
FONT_DIR = Path("C:/Windows/Fonts")
ICON = PROJECT / "public" / "assets" / "pms-icon-512.png"
WHITE = "#f6f5f5"
MUTED = "#d5c8ca"
RED = "#ff7a85"


def font(size, bold=False):
    return ImageFont.truetype(str(FONT_DIR / ("segoeuib.ttf" if bold else "segoeui.ttf")), size)


def background(size, flare):
    base = Image.new("RGB", size, "#101415")
    glow = Image.new("RGBA", size)
    ImageDraw.Draw(glow).ellipse(flare, fill=(151, 44, 59, 150))
    glow = glow.filter(ImageFilter.GaussianBlur(size[0] // 5))
    base.paste(glow, (0, 0), glow)
    return base


def rounded_paste(target, art, position, radius):
    mask = Image.new("L", art.size)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, art.width - 1, art.height - 1), radius=radius, fill=255)
    target.paste(art, position, mask)


def feature_graphic():
    artwork = background((1024, 500), (590, -230, 1340, 490))
    draw = ImageDraw.Draw(artwork)
    draw.arc((568, -107, 1225, 551), 52, 301, fill="#873b46", width=2)
    draw.arc((592, -80, 1201, 522), 62, 285, fill="#653239", width=2)
    draw.rounded_rectangle((72, 150, 119, 157), radius=3, fill=RED)
    draw.text((70, 184), "CPBGM", font=font(64, True), fill=WHITE)
    draw.text((74, 288), "Budget and expense tracking", font=font(30), fill=MUTED)
    rounded_paste(artwork, Image.open(ICON).convert("RGB").resize((228, 228), Image.Resampling.LANCZOS), (704, 136), 42)
    artwork.save(STORE / "feature-graphic.png", optimize=True)


def make_banner(screenshot, title, subtitle):
    artwork = background((1080, 1920), (460, -400, 1450, 785))
    draw = ImageDraw.Draw(artwork)
    draw.arc((468, -435, 1512, 627), 65, 240, fill="#69333b", width=2)
    rounded_paste(artwork, Image.open(ICON).convert("RGB").resize((66, 66), Image.Resampling.LANCZOS), (83, 76), 15)
    draw.text((166, 82), "CPBGM", font=font(37, True), fill=WHITE)
    draw.multiline_text((78, 177), title, font=font(82, True), spacing=0, fill=WHITE)
    draw.text((84, 386), subtitle, font=font(35), fill=MUTED)
    device = ImageOps.contain(Image.open(screenshot).convert("RGB"), (795, 1388), Image.Resampling.LANCZOS)
    x = (1080 - device.width) // 2
    y = 487
    draw.rounded_rectangle((x - 8, y - 8, x + device.width + 8, y + device.height + 8),
                           radius=43, fill="#4b373a", outline="#b36b74", width=2)
    rounded_paste(artwork, device, (x, y), 36)
    (STORE / "banner-screenshots").mkdir(exist_ok=True)
    artwork.save(STORE / "banner-screenshots" / screenshot.name, optimize=True)


if __name__ == "__main__":
    STORE.mkdir(parents=True, exist_ok=True)
    Image.open(ICON).convert("RGBA").save(STORE / "app-icon.png", optimize=True)
    feature_graphic()
    slides = (
        ("01-budget.png", "Plan your\nmonthly budget", "See income, spending, and what’s left."),
        ("02-spending.png", "See where\nyour money goes", "Review expenses by category."),
        ("03-goals.png", "Track your\nsavings goals", "Set targets and record your progress."),
        ("04-entries.png", "Keep an\nexpense record", "Log income and expenses in rupees."),
    )
    for filename, title, subtitle in slides:
        make_banner(STORE / "screenshots" / filename, title, subtitle)
