"""Roar Rumble game server. Standard library only.

Serves the game page on your home network and passes messages between the
device that hosts the match and the devices that join it.
Run "Play Dino Battle.bat", or:  python server.py [--port 8765] [--no-browser]
"""
import argparse
import asyncio
import base64
import hashlib
import ipaddress
import json
import pathlib
import socket
import struct
import webbrowser

HERE = pathlib.Path(__file__).resolve().parent
# Only these files are ever served.
FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/art.js": ("art.js", "text/javascript; charset=utf-8"),
    "/sim.js": ("sim.js", "text/javascript; charset=utf-8"),
    "/audio.js": ("audio.js", "text/javascript; charset=utf-8"),
    "/direct.js": ("direct.js", "text/javascript; charset=utf-8"),
    "/online.js": ("online.js", "text/javascript; charset=utf-8"),
    "/main.js": ("main.js", "text/javascript; charset=utf-8"),
}
MAX_MSG = 64 * 1024
PORT = 8765


def lan_ips():
    """This computer's home-network addresses, most likely one first."""
    found = []
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("10.255.255.255", 1))  # picks a route, sends nothing
        found.append(s.getsockname()[0])
    except OSError:
        pass
    finally:
        s.close()
    try:
        found += socket.gethostbyname_ex(socket.gethostname())[2]
    except OSError:
        pass
    out = []
    for ip in found:
        if ip not in out and not ip.startswith(("127.", "169.254.")):
            out.append(ip)
    return out


def host_ok(host):
    """Accept only IP addresses, localhost and .local names."""
    name = host.rsplit(":", 1)[0].strip("[]").lower()
    if name == "localhost" or name.endswith(".local"):
        return True
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


