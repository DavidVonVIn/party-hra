'use strict';
// Adresy, na ktorých hru nájdu telefóny v tej istej sieti.
const os = require('os');
const fs = require('fs');

const VIRTUAL = /(vethernet|virtualbox|vmware|vmnet|docker|br-|veth|wsl|hyper-v|tailscale|zerotier|utun|tun|tap|vpn|loopback|bluetooth)/i;

function score(name, ip) {
  let n = 0;
  if (/^192\.168\./.test(ip)) n += 30;
  else if (/^10\./.test(ip)) n += 20;
  else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) n += 10;
  if (/^192\.168\.56\./.test(ip)) n -= 25; // bežná sieť VirtualBoxu
  if (/(wi-?fi|wlan|wlp|en0|eth|enp|ethernet)/i.test(name)) n += 5;
  if (VIRTUAL.test(name)) n -= 50;
  return n;
}

function lanAddresses(ifaces = os.networkInterfaces()) {
  const list = [];
  for (const [name, addrs] of Object.entries(ifaces)) {
    for (const a of addrs || []) {
      if (a.internal || (a.family !== 'IPv4' && a.family !== 4) || a.address.startsWith('169.254.')) continue;
      list.push({ name, ip: a.address, score: score(name, a.address) });
    }
  }
  return list.sort((a, b) => b.score - a.score);
}

const inDocker = () => fs.existsSync('/.dockerenv');

function urls(port) {
  const own = (process.env.PUBLIC_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//.test(own)) return [own];
  if (inDocker()) return []; // vnútri kontajnera skutočnú adresu počítača nevidno
  return lanAddresses().map((a) => `http://${a.ip}${port === 80 ? '' : ':' + port}`);
}

module.exports = { lanAddresses, urls };
