"""Independent, read-only verifier. Uses Python's standard library only."""
import argparse
import hashlib
import json
import struct
import urllib.request

BASE = "https://mnemonic-network.vercel.app/api/"
GENESIS = "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d"


def matrix(side, state):
    values = []
    for _ in range(side * side):
        state = (1664525 * state + 1013904223) % (1 << 32)
        values.append(state / (1 << 31) - 1)
    data = struct.pack(f"<{len(values)}f", *values)
    return list(struct.iter_unpack(f"<{side}f", data))


def product(a, b):
    # Keep left-to-right addition even when Python's sum uses compensation.
    out = bytearray()
    columns = list(zip(*b))
    for row in a:
        for col in columns:
            value = 0.0
            for x, y in zip(row, col):
                value += x * y
            out.extend(struct.pack("<f", value))
    return bytes(out)


def request(endpoint, body=None):
    payload = json.dumps(body).encode() if body else None
    req = urllib.request.Request(BASE + endpoint, data=payload,
                                 headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return response.read(2 ** 21)


def verify(live):
    spec = dict(version=1, op="product", n=256, seed=42)
    canonical = json.dumps(spec, separators=(",", ":")).encode()
    fingerprint = hashlib.sha256(canonical).hexdigest()
    data = product(matrix(256, 42), matrix(256, 42 ^ 0x5A5A5A5A))
    digest = hashlib.sha256(data).hexdigest()
    if digest != "71e6fddc06128ec2350b98c315e5fa7a8df2504dfd68a9fb117510c30b3cbe5c":
        raise ValueError("Reference vector mismatch")
    report = dict(spec=spec, fingerprint=fingerprint, sha256=digest, bytes=len(data))
    if live:
        status = json.loads(request("health"))
        if status["genesis"] != GENESIS:
            raise ValueError("Unexpected chain")
        if request("fetch", {"id": fingerprint}) != data:
            raise ValueError("Production tensor mismatch")
        report.update(health=status, source=BASE, byte_match=True)
    return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--live", action="store_true")
    print(json.dumps(verify(parser.parse_args().live), indent=2))
