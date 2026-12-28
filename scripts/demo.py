"""Rebuild the bundled, offline practice PDF with Python and ReportLab."""
from pathlib import Path

from reportlab.lib.colors import HexColor
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1]
PAPER = (540, 640)
doc = canvas.Canvas(str(ROOT / "practice.pdf"), pagesize=PAPER, invariant=1, pageCompression=1)
doc.setTitle("Vim PDF Reader | Three short exercises")
doc.setAuthor("Vim PDF Reader")
doc.setCreator("Vim PDF Reader")
doc.setSubject("Use movement keys, search, marks and reading modes")
ink, green, gray = "#122624", "#006553", "#47605E"
rule, light = "#BAD4CF", "#E7F5F0"
sans, bold, mono = "Helvetica", "Helvetica-Bold", "Courier-Bold"


def text(x, y, value, size=13, font=sans, color=ink):
    assert x + doc.stringWidth(value, font, size) <= 498, value
    doc.setFillColor(HexColor(color))
    doc.setFont(font, size)
    doc.drawString(x, y, value)


def line(y):
    doc.setStrokeColor(HexColor(rule))
    doc.setLineWidth(.75)
    doc.line(44, y, 496, y)


def header(number, title, description):
    name = str(number)
    doc.bookmarkPage(name)
    doc.addOutlineEntry(title, name)
    doc.setFillColor(HexColor(green))
    doc.roundRect(44, 576, 25, 25, 6, fill=1, stroke=0)
    text(51, 583, "V", 16, bold, "#FFFFFF")
    text(79, 583, "VIM PDF READER", 12, mono, green)
    text(370, 583, f"PRACTICE   0{number} / 03", 11, mono, gray)
    line(560)
    text(44, 506, title, 36, bold)
    text(45, 478, description, 14, sans, gray)


def keys(y, key, action):
    line(y + 21)
    text(45, y - 7, key, 15, mono, green)
    text(160, y - 6, action, 13, sans)


def exercise(a, b, c):
    doc.setFillColor(HexColor(light))
    doc.roundRect(44, 115, 452, 119, 9, fill=1, stroke=0)
    text(62, 208, "TRY IT", 11, mono, green)
    for index, value in enumerate([a, b, c]):
        text(62, 184 - 22 * index, value, 13)


def footer(destination, label):
    # The navigation annotation works offline. Keep the project credit as text.
    text(44, 75, label, 13, bold, green)
    doc.linkRect(label, str(destination), (44, 66, 310, 94), thickness=0)
    line(55)
    text(44, 33, "github.com/tbols2721/vim-pdf-reader", 10, mono, gray)
    text(411, 33, "LOCAL DEMO", 11, mono, gray)
    doc.showPage()


header(1, "Jump to a page", "Use a number before a command to repeat it or choose a page.")
for i, (key, step) in enumerate([
    ("j   k", "Scroll down or up. Type 3j for three steps."),
    ("d   u", "Move down or up by half a screen."),
    ("[   ]", "Go to the previous or next page."),
    ("gg   G", "Go to the beginning or end of the file."),
    ("2G", "Jump to page 2. Hold Shift when you type G."),
]):
    keys(421 - 39 * i, key, step)
exercise("Type ma to set mark a on this page. Then type 3G.",
         "Type 'a to return here. Press the apostrophe key twice",
         "to go back to page 3. Type 2G to start the next exercise.")
footer(2, "Next   /   Find a passage   >")

header(2, "Find a passage", "Search visits each match, including repeated words on one page.")
keys(417, "/", "Type a word and press Enter to search the PDF.")
keys(373, "n   N", "Move to the next or previous occurrence.")
keys(329, "Esc", "Dismiss search and clear the highlights.")
keys(285, "b", "See the PDF outline, your marks and resume settings.")
exercise("Search for the word orbit. You should see three matches.",
         "The second orbit is here. Press n again for the third match.",
         "Press N to return. Press Esc when you finish.")
footer(3, "Next   /   Check the colors   >")

header(3, "Check the colors", "Use the original colors when a figure depends on color.")
for i, (label, color) in enumerate([
    ("LIME", "#BADD22"), ("GREEN", "#008D61"), ("CYAN", "#00CBED"),
    ("BLUE", "#366BDB"), ("VIOLET", "#9652DD"), ("CORAL", "#FA6458")
]):
    x = 44 + i * 76
    doc.setFillColor(HexColor(color))
    doc.roundRect(x, 386, 72, 54, 5, fill=1, stroke=0)
    text(x + 4, 365, label, 10, mono, gray)
keys(322, "t   p", "Cycle reading modes or toggle the original colors.")
keys(280, "f   0", "Fit a page or fit the width. Use r or R to rotate.")
exercise("The third orbit is here. Try Terminal Reader for green on black.",
         "Select Pro Hacker Electric and choose an ink. Press p twice",
         "to compare the swatches. Press F to hide or show the toolbar.")
footer(1, "Start again   /   Jump to a page   >")
doc.save()
