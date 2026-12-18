const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const { getPool } = require('./db/mysql');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors({
  origin: '*',
  credentials: true
}));
app.use(morgan('dev'));
app.post(['/api/bookings', '/api/public/book', '/api/public/book-multi'], express.json({ limit: '6mb' }));
app.use(express.json());

// Routes
app.use('/api/payments', require('./routes/payments'));
app.use('/api/daybook', require('./routes/daybook').router);
app.use('/api/rooms', require('./routes/rooms'));
app.use('/api/guests', require('./routes/guests'));
app.use('/api/bookings', require('./routes/bookings'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/expenses', require('./routes/expenses'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/pricing', require('./routes/pricing'));
app.use('/api/public', require('./routes/public-booking'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', database: 'MySQL 8.0 (localhost:3306)', timestamp: new Date().toISOString() });
});

// Serve the built client and allow direct navigation to Angular routes.
const path = require('node:path');
const browser = path.resolve(__dirname, '../client/dist/client/browser');
app.use(express.static(browser, { index: false }));
app.get(/^\/(login|online-booking|dashboard|rooms|guests|bookings|daybook|finance|settings)?\/?$/, (req, res) => {
  res.set('Cache-Control', 'no-cache').sendFile(path.join(browser, 'index.html'));
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error: ' + err.message });
});

// Initialize MySQL pool and start server
getPool().then(() => {
  app.listen(PORT, () => {
    console.log(`LodgePro Enterprise API running on http://localhost:${PORT}`);
    console.log(`Connected to MySQL: localhost:3306 / lodge_db`);
  });
}).catch(err => {
  console.error('Failed to initialize MySQL Database:', err);
  process.exit(1);
});

module.exports = app;
