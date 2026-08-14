#!/usr/bin/env python3
"""Generate reproducible test fixtures for the OCR pipeline.

Renders images with Pillow (never a text-layer PDF) so every fixture
genuinely exercises the Tesseract OCR path, not pdf-parse-style text
extraction. Run with no arguments; always writes into storage/fixtures/,
overwriting whatever is there.

Fixtures:
  sample-invoice.png   - 1 page, contains INVOICE, INV-2026-0042,
                          ACME SUPPLIES LTD, TOTAL 1,284.50
  sample-contract.pdf  - 2 pages, each with its own marker string:
                          page 1: CONTRACT PAGE ONE MARKER ALPHA-7731
                          page 2: CONTRACT PAGE TWO MARKER BETA-2290
"""

import os
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

REPO_ROOT = Path(__file__).resolve().parent.parent
FIXTURES_DIR = REPO_ROOT / "storage" / "fixtures"

PAGE_SIZE = (1700, 2200)  # ~letter at 200dpi
MARGIN = 120

FONT_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
]


def load_font(size, bold=False):
    path = "/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else \
        "/System/Library/Fonts/Supplemental/Arial.ttf"
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()


def new_page():
    return Image.new("RGB", PAGE_SIZE, "white")


def draw_lines(img, lines):
    """lines: list of (text, font_size, bold, extra_gap_after)."""
    draw = ImageDraw.Draw(img)
    y = MARGIN
    for text, size, bold, gap in lines:
        font = load_font(size, bold=bold)
        draw.text((MARGIN, y), text, fill="black", font=font)
        y += size + gap
    return img


def make_invoice():
    img = new_page()
    lines = [
        ("INVOICE", 64, True, 50),
        ("Invoice Number: INV-2026-0042", 36, False, 20),
        ("Invoice Date: 2026-08-01", 32, False, 20),
        ("Due Date: 2026-08-31", 32, False, 60),
        ("Bill From:", 32, True, 10),
        ("ACME SUPPLIES LTD", 36, False, 10),
        ("500 Industrial Way", 28, False, 6),
        ("Springfield, ST 00000", 28, False, 60),
        ("Bill To:", 32, True, 10),
        ("Northwind Traders", 32, False, 6),
        ("14 Commerce Blvd", 28, False, 6),
        ("Rivertown, ST 00001", 28, False, 60),
        ("Description                Qty   Unit Price   Amount", 28, True, 20),
        ("Widget A                    10       45.00       450.00", 28, False, 10),
        ("Widget B                     8       60.00       480.00", 28, False, 10),
        ("Installation service         1      354.50       354.50", 28, False, 60),
        ("Subtotal            1,284.50", 32, False, 10),
        ("Tax                      0.00", 32, False, 10),
        ("TOTAL 1,284.50", 40, True, 40),
        ("Currency: USD", 28, False, 10),
        ("Thank you for your business.", 28, False, 0),
    ]
    draw_lines(img, lines)
    return img


def make_contract_page(title, marker, body_lines):
    img = new_page()
    lines = [
        (title, 48, True, 60),
    ]
    for line in body_lines:
        lines.append((line, 30, False, 16))
    lines.append(("", 30, False, 40))
    lines.append((marker, 32, True, 0))
    draw_lines(img, lines)
    return img


def make_contract_pages():
    page1 = make_contract_page(
        "SERVICE AGREEMENT",
        "CONTRACT PAGE ONE MARKER ALPHA-7731",
        [
            "This Service Agreement (the Agreement) is entered into as of",
            "2026-01-15, by and between Acme Supplies Ltd (Provider) and",
            "Northwind Traders (Client).",
            "",
            "1. Scope of Services",
            "Provider agrees to deliver the services described in Exhibit A",
            "on the schedule set out therein.",
            "",
            "2. Term",
            "This Agreement begins on the Effective Date and continues for",
            "twelve (12) months unless terminated earlier under Section 5.",
        ],
    )
    page2 = make_contract_page(
        "SERVICE AGREEMENT (CONTINUED)",
        "CONTRACT PAGE TWO MARKER BETA-2290",
        [
            "3. Payment Terms",
            "Client shall pay all undisputed invoices within thirty (30)",
            "days of receipt. Late payments accrue interest at 1.5% per",
            "month.",
            "",
            "4. Governing Law",
            "This Agreement is governed by the laws of the State of",
            "Illinois, without regard to conflict-of-law principles.",
            "",
            "5. Termination",
            "Either party may terminate this Agreement with sixty (60)",
            "days written notice to the other party.",
        ],
    )
    return [page1, page2]


def main():
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    for existing in FIXTURES_DIR.glob("*"):
        if existing.name != ".gitkeep" and existing.is_file():
            existing.unlink()

    invoice_path = FIXTURES_DIR / "sample-invoice.png"
    make_invoice().save(invoice_path)
    print(f"wrote {invoice_path}")

    pages = make_contract_pages()
    contract_path = FIXTURES_DIR / "sample-contract.pdf"
    pages[0].save(contract_path, save_all=True, append_images=pages[1:])
    print(f"wrote {contract_path} ({len(pages)} pages)")


if __name__ == "__main__":
    main()
