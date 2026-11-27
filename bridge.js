const http = require('http');
const fs = require('fs');
const net = require('net');

const CAR_PORT = 8726;
let tcp = null;
let currentIp = '';
let isConnected = false;
let lastWord = '';

function disconnectCar() {
  isConnected = false;
  lastWord = '';
  if (tcp) {
    tcp.removeAllListeners();
    tcp.destroy();
    tcp = null;
  }
}

function connectCar(ip, callback) {
  disconnectCar();
  currentIp = ip;
  const socket = new net.Socket();
  tcp = socket;
  let settled = false;

  socket.setTimeout(3000);
  socket.connect(CAR_PORT, ip, () => {
    if (settled) return;
    settled = true;
    socket.setTimeout(0);
    isConnected = true;
    console.log(`✅ Connected to car at ${ip}:${CAR_PORT}`);
    callback(null);
  });

  socket.on('data', (buf) => {
    console.log('📩 Car reply:', buf.toString().trim());
  });

  socket.on('timeout', () => {
    if (settled) return;
    settled = true;
    disconnectCar();
    callback(new Error('Connection timed out. Check car IP or battery power.'));
  });

  socket.on('error', (err) => {
    if (settled) return;
    settled = true;
    disconnectCar();
    callback(err);
  });

  socket.on('close', () => {
    if (isConnected) {
      console.log(`⚠️ Disconnected from ${currentIp}`);
      isConnected = false;
      lastWord = '';
    }
  });
}

// Map joystick (l, r) values to stock .ino commands (no trailing \n)
function mapToStockCommand(l, r) {
  if (Math.abs(l) < 30 && Math.abs(r) < 30) return 'stop';
  if (l > 0 && r > 0 && Math.abs(l - r) < 80) return 'forward';
  if (l < 0 && r < 0 && Math.abs(l - r) < 80) return 'backward';
  if (l > r) return 'rightTurn';
  return 'leftTurn';
}

http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }

  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/connect') {
    const ip = (url.searchParams.get('ip') || '').trim();
    if (!ip) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: 'Please enter a valid IP' }));
    }
    connectCar(ip, (err) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(err ? { ok: false, error: err.message } : { ok: true, ip }));
    });
    return;
  }

  if (url.pathname === '/disconnect') {
    disconnectCar();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true }));
  }

  if (url.pathname === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ connected: isConnected, ip: currentIp }));
  }

  if (url.pathname === '/cmd') {
    const l = Number(url.searchParams.get('l') || 0);
    const r = Number(url.searchParams.get('r') || 0);
    const word = mapToStockCommand(l, r);

    if (tcp && isConnected && !tcp.destroyed && (word !== lastWord || word === 'stop')) {
      lastWord = word;
      tcp.write(word);
      console.log(`📤 Sent: ${word}`);
    }
    res.writeHead(200);
    return res.end('OK');
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(fs.readFileSync('./index.html'));
}).listen(3000, '0.0.0.0', () => {
  console.log('🚀 Bridge running: http://localhost:3000 (LAN: http://192.168.1.1:3000)');
});
