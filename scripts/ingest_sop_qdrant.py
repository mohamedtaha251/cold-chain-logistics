import os
import uuid
import hashlib
import json
from pathlib import Path
from dotenv import load_dotenv
import pandas as pd
import pypdf

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    VectorParams,
    Filter,
    FieldCondition,
    MatchValue,
    PayloadSchemaType,
)
from langchain_openai import OpenAIEmbeddings
from langchain_qdrant import QdrantVectorStore
from langchain_text_splitters import MarkdownHeaderTextSplitter, RecursiveCharacterTextSplitter
from langchain_core.documents import Document

# Suppress the Windows symlink warning noise completely
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "true"

# ==========================================
# 1. PATH RESOLUTION & SETUP
# ==========================================
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parent
load_dotenv(project_root / ".env")

QDRANT_URL = os.getenv("QDRANT_URL")
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY") or None
BASE_COLLECTION_NAME = os.getenv("QDRANT_COLLECTION", "cold-chain-sops").strip()

if not QDRANT_URL:
    raise ValueError("Missing QDRANT_URL in .env")

# Set up clean production data cache path
cache_dir = project_root / "data" / "cache"
cache_dir.mkdir(parents=True, exist_ok=True)
HASH_CACHE_FILE = cache_dir / "ingestion_hash_cache.json"

hash_cache = {}
if HASH_CACHE_FILE.exists():
    try:
        with open(HASH_CACHE_FILE, "r") as f:
            hash_cache = json.load(f)
    except Exception:
        hash_cache = {}

# ==========================================
# 2. DYNAMIC ENVIRONMENT ROUTING
# ==========================================
EMBEDDINGS_MODEL_SETTING = os.getenv("Embeddings_model", "LOCAL").strip().upper()

if EMBEDDINGS_MODEL_SETTING == "OPENAI":
    print("Mode: Utilizing Cloud OpenAI Embeddings (1536 Dim)...")
    embeddings = OpenAIEmbeddings()
    COLLECTION_NAME = f"{BASE_COLLECTION_NAME}-openai"
    TARGET_DIMENSION = 1536
else:
    local_model_target = os.getenv("Local_Embedding_Model", "BAAI/bge-m3").strip()
    print(f"Mode: Local Embeddings Activated. Launching [{local_model_target}] (1024 Dim)...")
    from langchain_huggingface import HuggingFaceEmbeddings
    embeddings = HuggingFaceEmbeddings(
        model_name=local_model_target,
        model_kwargs={"device": "cpu"},
    )
    COLLECTION_NAME = BASE_COLLECTION_NAME
    TARGET_DIMENSION = 1024  # Standard width for BGE-M3

# ==========================================
# 3. QDRANT PROVISIONING
# ==========================================
print(f"Connecting to Qdrant Collection Target: [{COLLECTION_NAME}] at {QDRANT_URL}...")
client = QdrantClient(url=QDRANT_URL, api_key=QDRANT_API_KEY)

existing_collections = [c.name for c in client.get_collections().collections]

# Self-healing verification if collection exists with a mismatched vector dimension
if COLLECTION_NAME in existing_collections:
    info = client.get_collection(COLLECTION_NAME)
    existing_dim = info.config.params.vectors.size
    if existing_dim != TARGET_DIMENSION:
        print(f"Fixing tracking: Purging mismatched {existing_dim} dim collection...")
        client.delete_collection(COLLECTION_NAME)
        existing_collections.remove(COLLECTION_NAME)

if COLLECTION_NAME not in existing_collections:
    print(f"Creating isolated target collection: {COLLECTION_NAME} ({TARGET_DIMENSION} Dim, cosine)...")
    client.create_collection(
        collection_name=COLLECTION_NAME,
        vectors_config=VectorParams(size=TARGET_DIMENSION, distance=Distance.COSINE),
    )
    client.create_payload_index(
        collection_name=COLLECTION_NAME,
        field_name="metadata.source_file",
        field_schema=PayloadSchemaType.KEYWORD,
    )

vector_store = QdrantVectorStore(
    client=client,
    collection_name=COLLECTION_NAME,
    embedding=embeddings,
)


def make_chunk_id(file_name: str, idx: int) -> str:
    """Deterministic UUID5 so re-ingesting overwrites the same point cleanly."""
    return str(uuid.uuid5(uuid.NAMESPACE_DNS, f"{file_name}-chunk-{idx}"))


def delete_by_source_file(file_name: str) -> None:
    """Delete all Qdrant points belonging to a specific source file."""
    client.delete(
        collection_name=COLLECTION_NAME,
        points_selector=Filter(
            must=[
                FieldCondition(
                    key="metadata.source_file",
                    match=MatchValue(value=file_name),
                )
            ]
        ),
    )


