// ============================================================
// Sketch & Shop — Client Application
// ============================================================

(function () {
  'use strict';

  // ── Canvas setup ────────────────────────────────────────────
  const canvas = document.getElementById('drawingCanvas');
  const ctx = canvas.getContext('2d');
  const wrapper = canvas.parentElement;

  let isDrawing = false;
  let currentTool = 'pen';
  let strokeColor = '#1a1a2e';
  let strokeWidth = 5;
  let lastX = 0;
  let lastY = 0;

  // Resize canvas to fill its wrapper at native resolution
  function resizeCanvas() {
    const rect = wrapper.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;

    // Save current drawing
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    // Restore drawing
    ctx.putImageData(imageData, 0, 0);

    // Re-apply context styles after resize
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  function initCanvas() {
    const rect = wrapper.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    // White background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }

  // Get pointer position relative to canvas
  function getPos(e) {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  function startDraw(e) {
    e.preventDefault();
    isDrawing = true;
    const pos = getPos(e);
    lastX = pos.x;
    lastY = pos.y;

    // Draw a dot for clicks/taps
    ctx.beginPath();
    ctx.arc(lastX, lastY, getActualWidth() / 2, 0, Math.PI * 2);
    ctx.fillStyle = currentTool === 'eraser' ? '#ffffff' : strokeColor;
    ctx.fill();
  }

  function draw(e) {
    if (!isDrawing) return;
    e.preventDefault();

    const pos = getPos(e);

    ctx.beginPath();
    ctx.moveTo(lastX, lastY);
    ctx.lineTo(pos.x, pos.y);
    ctx.strokeStyle = currentTool === 'eraser' ? '#ffffff' : strokeColor;
    ctx.lineWidth = getActualWidth();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    lastX = pos.x;
    lastY = pos.y;
  }

  function getActualWidth() {
    return currentTool === 'eraser' ? strokeWidth * 3 : strokeWidth;
  }

  function stopDraw() {
    isDrawing = false;
  }

  // Mouse events
  canvas.addEventListener('mousedown', startDraw);
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseup', stopDraw);
  canvas.addEventListener('mouseleave', stopDraw);

  // Touch events
  canvas.addEventListener('touchstart', startDraw, { passive: false });
  canvas.addEventListener('touchmove', draw, { passive: false });
  canvas.addEventListener('touchend', stopDraw);

  // Resize observer to handle panel resizes
  const resizeObserver = new ResizeObserver(() => {
    // Only resize if size actually changed significantly
    const rect = wrapper.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const newW = Math.round(rect.width * dpr);
    const newH = Math.round(rect.height * dpr);
    if (Math.abs(canvas.width - newW) > 2 || Math.abs(canvas.height - newH) > 2) {
      resizeCanvas();
    }
  });
  resizeObserver.observe(wrapper);

  // ── Toolbar controls ──────────────────────────────────────────
  const penBtn = document.getElementById('penBtn');
  const eraserBtn = document.getElementById('eraserBtn');
  const colorPicker = document.getElementById('colorPicker');
  const strokeWidthInput = document.getElementById('strokeWidth');
  const sizeValue = document.getElementById('sizeValue');
  const clearBtn = document.getElementById('clearBtn');

  penBtn.addEventListener('click', () => {
    currentTool = 'pen';
    penBtn.classList.add('active');
    eraserBtn.classList.remove('active');
    canvas.style.cursor = 'crosshair';
  });

  eraserBtn.addEventListener('click', () => {
    currentTool = 'eraser';
    eraserBtn.classList.add('active');
    penBtn.classList.remove('active');
    canvas.style.cursor = 'cell';
  });

  colorPicker.addEventListener('input', (e) => {
    strokeColor = e.target.value;
    // Switch to pen when color changes
    if (currentTool === 'eraser') {
      penBtn.click();
    }
  });

  strokeWidthInput.addEventListener('input', (e) => {
    strokeWidth = parseInt(e.target.value, 10);
    sizeValue.textContent = `${strokeWidth}px`;
  });

  clearBtn.addEventListener('click', () => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.offsetWidth, canvas.offsetHeight);
  });

  // ── UI state helpers ──────────────────────────────────────────
  const emptyState = document.getElementById('emptyState');
  const loadingState = document.getElementById('loadingState');
  const resultsContent = document.getElementById('resultsContent');
  const errorState = document.getElementById('errorState');
  const resultMarkdown = document.getElementById('resultMarkdown');
  const resultsHint = document.getElementById('resultsHint');
  const errorMessage = document.getElementById('errorMessage');

  function showState(state) {
    emptyState.classList.add('hidden');
    loadingState.classList.add('hidden');
    resultsContent.classList.add('hidden');
    errorState.classList.add('hidden');

    if (state === 'empty') emptyState.classList.remove('hidden');
    else if (state === 'loading') loadingState.classList.remove('hidden');
    else if (state === 'results') resultsContent.classList.remove('hidden');
    else if (state === 'error') errorState.classList.remove('hidden');
  }

  // ── Check if canvas has drawing ───────────────────────────────
  function canvasIsBlank() {
    const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 0; i < data.length; i += 4) {
      // If any pixel is not white/near-white, it's not blank
      if (data[i] < 240 || data[i + 1] < 240 || data[i + 2] < 240) {
        return false;
      }
    }
    return true;
  }

  // ── Find product ──────────────────────────────────────────────
  const findBtn = document.getElementById('findProductBtn');
  const searchAgainBtn = document.getElementById('searchAgainBtn');
  const retryBtn = document.getElementById('retryBtn');

  async function findProduct() {
    if (canvasIsBlank()) {
      // Pulse the canvas to indicate they need to draw
      const wrapper = canvas.parentElement;
      wrapper.style.borderColor = '#ef4444';
      wrapper.style.boxShadow = '0 0 0 3px rgba(239,68,68,0.2)';
      setTimeout(() => {
        wrapper.style.borderColor = '';
        wrapper.style.boxShadow = '';
      }, 1500);
      return;
    }

    // Get canvas image as PNG base64
    const imageData = canvas.toDataURL('image/png');

    findBtn.disabled = true;
    showState('loading');
    resultsHint.textContent = 'Claude is searching…';
    resultMarkdown.innerHTML = '';

    let fullText = '';

    try {
      const response = await fetch('/api/find-product', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageData }),
      });

      if (!response.ok) {
        throw new Error(`Server error: ${response.status}`);
      }

      // Show results panel early so text can stream in
      showState('results');
      resultsHint.textContent = 'Streaming results…';

      // Read SSE stream
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop(); // Keep incomplete line

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const jsonStr = line.slice(6).trim();
          if (!jsonStr) continue;

          let event;
          try {
            event = JSON.parse(jsonStr);
          } catch {
            continue;
          }

          if (event.type === 'text') {
            fullText += event.content;
            // Re-render markdown as text streams in
            resultMarkdown.innerHTML = marked.parse(fullText);
            // Auto-scroll to bottom of results
            resultMarkdown.parentElement.scrollTop = resultMarkdown.scrollHeight;
          } else if (event.type === 'done') {
            resultsHint.textContent = 'Results found via web search';
          } else if (event.type === 'error') {
            throw new Error(event.message);
          }
        }
      }

      if (!fullText) {
        throw new Error('No response received. Please try again.');
      }

      showState('results');
      resultsHint.textContent = 'Results found';

    } catch (err) {
      console.error('Error finding product:', err);
      errorMessage.textContent = err.message || 'Something went wrong. Please try again.';
      showState('error');
      resultsHint.textContent = 'Error occurred';
    } finally {
      findBtn.disabled = false;
    }
  }

  findBtn.addEventListener('click', findProduct);

  searchAgainBtn.addEventListener('click', () => {
    showState('empty');
    resultsHint.textContent = 'Results will appear here';
  });

  retryBtn.addEventListener('click', findProduct);

  // ── Init ──────────────────────────────────────────────────────
  // Wait for layout to settle before sizing canvas
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      initCanvas();
    });
  });

  // Configure marked options
  if (typeof marked !== 'undefined') {
    marked.setOptions({
      breaks: true,
      gfm: true,
    });
  }
})();
