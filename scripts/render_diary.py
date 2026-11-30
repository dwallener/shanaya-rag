"""Render the repository diary for the static site using Pandoc."""
from pathlib import Path
import subprocess

root = Path(__file__).resolve().parents[1]
body = subprocess.check_output(
    ["pandoc", "--from=gfm", "--to=html5", "--no-highlight", str(root / "DIARY.md")],
    text=True,
)
page = '''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Build diary · Shanaya</title>
<link rel="stylesheet" href="./style.css"></head><body><header><div class="shell mast">
<a class="brand" href="./">Medvedgrad <span>/ Shanaya</span></a>
<nav aria-label="Main"><a href="./">Code retrieval lab</a><a href="https://github.com/dwallener/shanaya-rag">GitHub</a></nav>
</div></header><main class="shell journal">''' + body + '</main></body></html>\n'
(root / "site/diary.html").write_text(page)
