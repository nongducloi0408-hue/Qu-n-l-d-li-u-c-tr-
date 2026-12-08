import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { config } from './config.js';
import { createSchema } from './db/schema.js';
import { seedDatabase } from './db/init.js';
import authRoutes from './routes/auth.js';
import areaRoutes from './routes/areas.js';
import dashboardRoutes from './routes/dashboard.js';
import householdRoutes from './routes/households.js';
import residentRoutes from './routes/residents.js';
import eventRoutes from './routes/events.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

const cspDirectives = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  fontSrc: ["'self'", 'data:'],
  imgSrc: ["'self'", 'data:', 'blob:'],
  connectSrc: ["'self'"],
};
if (config.isOffline || !config.isProd) {
  // Không tự động nâng cấp HTTP -> HTTPS khi truy cập qua IP LAN nội bộ (http://192.168.x.x:4000)
  cspDirectives.upgradeInsecureRequests = null;
}

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    crossOriginOpenerPolicy: config.isOffline ? false : { policy: 'same-origin' },
    originAgentCluster: config.isOffline ? false : true,
    hsts: config.isOffline ? false : undefined,
    contentSecurityPolicy: {
      directives: cspDirectives,
    },
  })
);

function isOriginAllowed(origin, req) {
  if (!origin) return true;
  const cleanOrigin = origin.replace(/\/+$/, '');

  // Cho phép same-origin nếu chạy chung cổng production
  if (req) {
    const host = req.get('host');
    if (host) {
      const sameOriginHttp = `http://${host}`;
      const sameOriginHttps = `https://${host}`;
      if (cleanOrigin === sameOriginHttp || cleanOrigin === sameOriginHttps) {
        return true;
      }
    }
  }

  if (config.clientOrigins === '*') return true;
  if (!Array.isArray(config.clientOrigins) || config.clientOrigins.length === 0) return false;

  return config.clientOrigins.some((pattern) => {
    if (pattern === '*') return !config.isProd;
    if (pattern === cleanOrigin) return true;
    // Hỗ trợ wildcard tên miền phụ trong CLIENT_ORIGIN (ví dụ: https://*.vercel.app)
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp(`^${escaped}$`, 'i').test(cleanOrigin);
    }
    return false;
  });
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !isOriginAllowed(origin, req)) {
    return res.status(403).json({ message: 'Tên miền nguồn (Origin) không được phép truy cập.' });
  }
  const corsMiddleware = cors({
    origin: (reqOrigin, callback) => {
      if (isOriginAllowed(reqOrigin, req)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
    optionsSuccessStatus: 204,
  });
  return corsMiddleware(req, res, next);
});

app.use(express.json({ limit: '10mb' }));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'quan-ly-cu-tru-ca-phuong-quyet-thang',
    unit: 'CÔNG AN TỈNH THÁI NGUYÊN - CÔNG AN PHƯỜNG QUYẾT THẮNG',
    dbClient: config.dbClient,
    offlineMode: config.isOffline,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/areas', areaRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/households', householdRoutes);
app.use('/api/accommodations', householdRoutes);
app.use('/api/residents', residentRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// Phục vụ bản build React tĩnh khi chạy chế độ production / offline một cổng
const clientDist = path.resolve(__dirname, '../../client/dist');
const shouldServeStatic =
  (config.isProd || config.isOffline || process.env.SERVE_CLIENT !== 'false') &&
  fs.existsSync(clientDist);

if (shouldServeStatic) {
  app.use(express.static(clientDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use('/api/*', (req, res) => {
  res.status(404).json({ message: 'Không tìm thấy endpoint API.' });
});

app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'Dữ liệu gửi lên không đúng định dạng JSON.' });
  }
  console.error('Lỗi máy chủ:', err);
  return res.status(500).json({ message: 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.' });
});

function getLanIpv4Addresses() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const familyV4 = net.family === 'IPv4' || net.family === 4;
      if (familyV4 && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

async function bootstrap() {
  await createSchema();
  await seedDatabase({ reset: false });

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[CÔNG AN PHƯỜNG QUYẾT THẮNG] Hệ thống Quản lý Cư trú (${config.dbClient}${
        config.isOffline ? ' - OFFLINE' : ''
      }) đang chạy tại http://localhost:${config.port}`
    );
    if (config.dbClient === 'sqlite') {
      console.log(`[SQLite] Tệp dữ liệu cục bộ: ${config.dbPath}`);
    }
    const lanIps = getLanIpv4Addresses();
    if (lanIps.length > 0) {
      console.log(
        `[MẠNG NỘI BỘ LAN] Các máy khác cùng Wi-Fi/mạng LAN truy cập: ${lanIps
          .map((ip) => `http://${ip}:${config.port}`)
          .join('  |  ')}`
      );
    }
  });
}

bootstrap().catch((err) => {
  console.error('Không thể khởi động máy chủ:', err);
  process.exit(1);
});
