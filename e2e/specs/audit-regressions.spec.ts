import { test, expect } from '@playwright/test';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { PDFDocument } = require('../../frontend/node_modules/pdf-lib') as typeof import('pdf-lib');

test.describe('Audit Regression Suite (Milestone 7)', () => {
  test('12 MP (4032x3024) photo converts 100% locally without cloud requests', async ({ page }) => {
    let cloudTriggered = false;
    page.on('request', (req) => {
      if (req.url().includes('/api/v1/conversions')) {
        cloudTriggered = true;
      }
    });

    await page.goto('/jpg-to-pdf');

    // Generate a real 4032x3024 JPEG inside browser memory and upload it via file input
    const jpegBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 4032;
      canvas.height = 3024;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(200, 200, 1200, 800);
      }
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
      if (!blob) throw new Error('Failed to create 12MP JPEG');
      const buf = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      return btoa(binary);
    });

    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles([
      {
        name: 'phone-12mp.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from(jpegBase64, 'base64'),
      },
    ]);

    const convertBtn = page.getByRole('button', { name: /convert to pdf/i });
    await expect(convertBtn).toBeEnabled();
    await convertBtn.click();

    const downloadLink = page.getByRole('link', { name: /download pdf/i });
    await expect(downloadLink).toBeVisible({ timeout: 25000 });
    expect(cloudTriggered).toBe(false);
  });

  test('WebP image converts to a non-blank PDF and is accepted by input', async ({ page }) => {
    await page.goto('/jpg-to-pdf');

    const fileInput = page.locator('input[type="file"]');
    const acceptAttr = await fileInput.getAttribute('accept');
    expect(acceptAttr).toContain('image/webp');

    const webpBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 400;
      canvas.height = 300;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#2563eb';
        ctx.fillRect(0, 0, 400, 300);
      }
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.9));
      if (!blob) throw new Error('WebP export unsupported');
      const buf = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      return btoa(binary);
    });

    await fileInput.setInputFiles([
      {
        name: 'sample.webp',
        mimeType: 'image/webp',
        buffer: Buffer.from(webpBase64, 'base64'),
      },
    ]);

    await page.getByRole('button', { name: /convert to pdf/i }).click();

    const downloadLink = page.getByRole('link', { name: /download pdf/i });
    await expect(downloadLink).toBeVisible({ timeout: 15000 });

    const href = await downloadLink.getAttribute('href');
    expect(href).toBeTruthy();

    const { pdfBase64, pdfBytesLen } = await page.evaluate(async (blobUrl) => {
      const res = await fetch(blobUrl);
      const buf = new Uint8Array(await res.arrayBuffer());

      // Extract the embedded JPEG stream (FFD8..FFD9) and verify blue pixels render
      let start = -1;
      let end = -1;
      for (let i = 0; i < buf.length - 1; i++) {
        if (start === -1 && buf[i] === 0xff && buf[i + 1] === 0xd8) start = i;
        if (start !== -1 && buf[i] === 0xff && buf[i + 1] === 0xd9) end = i + 2;
      }
      if (start === -1 || end === -1) {
        throw new Error('No embedded JPEG image found in WebP-converted PDF');
      }
      const jpgBlob = new Blob([buf.slice(start, end)], { type: 'image/jpeg' });
      const imgUrl = URL.createObjectURL(jpgBlob);
      try {
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('Failed to decode embedded JPEG'));
          img.src = imgUrl;
        });
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D unavailable');
        ctx.drawImage(img, 0, 0);
        const pixel = ctx.getImageData(Math.floor(img.width / 2), Math.floor(img.height / 2), 1, 1).data;
        if (pixel[2] <= 150 || pixel[0] >= 100) {
          throw new Error(`Expected blue WebP pixels in PDF, got rgb(${pixel[0]},${pixel[1]},${pixel[2]})`);
        }
      } finally {
        URL.revokeObjectURL(imgUrl);
      }
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      return { pdfBase64: btoa(binary), pdfBytesLen: buf.byteLength };
    }, href as string);

    const parsedPdf = await PDFDocument.load(Buffer.from(pdfBase64, 'base64'));
    expect(parsedPdf.getPageCount()).toBe(1);

    // Must not be a 583-byte empty PDF
    expect(pdfBytesLen).toBeGreaterThan(1000);
  });

  test('Compress PDF visibly shrinks an image-heavy PDF', async ({ page }) => {
    // Step 1: Generate an uncompressed PNG-based PDF via /png-to-pdf first
    await page.goto('/png-to-pdf');

    const pngBase64 = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 800;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const imgData = ctx.createImageData(1000, 800);
        const data = imgData.data;
        // Deterministic pseudo-random photo-like texture so PNG/JPEG starts > 100 KB
        let seed = 1337;
        for (let i = 0; i < data.length; i += 4) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          data[i] = (seed >>> 16) & 0xff;
          data[i + 1] = (seed >>> 8) & 0xff;
          data[i + 2] = seed & 0xff;
          data[i + 3] = 255;
        }
        ctx.putImageData(imgData, 0, 0);
      }
      const jpegBlob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.95));
      if (!jpegBlob) throw new Error('JPEG creation failed');
      const buf = new Uint8Array(await jpegBlob.arrayBuffer());
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      return btoa(binary);
    });

    await page.locator('input[type="file"]').setInputFiles([
      {
        name: 'heavy-scan.jpg',
        mimeType: 'image/jpeg',
        buffer: Buffer.from(pngBase64, 'base64'),
      },
    ]);

    await page.getByRole('button', { name: /convert to pdf/i }).click();
    const firstDownload = page.getByRole('link', { name: /download pdf/i });
    await expect(firstDownload).toBeVisible({ timeout: 20000 });
    const rawHref = await firstDownload.getAttribute('href');
    const rawPdfBase64 = await page.evaluate(async (blobUrl) => {
      const res = await fetch(blobUrl);
      const buf = new Uint8Array(await res.arrayBuffer());
      let binary = '';
      for (let i = 0; i < buf.length; i++) binary += String.fromCharCode(buf[i]);
      return btoa(binary);
    }, rawHref as string);
    const rawPdfBuffer = Buffer.from(rawPdfBase64, 'base64');

    // Step 2: Compress that heavy PDF on /compress-pdf
    await page.goto('/compress-pdf');
    await page.locator('input[type="file"]').setInputFiles([
      {
        name: 'heavy-scan.pdf',
        mimeType: 'application/pdf',
        buffer: rawPdfBuffer,
      },
    ]);

    await page.getByRole('button', { name: /maximum/i }).click();
    await page.getByRole('button', { name: /compress pdf/i }).click();

    const downloadLink = page.getByRole('link', { name: /download pdf/i });
    await expect(downloadLink).toBeVisible({ timeout: 20000 });

    const href = await downloadLink.getAttribute('href');
    const compressedLen = await page.evaluate(async (blobUrl) => {
      const res = await fetch(blobUrl);
      const buf = await res.arrayBuffer();
      return buf.byteLength;
    }, href as string);

    expect(compressedLen).toBeLessThan(rawPdfBuffer.byteLength);
  });

  test('Keyboard users can tab to Browse Files input on tool page', async ({ page }) => {
    await page.goto('/jpg-to-pdf');

    const fileInput = page.locator('input[type="file"]');
    let reachedFileInput = false;

    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('Tab');
      const isFocused = await fileInput.evaluate((el) => document.activeElement === el);
      if (isFocused) {
        reachedFileInput = true;
        break;
      }
    }

    expect(reachedFileInput).toBe(true);
  });
});
