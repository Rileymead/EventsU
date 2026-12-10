/**
 * Open EventU on a phone: `npm run phone`
 *
 * Builds the app, serves it on your network and prints a QR code: point the iPhone camera at it.
 *
 *   npm run phone                 same Wi-Fi: builds and serves the finished app (fast on phones)
 *   npm run phone -- --dev        same Wi-Fi, live dev server (edits reload on the phone)
 *   npm run phone -- --tunnel     any network: a temporary https://….trycloudflare.com link through
 *                                 Cloudflare (needs the free `cloudflared` program). Also lets you
 *                                 test "Add to Home Screen", which needs HTTPS.
 */
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { build, createServer, preview, type InlineConfig } from 'vite';
import QRCode from 'qrcode';

const PORT = 5173;
const args = new Set(process.argv.slice(2));
const dev = args.has('--dev');
const tunnel = args.has('--tunnel');
const win = process.platform === 'win32';

const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;

async function qr(url: string) {
  console.log(await QRCode.toString(url, { type: 'terminal', small: true }));
  console.log(`   ${bold(url)}\n`);
}

/** This computer's addresses on the local network, real Wi-Fi/Ethernet adapters first. */
function lanAddresses(): string[] {
  const virtual = /vEthernet|WSL|Hyper-V|VirtualBox|VMware|Docker|vbox|docker|br-|veth|utun|tailscale|zerotier|Loopback/i;
  const preferred = /Wi-?Fi|Wireless|WLAN|wlan|Ethernet|^en\d|^eth\d/i;
  const found: { addr: string; score: number }[] = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const privateRange = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      const score = (virtual.test(name) ? -10 : 0) + (preferred.test(name) ? 5 : 0) + (privateRange ? 2 : 0) + (a.address.startsWith('192.168.') ? 1 : 0);
      found.push({ addr: a.address, score });
    }
  }
  return found.sort((x, y) => y.score - x.score).map((f) => f.addr);
}

/** On Windows, say so if nothing allows phones through the firewall yet. */
function windowsFirewallHint() {
  if (!win) return;
  const ps = (cmd: string) => spawnSync('powershell', ['-NoProfile', '-Command', cmd], { encoding: 'utf8' }).stdout?.trim() ?? '';
  const rule = ps("Get-NetFirewallRule -DisplayName 'EventU phone testing' -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Enabled");
  const publicNet = ps("Get-NetConnectionProfile | Where-Object NetworkCategory -eq 'Public' | Select-Object -ExpandProperty Name");
  if (rule !== 'True') {
    console.log(yellow('   Windows Firewall will probably block the phone. Run this once (it asks for permission):'));
    console.log(`     ${bold('npm run phone:allow')}\n`);
  }
  if (publicNet) {
    console.log(yellow(`   Your network "${publicNet}" is set to Public, so Windows blocks other devices on it.`));
    console.log('   Settings > Network & internet > Wi-Fi > (your network) > Network profile type: Private\n');
  }
}

function startTunnel(): Promise<void> {
  return new Promise((resolve) => {
    const child = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], { stdio: ['ignore', 'pipe', 'pipe'] });
    let shown = false;
    const onData = (buf: Buffer) => {
      const m = buf.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
      if (m && !shown) {
        shown = true;
        console.log(bold('\n📱 Any network (HTTPS), scan with the iPhone camera:\n'));
        void qr(m[0]).then(() => {
          console.log(dim('   The link works until you stop this command. It can take ~20 s to start answering.'));
          console.log(dim('   Anyone with the link can open the app while it runs.\n'));
          resolve();
        });
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('error', () => {
      console.log(yellow('\n   --tunnel needs the free "cloudflared" program, which was not found. Install it with:'));
      console.log(`     ${bold(win ? 'winget install --id Cloudflare.cloudflared' : 'brew install cloudflared')}`);
      console.log('   then open a new terminal and run npm run phone -- --tunnel again.\n');
      resolve();
    });
    process.on('exit', () => child.kill());
  });
}

async function main() {
  const config: InlineConfig = {
    configFile: 'vite.config.ts',
    logLevel: 'warn',
    // Phones reach the app through this computer's address (and the tunnel's host name).
    server: { host: true, port: PORT, strictPort: true, allowedHosts: ['.trycloudflare.com'] },
    preview: { host: true, port: PORT, strictPort: true, allowedHosts: ['.trycloudflare.com'] },
  };

  try {
    if (dev) {
      const server = await createServer(config);
      await server.listen();
    } else {
      console.log(dim('Building the app…'));
      await build({ ...config, logLevel: 'error' });
      await preview(config);
    }
  } catch (err: any) {
    if (String(err?.message ?? err).includes(String(PORT))) {
      console.error(yellow(`Port ${PORT} is busy: stop the other "npm run dev" / "npm run phone" first, then try again.`));
      process.exit(1);
    }
    throw err;
  }

  console.log(`\n${bold('EventU is running')} ${dim(dev ? '(dev server, live reload)' : '(built app)')} · on this computer: http://localhost:${PORT}/\n`);

  const ips = lanAddresses();
  if (ips.length) {
    console.log(bold('📱 Same Wi-Fi, scan with the iPhone camera:\n'));
    await qr(`http://${ips[0]}:${PORT}/`);
    if (ips.length > 1) console.log(dim(`   If that doesn't load, try: ${ips.slice(1).map((ip) => `http://${ip}:${PORT}/`).join('  ')}\n`));
    console.log(dim('   The phone must be on the same Wi-Fi as this computer (not cellular, not a guest network).'));
    console.log(dim('   Not loading? Try: npm run phone -- --tunnel   (works from any network)\n'));
    windowsFirewallHint();
  } else {
    console.log(yellow('No network connection found. Use npm run phone -- --tunnel instead.\n'));
  }

  if (tunnel) await startTunnel();
  console.log(dim('Press Ctrl+C to stop.'));
}

void main();
