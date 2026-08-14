from langchain_text_splitters import RecursiveCharacterTextSplitter


def chunk_pages(pages: list[dict], chunk_size: int, chunk_overlap: int) -> list[dict]:
    """Split each page's text independently, keeping page_number attached
    to every chunk. chunk_index is a running sequence across the whole
    document, in page order."""
    splitter = RecursiveCharacterTextSplitter(chunk_size=chunk_size, chunk_overlap=chunk_overlap)

    chunks = []
    index = 0
    for page in pages:
        text = (page.get("text") or "").strip()
        if not text:
            continue
        for piece in splitter.split_text(text):
            chunks.append({
                "page_number": page["page_number"],
                "chunk_index": index,
                "content": piece,
            })
            index += 1
    return chunks
