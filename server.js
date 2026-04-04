import Anthropic from '@anthropic-ai/sdk';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import Database from 'better-sqlite3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const client = new Anthropic();

// ── Database setup ──────────────────────────────────────────────────
const db = new Database(path.join(__dirname, 'subscriptions.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    vendor TEXT,
    category TEXT NOT NULL DEFAULT 'Other',
    cost REAL NOT NULL,
    billing_cycle TEXT NOT NULL DEFAULT 'monthly',
    renewal_date TEXT,
    annual_option_cost REAL,
    notes TEXT,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )
`);

// ── Subscription helpers ────────────────────────────────────────────

/** Normalise any billing cycle to a monthly equivalent cost */
function toMonthly(cost, billing_cycle) {
  switch (billing_cycle) {
    case 'weekly':     return (cost * 52) / 12;
    case 'monthly':    return cost;
    case 'quarterly':  return cost / 3;
    case 'annual':     return cost / 12;
    case 'one-time':   return 0;
    default:           return cost;
  }
}

/** Compute insights: duplicates, overpay savings, upcoming renewals */
function computeInsights(subs) {
  const active = subs.filter(s => s.active);

  // Duplicate detection: 2+ active subs in same category
  const byCategory = {};
  for (const s of active) {
    if (!byCategory[s.category]) byCategory[s.category] = [];
    byCategory[s.category].push(s);
  }
  const duplicates = Object.entries(byCategory)
    .filter(([, list]) => list.length > 1)
    .map(([category, list]) => ({ category, subscriptions: list }));

  // Overpay: monthly billing when annual option is cheaper
  const overpayAlerts = active
    .filter(s => s.billing_cycle === 'monthly' && s.annual_option_cost > 0)
    .map(s => {
      const currentYearly = s.cost * 12;
      const savings = currentYearly - s.annual_option_cost;
      return { ...s, currentYearly, savings };
    })
    .filter(s => s.savings > 0)
    .sort((a, b) => b.savings - a.savings);

  // Renewals in next 30 days
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const upcomingRenewals = active
    .filter(s => s.renewal_date)
    .map(s => ({ ...s, renewalDate: new Date(s.renewal_date) }))
    .filter(s => s.renewalDate >= now && s.renewalDate <= in30)
    .sort((a, b) => a.renewalDate - b.renewalDate);

  // Totals
  const totalMonthly = active.reduce((sum, s) => sum + toMonthly(s.cost, s.billing_cycle), 0);
  const totalAnnual = totalMonthly * 12;
  const potentialSavings = overpayAlerts.reduce((sum, s) => sum + s.savings, 0);

  return { duplicates, overpayAlerts, upcomingRenewals, totalMonthly, totalAnnual, potentialSavings };
}

// ── Subscription API routes ─────────────────────────────────────────

app.get('/api/subscriptions', (req, res) => {
  const subs = db.prepare('SELECT * FROM subscriptions ORDER BY active DESC, name ASC').all();
  const insights = computeInsights(subs);
  res.json({ subscriptions: subs, insights });
});

app.post('/api/subscriptions', (req, res) => {
  const { name, vendor, category, cost, billing_cycle, renewal_date, annual_option_cost, notes } = req.body;
  if (!name || cost == null || !category || !billing_cycle) {
    return res.status(400).json({ error: 'name, cost, category, and billing_cycle are required' });
  }
  const stmt = db.prepare(`
    INSERT INTO subscriptions (name, vendor, category, cost, billing_cycle, renewal_date, annual_option_cost, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    name.trim(),
    vendor?.trim() || null,
    category,
    parseFloat(cost),
    billing_cycle,
    renewal_date || null,
    annual_option_cost ? parseFloat(annual_option_cost) : null,
    notes?.trim() || null,
  );
  const sub = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(result.lastInsertRowid);
  res.status(201).json(sub);
});

