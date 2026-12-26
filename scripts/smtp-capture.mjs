/**
 * Minimal local SMTP capture server for environments where Docker/Mailpit is not installed.
 * Listens on 127.0.0.1:1025 (SMTP) and 127.0.0.1:8025 (JSON API matching basic Mailpit reads),
 * writing captured emails to `.local/mail-capture/` (git-ignored). Development and testing ONLY.
 * Never exposes anything beyond loopback and never relays mail externally.
 */
import { createServer as createHttpServer } from 'node:http';
import { createServer as createTcpServer } from 'node:net';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const smtpPort = Number(process.env.SMTP_PORT ?? '1025');
const httpPort = Number(process.env.MAIL_CAPTURE_HTTP_PORT ?? '8025');
const outDir = path.resolve(process.cwd(), '.local/mail-capture');

mkdirSync(outDir, { recursive: true });

function storeMessage(envelope) {
  const id = crypto.randomUUID();
  const record = { id, receivedAt: new Date().toISOString(), ...envelope };
  writeFileSync(path.join(outDir, `${Date.now()}-${id}.json`), JSON.stringify(record, null, 2));
  return record;
}

function listMessages() {
  mkdirSync(outDir, { recursive: true });
  return readdirSync(outDir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .reverse()
    .map((file) => JSON.parse(readFileSync(path.join(outDir, file), 'utf8')));
}

const smtpServer = createTcpServer((socket) => {
  socket.setEncoding('utf8');
  let buffer = '';
  let inData = false;
  let dataLines = [];
  let from = '';
  let to = [];

  socket.write('220 localhost ToolCare Local SMTP Capture\r\n');

  const handleLine = (line) => {
    if (inData) {
      if (line === '.') {
        inData = false;
        const raw = dataLines.join('\r\n');
        const subjectMatch = raw.match(/^Subject:\s*(.+)$/im);
        storeMessage({
          from,
          to,
          subject: subjectMatch ? subjectMatch[1].trim() : '',
          raw,
        });
        dataLines = [];
        from = '';
        to = [];
        socket.write('250 2.0.0 Ok: queued locally\r\n');
      } else {
        dataLines.push(line.startsWith('..') ? line.slice(1) : line);
      }
      return;
    }

    const upper = line.toUpperCase();
    if (upper.startsWith('EHLO') || upper.startsWith('HELO')) {
      socket.write('250-localhost\r\n250 8BITMIME\r\n');
    } else if (upper.startsWith('MAIL FROM:')) {
      from = line.slice(10).trim().replace(/^<|>$/g, '');
      socket.write('250 Ok\r\n');
    } else if (upper.startsWith('RCPT TO:')) {
      to.push(line.slice(8).trim().replace(/^<|>$/g, ''));
      socket.write('250 Ok\r\n');
    } else if (upper === 'DATA') {
      inData = true;
      dataLines = [];
      socket.write('354 End data with <CR><LF>.<CR><LF>\r\n');
    } else if (upper === 'RSET') {
      from = '';
      to = [];
      dataLines = [];
      inData = false;
      socket.write('250 Ok\r\n');
    } else if (upper === 'NOOP') {
      socket.write('250 Ok\r\n');
    } else if (upper === 'QUIT') {
      socket.write('221 Bye\r\n');
      socket.end();
    } else {
      socket.write('250 Ok\r\n');
    }
  };

  socket.on('data', (chunk) => {
    buffer += chunk;
    let idx;
    while ((idx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, idx).replace(/\r$/, '');
      buffer = buffer.slice(idx + 1);
      handleLine(line);
    }
  });
});

const httpServer = createHttpServer((req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.method === 'GET' && req.url?.startsWith('/api/v1/messages')) {
    const messages = listMessages();
    res.end(JSON.stringify({ total: messages.length, messages }));
    return;
  }
  if (req.method === 'DELETE' && req.url === '/api/v1/messages') {
    rmSync(outDir, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    res.end(JSON.stringify({ ok: true }));
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found' }));
});

smtpServer.listen(smtpPort, '127.0.0.1', () => {
  console.log(`SMTP capture listening on 127.0.0.1:${smtpPort} (dir: ${outDir})`);
});
httpServer.listen(httpPort, '127.0.0.1', () => {
  console.log(`SMTP capture HTTP API listening on http://127.0.0.1:${httpPort}/api/v1/messages`);
});
