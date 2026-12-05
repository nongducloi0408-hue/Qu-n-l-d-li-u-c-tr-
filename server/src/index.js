import express from 'express';
import cors from 'cors';
import fs from 'fs';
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

function isOriginAllowed(origin) {
  if (!origin || config.clientOrigins === '*') return true;
  const cleanOrigin = origin.replace(/\/+$/, '');
  if (!Array.isArray(config.clientOrigins)) return false;

  return config.clientOrigins.some((pattern) => {
    if (pattern === '*') return true;
    if (pattern === cleanOrigin) return true;
    // Hỗ trợ wildcard tên miền phụ (ví dụ: https://*.vercel.app hoặc https://*.netlify.app)
    if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      return new RegExp(`^${escaped}$`, 'i').test(cleanOrigin);
    }
    return false;
  });
}

const corsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      return callback(null, true);
    }
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: true,
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'quan-ly-cu-tru-ca-phuong-quyet-thang',
    unit: 'CÔNG AN TỈNH THÁI NGUYÊN - CÔNG AN PHƯỜNG QUYẾT THẮNG',
    dbClient: config.dbClient,
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/areas', areaRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/households', householdRoutes);
app.use('/api/residents', residentRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/admin', adminRoutes);

// Phục vụ bản build React tĩnh nếu chạy chế độ production một cổng
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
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
  console.error('Lỗi máy chủ:', err);
  res.status(500).json({ message: 'Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.' });
});

async function bootstrap() {
  await createSchema();
  await seedDatabase({ reset: false });

  app.listen(config.port, '0.0.0.0', () => {
    console.log(
      `[CÔNG AN PHƯỜNG QUYẾT THẮNG] API Quản lý Cư trú (${config.dbClient}) đang chạy tại http://localhost:${config.port}`
    );
  });
}

bootstrap().catch((err) => {
  console.error('Không thể khởi động máy chủ:', err);
  process.exit(1);
});