# ==========================================
# 4. ROBUST POLYMORPHIC PARSER
# ==========================================
def parse_and_chunk_document(doc_path: Path) -> list[Document]:
    ext = doc_path.suffix.lower()
    raw_chunks: list[Document] = []
    text_splitter = RecursiveCharacterTextSplitter(chunk_size=600, chunk_overlap=60)

    if ext == ".md":
        headers_to_split_on = [("#", "Header_1"), ("##", "Header_2"), ("###", "Header_3")]
        md_splitter = MarkdownHeaderTextSplitter(headers_to_split_on=headers_to_split_on)
        raw_text = doc_path.read_text(encoding="utf-8")
        header_docs = md_splitter.split_text(raw_text)
        raw_chunks = text_splitter.split_documents(header_docs)

    elif ext == ".txt":
        raw_text = doc_path.read_text(encoding="utf-8")
        raw_docs = [Document(page_content=raw_text)]
        raw_chunks = text_splitter.split_documents(raw_docs)

    elif ext == ".pdf":
        pdf_docs = []
        try:
            with open(doc_path, "rb") as f:
                reader = pypdf.PdfReader(f)
                for page_num, page in enumerate(reader.pages):
                    page_text = page.extract_text()
                    if page_text and page_text.strip():
                        pdf_docs.append(Document(page_content=page_text, metadata={"page_number": page_num + 1}))
            raw_chunks = text_splitter.split_documents(pdf_docs)
        except Exception as e:
            print(f"  Error parsing PDF {doc_path.name}: {e}")
            return []

    elif ext in [".csv", ".xlsx"]:
        try:
            df = pd.read_csv(doc_path) if ext == ".csv" else pd.read_excel(doc_path)
        except Exception as e:
            print(f"  Error reading table: {e}")
            return []

        for idx, row in df.iterrows():
            row_dict = row.to_dict()
            row_items = [
                f"{str(col)}: {str(val)}"
                for col, val in row_dict.items()
                if pd.notna(val) and str(val).strip() != ""
            ]
            if row_items:
                row_text = " | ".join(row_items)
                raw_chunks.append(Document(page_content=row_text, metadata={"row_index": int(idx)}))

    valid_chunks = []
    for chunk in raw_chunks:
        clean_text = chunk.page_content.strip()
        if clean_text:
            chunk.page_content = clean_text
            valid_chunks.append(chunk)

    return valid_chunks


# ==========================================
# 5. INCREMENTAL PIPELINE WITH BATCHING
# ==========================================
policy_dir = project_root / "data" / "policy"
target_patterns = ["*.md", "*.txt", "*.pdf", "*.csv", "*.xlsx"]
current_files = {}
for pattern in target_patterns:
    for file_path in policy_dir.glob(pattern):
        current_files[file_path.name] = file_path

print(f"Found {len(current_files)} policy file(s) in {policy_dir}...")

updated_cache = {}
cache_modified = False

cached_filenames = set(hash_cache.keys())
current_filenames = set(current_files.keys())
deleted_files = cached_filenames - current_filenames

for deleted_file in deleted_files:
    print(f"Detected deleted file: {deleted_file}. Purging from Qdrant...")
    try:
        delete_by_source_file(deleted_file)
        cache_modified = True
    except Exception as e:
        print(f"  Failed to purge {deleted_file}: {e}")

for file_name, file_path in current_files.items():
    file_bytes = file_path.read_bytes()
    file_hash = hashlib.md5(file_bytes).hexdigest()
    updated_cache[file_name] = file_hash

    if hash_cache.get(file_name) == file_hash:
        print(f"Skipped (Unchanged): {file_name}")
        continue

    print(f"Processing updates: {file_name}...")
    cache_modified = True

    try:
        try:
            delete_by_source_file(file_name)
        except Exception:
            pass

        chunks = parse_and_chunk_document(file_path)
        if not chunks:
            print(f"  No valid text chunks extracted from {file_name}.")
            continue

        explicit_ids = []
        for idx, chunk in enumerate(chunks):
            chunk.metadata["source_file"] = file_name
            chunk.metadata["file_format"] = file_path.suffix.replace(".", "").upper()
            chunk.metadata["document_type"] = "Compliance Asset"
            explicit_ids.append(make_chunk_id(file_name, idx))

        batch_size = 100
        total_chunks = len(chunks)
        print(f"  Upserting {total_chunks} chunk(s) in batches of {batch_size}...")

        for i in range(0, total_chunks, batch_size):
            batch_docs = chunks[i : i + batch_size]
            batch_ids = explicit_ids[i : i + batch_size]
            vector_store.add_documents(documents=batch_docs, ids=batch_ids)

    except Exception as e:
        print(f"Error during ingestion of {file_name}: {e}")
        updated_cache.pop(file_name, None)

# ==========================================
# 6. SYNC HASH CACHE
# ==========================================
if cache_modified:
    with open(HASH_CACHE_FILE, "w") as f:
        json.dump(updated_cache, f, indent=4)
    print("Ingestion & cache update complete.")
else:
    print("Collection is already up-to-date.")
