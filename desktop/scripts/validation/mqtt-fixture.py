# Controlled MQTT3.1.1 loopback broker fixture, not a public service.
import socket, threading, struct, json


def packet(conn):
    first = conn.recv(1)
    if not first:
        return None, None
    length = 0
    multiple = 1
    for _ in range(4):
        b = conn.recv(1)
        if not b:
            raise EOFError()
        length += (b[0] & 127) * multiple
        if not b[0] & 128:
            break
        multiple *= 128
    else:
        raise ValueError("length")
    if length > 100000:
        raise ValueError("oversized")
    data = b""
    while len(data) < length:
        part = conn.recv(length - len(data))
        if not part:
            raise EOFError()
        data += part
    return first[0], data


def frame(kind, data):
    size = len(data)
    length = b""
    while True:
        digit = size % 128
        size //= 128
        length += bytes([digit | (128 if size else 0)])
        if not size:
            break
    return bytes([kind]) + length + data


def handle(conn, expected_auth=None):
    try:
        while True:
            kind, data = packet(conn)
            if kind is None:
                break
            if kind >> 4 == 1:
                if data[:7] != b"\x00\x04MQTT\x04":
                    raise ValueError("not311")
                if not data[7] & 2:
                    raise ValueError("notclean")
                if expected_auth:
                    at = 10
                    fields = []
                    while at < len(data):
                        size = int.from_bytes(data[at : at + 2], "big")
                        fields.append(data[at + 2 : at + 2 + size].decode())
                        at += size + 2
                    if (
                        not data[7] & 128
                        or not data[7] & 64
                        or fields[-2:] != list(expected_auth)
                    ):
                        conn.sendall(b"\x20\x02\x00\x04")
                        break
                conn.sendall(b"\x20\x02\x00\x00")
            elif kind >> 4 == 8:
                mid = data[:2]
                at = 2
                grants = []
                while at < len(data):
                    size = int.from_bytes(data[at : at + 2], "big")
                    topic = data[at + 2 : at + 2 + size]
                    qos = data[at + 2 + size]
                    at += size + 3
                    grants.append(qos)
                conn.sendall(frame(0x90, mid + bytes(grants)))
                topic = b"fixture/topic"
                payload = b"fixture incoming"
                conn.sendall(
                    frame(0x30, len(topic).to_bytes(2, "big") + topic + payload)
                )
            elif kind >> 4 == 3:
                size = int.from_bytes(data[:2], "big")
                topic = data[2 : 2 + size]
                at = 2 + size
                qos = (kind >> 1) & 3
                mid = data[at : at + 2] if qos else b""
                at += 2 if qos else 0
                payload = data[at:]
                if qos == 1:
                    conn.sendall(frame(0x40, mid))
                elif qos == 2:
                    conn.sendall(frame(0x50, mid))
                conn.sendall(
                    frame(0x30, len(topic).to_bytes(2, "big") + topic + payload)
                )
            elif kind >> 4 == 6:
                conn.sendall(frame(0x70, data[:2]))
            elif kind >> 4 == 12:
                conn.sendall(b"\xd0\x00")
            elif kind >> 4 == 14:
                break
    except (EOFError, OSError, ValueError):
        pass
    finally:
        conn.close()


def serve(port=4321):
    s = socket.socket()
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    s.bind(("127.0.0.1", port))
    s.listen()
    while True:
        conn, _ = s.accept()
        threading.Thread(target=handle, args=(conn,), daemon=True).start()


if __name__ == "__main__":
    serve()
