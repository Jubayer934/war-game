// একটাই server: website আর লাইভ খেলা (WebSocket)
const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');
const rooms = require('./game/rooms');
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const server = http.createServer((req, res) => {
  let url;
  try {
    url = decodeURIComponent(req.url.split('?')[0]);
    if (url.includes('\0')) throw new Error('null byte');
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (url === '/') url = '/index.html';

  const file = path.join(PUBLIC, path.normalize(url));
  if (!file.startsWith(PUBLIC + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, maxPayload: 1024 });

// client চায়:
//   create {players, name} | join {code, name} | rejoin {code, token} | leave | start
//   name {name} | settings {minutes, slots} | lobby
//   buy | army {type, b} | order {b, order, target}
wss.on('connection', (ws) => {
  let room = null;
  const conn = {
    send: (msg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); },
    close: () => ws.close(),
  };
  const fail = (why) => conn.send({ t: 'fail', why });
  const leave = (byChoice) => {
    room?.drop(conn, byChoice);
    room = null;
  };

  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('close', () => leave(false));
  const handle = (msg) => {
    const find = () => rooms.rooms.get(String(msg.code).toUpperCase());

    if (msg?.t === 'create') {
      leave(true);
      const made = rooms.create(msg.players);
      if (!made) return fail('busy');
      room = made;
      room.join(conn, msg.name);
    } else if (msg?.t === 'join') {
      leave(true);
      const found = find();
      if (!found) return fail('none');
      if (found.join(conn, msg.name)) room = found;
      else fail(found.playing ? 'playing' : 'full');
    } else if (msg?.t === 'rejoin') {
      const found = find();
      if (found !== room) leave(true);
      if (found?.rejoin(conn, msg.token)) room = found;
      else fail('expired');
    } else if (msg?.t === 'leave') {
      leave(true);
      conn.send({ t: 'left' });
    } else if (msg?.t === 'start') {
      room?.start(conn);
    } else if (msg?.t === 'name') {
      room?.rename(conn, msg.name);
    } else if (msg?.t === 'settings') {
      room?.configure(conn, msg);
    } else if (msg?.t === 'lobby') {
      room?.toLobby(conn);
    } else if (msg) {
      room?.act(conn, msg);
    }
  };
  // কোনো একটা ভুল বা বানানো বার্তায় পুরো server যেন বন্ধ না হয়
  ws.on('message', (data) => {
    try {
      handle(JSON.parse(data));
    } catch (err) {
      console.warn('ভুল বার্তা বাদ:', err.message);
    }
  });
  conn.send({ t: 'hello', rules: rooms.RULES });
});

// হঠাৎ কেটে যাওয়া সংযোগ ধরা (ফোনে internet চলে গেলে)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 10000);

server.listen(PORT, '0.0.0.0', () => {
  console.log(`war-game চলছে: http://localhost:${PORT}`);
});
