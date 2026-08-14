from pathlib import Path

from pdf2image import convert_from_path


def split_pdf(pdf_path: str, out_dir: str, dpi: int) -> list[dict]:
    """Rasterize every page of pdf_path into out_dir as page-0001.png, ...

    Returns a list of {"page_number": int, "image_path": str} in page order,
    1-based.
    """
    out_path = Path(out_dir)
    out_path.mkdir(parents=True, exist_ok=True)

    images = convert_from_path(pdf_path, dpi=dpi)

    pages = []
    for i, image in enumerate(images, start=1):
        file_path = out_path / f"page-{i:04d}.png"
        image.save(file_path, "PNG")
        pages.append({"page_number": i, "image_path": str(file_path)})
    return pages
