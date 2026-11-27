const http = require('http');
const fs = require('fs');
const net = require('net');

const CAR_PORT = 8726;
let tcp = null;
let currentIp = '';
let isConnected = false;

function disconnectCar() {
  isConnected = false;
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
    console.log(`✅ 已成功連上遙控車 ${ip}:${CAR_PORT}`);
    callback(null);
  });

  socket.on('timeout', () => {
    if (settled) return;
    settled = true;
    disconnectCar();
    callback(new Error('連線逾時，請檢查 IP 或遙控車電源'));
  });

  socket.on('error', (err) => {
    if (settled) return;
    settled = true;
    disconnectCar();
    callback(err);
  });

  socket.on('close', () => {
    if (isConnected) {
      console.log(`⚠️ 與 ${currentIp} 連線已中斷`);
      isConnected = false;
    }
  });
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (url.pathname === '/connect') {
    const ip = (url.searchParams.get('ip') || '').trim();
    if (!ip) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: '請輸入有效 IP' }));
    }
    connectCar(ip, (err) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (err) {
        res.end(JSON.stringify({ ok: false, error: err.message }));
      } else {
        res.end(JSON.stringify({ ok: true, ip }));
      }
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
    const l = url.searchParams.get('l') || 0;
    const r = url.searchParams.get('r') || 0;
    if (tcp && isConnected && !tcp.destroyed) {
      tcp.write(`M:${l},${r}\n`);
    }
    res.writeHead(200);
    return res.end('OK');
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(fs.readFileSync('./index.html'));
}).listen(3000, '0.0.0.0', () => {
  console.log('🚀 伺服器已啟動：請用手機瀏覽器打開 http://192.168.1.1:3000');
});