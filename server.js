const express = require('express');
const net = require('net');
const app = express();
const startedAt = Date.now();

app.get('/', (req, res) => res.send('ok'));

app.get('/status', (req, res) => res.json({
  status: 'ok',
  uptime_s: Math.round((Date.now() - startedAt) / 1000),
  node: process.version,
  port: process.env.PORT || null
}));

// Dual-source egress geo: ip-api + ipinfo, same pattern as Excalibase probe
app.get('/egress', async (req, res) => {
  const out = {};
  try {
    const r = await fetch('http://ip-api.com/json/?fields=status,country,countryCode,regionName,city,isp,org,as,query', { signal: AbortSignal.timeout(10000) });
    out.ip_api = await r.json();
  } catch (e) { out.ip_api = { error: String(e && e.message || e) }; }
  try {
    const r = await fetch('https://ipinfo.io/json', { signal: AbortSignal.timeout(10000) });
    out.ipinfo = await r.json();
  } catch (e) { out.ipinfo = { error: String(e && e.message || e) }; }
  res.json(out);
});

// Raw TCP reachability: does the container egress deliver app data on the port?
// e.g. /tcp?host=nz.woairenqi.eu.cc&port=11111
app.get('/tcp', (req, res) => {
  const host = req.query.host || 'nz.woairenqi.eu.cc';
  const port = parseInt(req.query.port || '11111', 10);
  const t0 = Date.now();
  let received = 0;
  let done = false;
  const finish = (obj) => { if (!done) { done = true; res.json(obj); } };
  const sock = net.connect({ host, port, timeout: 8000 });
  sock.on('connect', () => {
    // wait briefly for a server greeting / any bytes, like the Excalibase /tcp check
    setTimeout(() => {
      sock.destroy();
      finish({ host, port, connected: true, dataReceived: received > 0, bytes: received, ms: Date.now() - t0 });
    }, 3000);
  });
  sock.on('data', (d) => { received += d.length; });
  sock.on('timeout', () => { sock.destroy(); finish({ host, port, connected: false, error: 'timeout', ms: Date.now() - t0 }); });
  sock.on('error', (e) => finish({ host, port, connected: false, error: String(e && e.message || e), ms: Date.now() - t0 }));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Listening on ${PORT}`));