class Peer:
    next_id = 1

    def __init__(self, reader, writer):
        self.id = Peer.next_id
        Peer.next_id += 1
        self.reader, self.writer = reader, writer
        self.name = "Player"
        self.role = None

    def frame(self, op, data):
        n = len(data)
        head = bytes([0x80 | op])
        if n < 126:
            head += bytes([n])
        elif n < 65536:
            head += b"\x7e" + struct.pack(">H", n)
        else:
            head += b"\x7f" + struct.pack(">Q", n)
        try:
            self.writer.write(head + data)
        except (ConnectionError, RuntimeError):
            pass

    def send(self, obj):
        self.send_text(json.dumps(obj, separators=(",", ":")))

    def send_text(self, text, droppable=False):
        # A stalled device skips old snapshots instead of falling behind.
        if droppable and self.writer.transport.get_write_buffer_size() > 60000:
            return
        self.frame(1, text.encode())

    async def messages(self):
        buf = b""
        while True:
            b0, b1 = await self.reader.readexactly(2)
            op, n = b0 & 15, b1 & 127
            if n == 126:
                n = struct.unpack(">H", await self.reader.readexactly(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", await self.reader.readexactly(8))[0]
            if not b1 & 128 or n + len(buf) > MAX_MSG:
                return
            mask = await self.reader.readexactly(4)
            raw = await self.reader.readexactly(n)
            data = bytes(c ^ mask[i & 3] for i, c in enumerate(raw))
            if op == 8:
                return
            if op == 9:
                self.frame(10, data)
            elif op in (0, 1):
                buf += data
                if b0 & 128:
                    yield buf.decode("utf-8", "replace")
                    buf = b""
            else:
                yield None  # pong: still alive


class Room:
    def __init__(self):
        self.peers = {}

    @property
    def host(self):
        return next((p for p in self.peers.values() if p.role == "host"), None)

    def hello(self, p, msg):
        if p.role:
            return
        p.name = str(msg.get("name", "Player"))[:20]
        host = self.host
        if host is None and msg.get("want") == "join":
            p.send({"t": "nohost"})
            return
        p.role = "join" if host else "host"
        p.send({"t": "welcome", "id": p.id, "role": p.role})
        if host:
            host.send({"t": "peer", "ev": "join", "id": p.id, "name": p.name})

    def leave(self, p):
        self.peers.pop(p.id, None)
        if p.role == "host":
            for q in self.peers.values():
                q.role = None
                q.send({"t": "hostleft"})
        elif p.role == "join" and self.host:
            self.host.send({"t": "peer", "ev": "leave", "id": p.id})

    def relay(self, p, text):
        try:
            msg = json.loads(text)
        except ValueError:
            return
        if not isinstance(msg, dict):
            return
        if msg.get("t") == "hello":
            self.hello(p, msg)
        elif p.role == "host":
            to = msg.get("to")
            for q in self.peers.values():
                if q.role == "join" and (to is None or to == q.id):
                    q.send_text(text, droppable=msg.get("t") == "s" and not msg.get("ev"))
        elif p.role == "join" and self.host and msg.get("t") in ("in", "lobby", "pause", "ready"):
            msg["from"] = p.id
            self.host.send(msg)


room = Room()


async def websocket(reader, writer, headers):
    key = headers.get("sec-websocket-key", "")
    accept = base64.b64encode(hashlib.sha1(
        (key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").encode()).digest()).decode()
    writer.write((
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\n"
        f"Connection: Upgrade\r\nSec-WebSocket-Accept: {accept}\r\n\r\n").encode())
    p = Peer(reader, writer)
    room.peers[p.id] = p

    async def pinger():
        while True:
            await asyncio.sleep(4)
            p.frame(9, b"")

    ping = asyncio.create_task(pinger())
    msgs = p.messages()
    try:
        while True:
            # A sleeping iPad stops answering pings; let it go after 14 s.
            text = await asyncio.wait_for(anext(msgs), 14)
            if text is not None:
                room.relay(p, text)
    except (StopAsyncIteration, asyncio.TimeoutError, asyncio.IncompleteReadError, OSError):
        pass
    finally:
        ping.cancel()
        room.leave(p)


async def handle(reader, writer):
    try:
        head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), 10)
        lines = head.decode("latin-1").split("\r\n")
        method, path, _ = lines[0].split(" ", 2)
        path = path.split("?", 1)[0]
        headers = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()
        host = headers.get("host", "")
        status, ctype, body = "404 Not Found", "text/plain", b"Not found"
        if not host_ok(host):
            status, body = "403 Forbidden", b"Forbidden"
        elif path == "/ws" and "sec-websocket-key" in headers:
            if headers.get("origin", "").split("://")[-1] == host:
                await websocket(reader, writer, headers)
                return
            status, body = "403 Forbidden", b"Forbidden"
        elif method == "GET" and path == "/info":
            status, ctype = "200 OK", "application/json"
            body = json.dumps({"urls": [f"http://{ip}:{PORT}/" for ip in lan_ips()]}).encode()
        elif method == "GET" and path in FILES:
            name, ctype = FILES[path]
            status, body = "200 OK", (HERE / name).read_bytes()
        writer.write((
            f"HTTP/1.1 {status}\r\nContent-Type: {ctype}\r\nContent-Length: {len(body)}\r\n"
            "Cache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\n"
            "Connection: close\r\n\r\n").encode() + body)
        await writer.drain()
    except (ValueError, OSError, asyncio.TimeoutError,
            asyncio.IncompleteReadError, asyncio.LimitOverrunError):
        pass
    finally:
        try:
            writer.close()
        except OSError:
            pass


async def main():
    global PORT
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=PORT)
    ap.add_argument("--no-browser", action="store_true")
    args = ap.parse_args()
    server = None
    for port in range(args.port, args.port + 10):
        try:
            server = await asyncio.start_server(handle, "0.0.0.0", port)
            PORT = port
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit("Could not find a free port to run on.")
    print("\n  ROAR RUMBLE is running!\n")
    print(f"  On this computer:  http://localhost:{PORT}")
    for ip in lan_ips():
        print(f"  On a phone/iPad:   http://{ip}:{PORT}")
    print("\n  The phone or iPad must be on the same Wi-Fi. Close this window to stop the game.\n", flush=True)
    if not args.no_browser:
        webbrowser.open(f"http://localhost:{PORT}")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
