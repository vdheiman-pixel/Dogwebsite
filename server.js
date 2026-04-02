import Anthropic from '@anthropic-ai/sdk';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const client = new Anthropic();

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
  console.log(`   Open: http://localhost:${PORT}\n`);
});