app.put('/api/subscriptions/:id', (req, res) => {
  const { id } = req.params;
  const { name, vendor, category, cost, billing_cycle, renewal_date, annual_option_cost, notes, active } = req.body;
  const existing = db.prepare('SELECT id FROM subscriptions WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Subscription not found' });

  db.prepare(`
    UPDATE subscriptions
    SET name = ?, vendor = ?, category = ?, cost = ?, billing_cycle = ?,
        renewal_date = ?, annual_option_cost = ?, notes = ?, active = ?
    WHERE id = ?
  `).run(
    name.trim(),
    vendor?.trim() || null,
    category,
    parseFloat(cost),
    billing_cycle,
    renewal_date || null,
    annual_option_cost ? parseFloat(annual_option_cost) : null,
    notes?.trim() || null,
    active ? 1 : 0,
    id,
  );
  const sub = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(id);
  res.json(sub);
});

app.delete('/api/subscriptions/:id', (req, res) => {
  const { id } = req.params;
  const existing = db.prepare('SELECT id FROM subscriptions WHERE id = ?').get(id);
  if (!existing) return res.status(404).json({ error: 'Subscription not found' });
  db.prepare('DELETE FROM subscriptions WHERE id = ?').run(id);
  res.json({ ok: true });
});

// ── Sketch & Shop API route ─────────────────────────────────────────

app.post('/api/find-product', async (req, res) => {
  const { imageData } = req.body;

  if (!imageData) {
    return res.status(400).json({ error: 'No image data provided' });
  }

  // Set up Server-Sent Events for streaming
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const sendEvent = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const base64Data = imageData.replace(/^data:image\/\w+;base64,/, '');

    const messages = [
      {
        role: 'user',
        content: [
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/png',
              data: base64Data,
            },
          },
          {
            type: 'text',
            text: `I drew something in this image. Please analyze my drawing carefully and help me find this product to buy.

Your task:
1. Identify exactly what I drew — be as specific as possible about the product, style, and type
2. Use web search to find real, current products matching my drawing
3. List specific retailers where I can buy it, with direct product URLs where possible
4. Include realistic price ranges

Format your response in clean markdown with these sections:

## 🎨 What You Drew
[Be specific — e.g. "A leather messenger bag with front buckle closure" not just "a bag"]

## 📦 About This Product
[2-3 sentence description of this type of product]

## 🛒 Where to Buy
[For each retailer, include:]
- **Retailer name** — [product name] — [price range] — [URL if available]

## 💰 Price Range
[Budget / Mid-range / Premium options with approximate prices]

## 💡 Search Tips
[2-3 search terms the user can use to find this themselves]

Use web search to make sure the links and prices are current and real.`,
          },
        ],
      },
    ];

    // Streaming loop — handles pause_turn for server-side tool use
    let continueLoop = true;
    let maxContinuations = 8;

    while (continueLoop && maxContinuations > 0) {
      maxContinuations--;

      const stream = client.messages.stream({
        model: 'claude-opus-4-6',
        max_tokens: 4096,
        tools: [
          { type: 'web_search_20260209', name: 'web_search' },
        ],
        messages,
      });

      stream.on('text', (text) => {
        sendEvent({ type: 'text', content: text });
      });

      const message = await stream.finalMessage();

      if (message.stop_reason === 'end_turn') {
        continueLoop = false;
      } else if (message.stop_reason === 'pause_turn') {
        // Server-side tool loop hit its iteration limit — continue
        messages.push({ role: 'assistant', content: message.content });
      } else {
        continueLoop = false;
      }
    }

    sendEvent({ type: 'done' });
    res.end();
  } catch (error) {
    console.error('Claude API error:', error);
    sendEvent({
      type: 'error',
      message: error.message || 'Something went wrong. Please try again.',
    });
    res.end();
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🎨 Product Finder is running!`);
  console.log(`   Open: http://localhost:${PORT}`);
  console.log(`   Subscriptions: http://localhost:${PORT}/subscriptions.html\n`);
});
