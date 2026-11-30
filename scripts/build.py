"""Build the public, revision-locked symbol index and latent semantic model."""
import argparse
import ast
import json
import re
import subprocess
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[1]
REV = '4998a257373f36e91edef7324572ed8df10f39d1'
FILES = ['more_itertools/more.py', 'more_itertools/recipes.py']


def passages(node, lines):
    if not ast.get_docstring(node):
        return []
    doc = node.body[0]
    blocks, block = [], []
    example = False
    for i in range(doc.lineno, doc.end_lineno + 2):
        text = lines[i-1].strip() if i <= doc.end_lineno else ''
        text = re.sub(r'^r?"""|"""$', '', text)
        if not text:
            if block:
                blocks.append(dict(start=block[0][0], end=block[-1][0],
                                   text=' '.join(value for _, value in block)))
            block, example = [], False
        elif text.startswith(('>>>', '...')):
            example = True
        elif not example:
            block.append((i, text))
    return blocks


def records(path, source):
    lines = source.splitlines()
    for node in ast.parse(source).body:
        if not isinstance(node, (ast.FunctionDef, ast.ClassDef)):
            continue
        methods = [n for n in node.body if isinstance(n, ast.FunctionDef)] if isinstance(node, ast.ClassDef) else []
        chunks = [(node, node.name, methods[0].lineno-1 if methods else node.end_lineno)]
        chunks += [(m, f'{node.name}.{m.name}', m.end_lineno) for m in methods]
        for n, name, end in chunks:
            yield dict(path=path, symbol=name, start=n.lineno, end=end,
                       source='\n'.join(lines[n.lineno-1:end]), passages=passages(n, lines))


def build(repo):
    rev = subprocess.check_output(['git', '-C', repo, 'rev-parse', 'HEAD'], text=True).strip()
    if rev != REV:
        raise ValueError(f'Expected {REV}, received {rev}')
    docs = []
    for path in FILES:
        raw = subprocess.check_output(['git', '-C', repo, 'show', f'{REV}:{path}'], text=True)
        docs.extend(records(path, raw))
    js = "import {documentTokens} from './site/engine.mjs';import fs from 'node:fs';console.log(JSON.stringify(JSON.parse(fs.readFileSync(0)).map(documentTokens)))"
    words = json.loads(subprocess.run(['node', '--input-type=module', '-e', js], cwd=ROOT,
                                     input=json.dumps(docs), text=True, capture_output=True, check=True).stdout)
    vocab = sorted(set().union(*map(set, words)))
    index = {w:i for i,w in enumerate(vocab)}
    matrix = np.zeros((len(docs),len(vocab)))
    for i, row in enumerate(words):
        for w in row:
            matrix[i,index[w]] += 1
    idf = np.log((1+len(docs))/(1+(matrix>0).sum(axis=0)))+1
    matrix = np.log1p(matrix)*idf
    matrix /= np.maximum(np.linalg.norm(matrix, axis=1, keepdims=True), 1e-12)
    dim = 48
    _, _, vt = np.linalg.svd(matrix, full_matrices=False)
    projection = vt[:dim].T
    vectors = matrix @ projection
    vectors /= np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-12)
    model = dict(dim=dim, vocab=vocab, idf=idf.round(6).tolist(),
                 projection=projection.round(6).tolist(), vectors=vectors.round(6).tolist())
    output = dict(repo='more-itertools/more-itertools', rev=rev, docs=docs, model=model)
    (ROOT/'site/index.json').write_text(json.dumps(output,separators=(',',':'))+'\n')
    print(f'{len(docs)} symbols, {len(vocab)} terms, {dim} latent dimensions')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('checkout')
    build(parser.parse_args().checkout)
