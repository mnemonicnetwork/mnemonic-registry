"""Generate repeatable differential vectors using the independent Python engine."""
import hashlib
import json
import random
import struct
from reference import matrix, product

rng = random.Random(20261217)
for _ in range(8):
    seed = rng.randint(1, 2147483647)
    n = 64
    raw = product(matrix(n, seed), matrix(n, seed ^ 0x5A5A5A5A))
    rows = list(struct.iter_unpack("<64f", raw))
    vectors = dict(product=raw, gram=product(rows, list(zip(*rows))),
                   square=product(rows, rows),
                   relu=struct.pack("<4096f", *(max(0, x) for row in rows for x in row)))
    for op, data in vectors.items():
        print(json.dumps([seed, op, hashlib.sha256(data).hexdigest()]))
