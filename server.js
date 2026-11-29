const express = require('express');
const cors = require('cors');
const path = require('path');
require('dotenv').config();

const configHandler = require('./api/config');
const enquiryHandler = require('./api/enquiry');

const app = express();
const PORT = process.env.PORT || 3000;

// Enable CORS and request body parsing with safe size limits
app.use(cors());
app.use(express.json({ limit: '16kb' }));
app.use(express.urlencoded({ extended: true, limit: '16kb' }));

// Handle malformed JSON payloads cleanly
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({
      success: false,
      message: 'Invalid JSON request body.'
    });
  }
  return next(err);
});

// Mount API routes sharing the exact Vercel Serverless Function handlers
app.all('/api/config', configHandler);
app.all('/api/enquiry', enquiryHandler);

// Serve static website files from current directory
app.use(express.static(__dirname));

// Fallback route to serve index.html for unknown GET paths
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`==================================================`);
    console.log(` Karthikeyan Foundations Server is running!`);
    console.log(` Local URL: http://localhost:${PORT}`);
    console.log(`==================================================`);
  });
}

module.exports = app;
