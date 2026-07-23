# Setup Guide — IT21 Final Lab (School / Lab Machine)

Steps to get the project running on a fresh Windows machine (school lab or
borrowed laptop).  Commands are for Windows PowerShell unless noted.

---

## 1. Prerequisites

Install these before starting (admin may be needed):

- **Git** — `winget install Git.Git`
- **PHP 8.5+** — https://windows.php.net/download/
- **Composer** — https://getcomposer.org/download/
- **Node.js** — https://nodejs.org/ (LTS)
- **MySQL 8.0** — MySQL Installer (select "MySQL Server" + "MySQL Workbench")

Make sure `git`, `php`, `composer`, `node`, and `npm` are in your PATH.

---

## 2. Clone the project

```powershell
cd C:\Users\<you>\Desktop   # or wherever you want the project
git clone https://github.com/chrlls/IT21_FinalProj.git
cd IT21_FinalProj
```

---

## 3. Install dependencies

```powershell
composer install
npm install
npm run build
```

---

## 4. Database setup

Launch MySQL as root (MySQL 8.0 Command Line Client, or via Workbench).

Generate a strong random password for the application user (run this in
PowerShell — the output is your real password):

```powershell
-join ((48..57)+(65..90)+(97..122)|Get-Random -Count 24|%{[char]$_})
```

Now create the database + user (replace `<PASSWORD>` with the generated
string):

```sql
CREATE DATABASE it21_finallab;
CREATE USER 'it21_finallab_user'@'localhost' IDENTIFIED BY '<PASSWORD>';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, DROP, REFERENCES
  ON it21_finallab.* TO 'it21_finallab_user'@'localhost';
FLUSH PRIVILEGES;
```

Confirm it worked:

```sql
SHOW GRANTS FOR 'it21_finallab_user'@'localhost';
```

---

## 5. Environment configuration

```powershell
copy .env.example .env
```

Edit `.env` and change these values:

| Key | Value to set |
|---|---|
| `APP_URL` | `https://<THIS-MACHINE-IP>:8443` |
| `DB_PASSWORD` | The same password you used in `CREATE USER` above |

_To find this machine's IP:_ `ipconfig | findstr "IPv4"` (usually `192.168.x.x`).

Generate the application encryption key:

```powershell
php artisan key:generate
```

---

## 6. Run database migrations

```powershell
php artisan migrate
```

This creates the tables (users, sessions, etc.).  The database is now ready.

---

## 7. TLS certificate (mkcert)

The app uses a self-signed TLS cert so login traffic is encrypted even on
the lab network.  The cert must be generated for **this machine's IP**.

### Install mkcert

```powershell
# If you have Chocolatey:
choco install mkcert

# Manual download:
#   1. Go to https://github.com/FiloSottile/mkcert/releases
#   2. Download mkcert-vX.X.X-windows-amd64.exe
#   3. Rename to mkcert.exe and put it somewhere in your PATH
```

### Generate and trust the certificate

```powershell
mkcert -install
mkdir certs
mkcert -cert-file certs\<THIS-MACHINE-IP>+2.pem `
       -key-file certs\<THIS-MACHINE-IP>+2-key.pem `
       <THIS-MACHINE-IP> localhost 127.0.0.1 ::1
```

Replace `<THIS-MACHINE-IP>` with the actual IP (e.g. `192.168.1.50`).
Typical output:

```
Created a new certificate valid for the following names:
 - "192.168.1.50"
 - "localhost"
 - "127.0.0.1"
 - "::1"
```

The `certs/` folder will now contain two files.

---

## 8. Create the TLS reverse proxy (server.cjs)

Create `server.cjs` in the project root with this content, updating the cert
filenames to match the IP you used above:

```javascript
const https = require('https');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CERT_DIR = path.join(__dirname, 'certs');
const TARGET_HOST = '127.0.0.1';
const TARGET_PORT = 8000;
const HTTPS_PORT = 8443;

const options = {
  key: fs.readFileSync(path.join(CERT_DIR, '<THIS-MACHINE-IP>+2-key.pem')),
  cert: fs.readFileSync(path.join(CERT_DIR, '<THIS-MACHINE-IP>+2.pem')),
};

const server = https.createServer(options, (req, res) => {
  const clientIp = req.socket.remoteAddress;
  const existingForwardedFor = req.headers['x-forwarded-for'];
  const xForwardedFor = existingForwardedFor
    ? existingForwardedFor + ', ' + clientIp
    : clientIp;

  const options = {
    hostname: TARGET_HOST,
    port: TARGET_PORT,
    path: req.url,
    method: req.method,
    headers: {
      ...req.headers,
      'X-Forwarded-For': xForwardedFor,
      'X-Forwarded-Proto': 'https',
      'X-Forwarded-Port': String(HTTPS_PORT),
    },
  };

  const proxyReq = http.request(options, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res, { end: true });
  });

  proxyReq.on('error', (err) => {
    console.error(`Proxy error for ${req.method} ${req.url}:`, err.message);
    res.writeHead(502);
    res.end('Bad Gateway');
  });

  req.pipe(proxyReq, { end: true });
});

server.listen(HTTPS_PORT, '0.0.0.0', () => {
  console.log(`HTTPS proxy listening on https://0.0.0.0:${HTTPS_PORT}`);
  console.log(`Forwarding to http://${TARGET_HOST}:${TARGET_PORT}`);
});
```

---

## 9. (Optional) Lock MySQL to loopback

On a school lab network, other students could try to connect to your MySQL
port.  Optional but recommended:

1. Open **C:\ProgramData\MySQL\MySQL Server 8.0\my.ini**
2. Under `[mysqld]`, add these two lines:
   ```
   bind-address = 127.0.0.1
   mysqlx_bind_address = 127.0.0.1
   ```
3. Save and restart MySQL:
   ```powershell
   Restart-Service MySQL80
   ```

---

## 10. Start the application

You need **two terminal windows** running at the same time.

**Terminal 1 — Laravel development server:**

```powershell
cd C:\Users\<you>\Desktop\IT21_FinalProj
php artisan serve --host=127.0.0.1 --port=8000
```

**Terminal 2 — TLS reverse proxy:**

```powershell
cd C:\Users\<you>\Desktop\IT21_FinalProj
node server.cjs
```

---

## 11. Verify it works

1. Open a browser on ANY machine on the same network
2. Go to `https://<THIS-MACHINE-IP>:8443/register`
3. Accept the self-signed cert warning (it's safe — this is your own cert)
4. Register a test account
5. Log out and log back in
6. (Optional) From another device like a phone or Kali VM, confirm the
   login page loads over HTTPS and that the TLS padlock shows — even
   though it says "Not secure" (self-signed), the traffic IS encrypted.

---

## 12. Troubleshooting

| Symptom | Likely fix |
|---|---|
| `php artisan serve` not found | PHP not in PATH, or run `composer install` first |
| `mkcert -install` fails | Run PowerShell as Administrator |
| `ERR_CONNECTION_REFUSED` on `https://...:8443` | `node server.cjs` not running, or firewall blocking port 8443 |
| `ERR_CERT_AUTHORITY_INVALID` | `mkcert -install` not run, or cert was generated for a different IP |
| Blank page / 500 error | Check `storage/logs/laravel.log` for the actual error |
| MySQL "Access denied" | `.env` `DB_PASSWORD` doesn't match what you set in `CREATE USER` |
