import { PublicInvoice, SaleTransaction } from '../types';
import { formatRupiah } from './calculator';

const BRAND_LOGO_PATH = '/assets/aistudio/photo_2026-11-01_17-27-01_f9a4aa07.jpg';
export const PUBLIC_WEBSITE_URL = 'https://jualjual.vercel.app/';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0 || (words.length === 1 && words[0] === '')) return [''];

  const lines: string[] = [];
  let currentLine = words[0];

  for (let i = 1; i < words.length; i++) {
    const word = words[i];
    const testLine = `${currentLine} ${word}`;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
    } else {
      lines.push(currentLine);
      currentLine = word;
    }
  }
  lines.push(currentLine);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renders a complete, crisp JPG invoice File suitable for sharing on WhatsApp or downloading.
 */
export async function generateInvoiceJpgFile(
  invoice: SaleTransaction | PublicInvoice
): Promise<File> {
  const width = 900;
  const padX = 52;
  const contentWidth = width - padX * 2;

  const logoImg = await loadImage(BRAND_LOGO_PATH);

  // Measure pass using temporary canvas
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  if (!mCtx) {
    throw new Error('Canvas 2D context is not available');
  }

  mCtx.font = '500 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const itemWrappedRows = invoice.items.map((item) => ({
    item,
    lines: wrapText(mCtx, item.productName, 360),
  }));

  const logoHeight = logoImg ? 150 : 64;
  const headerBlockHeight = logoHeight + 76;
  const customerPhone = 'customerPhone' in invoice && invoice.customerPhone ? invoice.customerPhone : '';
  const customerBoxHeight = customerPhone ? 124 : 102;
  const tableHeaderHeight = 46;
  const itemsHeight = itemWrappedRows.reduce(
    (sum, row) => sum + Math.max(48, row.lines.length * 26 + 22),
    0
  );
  const isCashWithChange =
    invoice.paymentMethod === 'Tunai' && typeof invoice.cashTendered === 'number';
  const totalsHeight = isCashWithChange ? 170 : 106;
  const footerHeight = 148;

  const totalHeight =
    48 + // top pad
    headerBlockHeight +
    28 +
    customerBoxHeight +
    32 +
    tableHeaderHeight +
    itemsHeight +
    28 +
    totalsHeight +
    32 +
    footerHeight +
    36; // bottom pad

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available');
  }

  // White background (required for JPEG)
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle outer frame
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 16, 16, width - 32, totalHeight - 32, 24);
  ctx.stroke();

  let y = 48;

  // 1. Logo or Store Title
  if (logoImg && logoImg.width > 0 && logoImg.height > 0) {
    const ratio = Math.min(340 / logoImg.width, 140 / logoImg.height);
    const drawW = logoImg.width * ratio;
    const drawH = logoImg.height * ratio;
    ctx.drawImage(logoImg, (width - drawW) / 2, y + (140 - drawH) / 2, drawW, drawH);
    y += 150;
  } else {
    ctx.fillStyle = '#0F172A';
    ctx.textAlign = 'center';
    ctx.font = '800 32px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText('Paradise Buket & Gift · JualJual', width / 2, y + 42);
    y += 64;
  }

  // Date on left, Status & Invoice number on right
  const formattedDate = new Date(invoice.date).toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  ctx.textAlign = 'right';
  ctx.fillStyle = '#047857';
  ctx.font = '700 17px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Lunas · ${invoice.paymentMethod}`, width - padX, y + 22);

  ctx.fillStyle = '#0F172A';
  ctx.font = '800 22px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
  ctx.fillText(invoice.invoiceNumber, width - padX, y + 52);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = '500 17px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(`Tanggal: ${formattedDate}`, padX, y + 52);

  y += 72;

  // Divider line
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  y += 28;

  // 2. Customer Info Card
  ctx.fillStyle = '#F8FAFC';
  drawRoundedRect(ctx, padX, y, contentWidth, customerBoxHeight, 16);
  ctx.fill();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('KEPADA PELANGGAN:', padX + 24, y + 32);

  ctx.fillStyle = '#1E293B';
  ctx.font = '700 22px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(invoice.customerName || 'Pelanggan Umum', padX + 24, y + 64);

  if (customerPhone) {
    ctx.fillStyle = '#475569';
    ctx.font = '500 16px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(`Telp: ${customerPhone}`, padX + 24, y + 92);
  }

  ctx.textAlign = 'right';
  ctx.fillStyle = '#94A3B8';
  ctx.font = '700 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('METODE PEMBAYARAN:', width - padX - 24, y + 32);

  ctx.fillStyle = '#1E293B';
  ctx.font = '700 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(invoice.paymentMethod, width - padX - 24, y + 64);

  y += customerBoxHeight + 32;

  // 3. Table Header
  ctx.fillStyle = '#64748B';
  ctx.font = '700 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('ITEM PRODUK', padX + 8, y + 24);
  ctx.textAlign = 'center';
  ctx.fillText('JML', padX + 430, y + 24);
  ctx.textAlign = 'right';
  ctx.fillText('HARGA SATUAN', padX + 610, y + 24);
  ctx.fillText('SUBTOTAL', width - padX - 8, y + 24);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y + 40);
  ctx.lineTo(width - padX, y + 40);
  ctx.stroke();

  y += tableHeaderHeight;

  // 4. Table Rows
  for (const { item, lines } of itemWrappedRows) {
    const rowHeight = Math.max(48, lines.length * 26 + 22);

    ctx.fillStyle = '#1E293B';
    ctx.font = '600 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'left';
    lines.forEach((line, idx) => {
      ctx.fillText(line, padX + 8, y + 30 + idx * 26);
    });

    ctx.fillStyle = '#475569';
    ctx.font = '500 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(item.quantity), padX + 430, y + 30);

    ctx.textAlign = 'right';
    ctx.fillText(formatRupiah(item.sellingPrice), padX + 610, y + 30);

    ctx.fillStyle = '#0F172A';
    ctx.font = '700 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillText(formatRupiah(item.subtotal), width - padX - 8, y + 30);

    ctx.strokeStyle = '#F1F5F9';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y + rowHeight);
    ctx.lineTo(width - padX, y + rowHeight);
    ctx.stroke();

    y += rowHeight;
  }

  y += 28;

  // 5. Totals Summary (Right-aligned)
  const summaryLeftX = width - padX - 380;
  const totalItemsQty = invoice.items.reduce((acc, i) => acc + i.quantity, 0);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  y += 32;

  ctx.font = '500 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = '#475569';
  ctx.textAlign = 'left';
  ctx.fillText('Total Item:', summaryLeftX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(`${totalItemsQty} Pcs`, width - padX - 8, y);
  y += 32;

  if (isCashWithChange && typeof invoice.cashTendered === 'number') {
    ctx.font = '500 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'left';
    ctx.fillText('Tunai Diterima:', summaryLeftX, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#0F172A';
    ctx.fillText(formatRupiah(invoice.cashTendered), width - padX - 8, y);
    y += 32;

    ctx.font = '700 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#047857';
    ctx.textAlign = 'left';
    ctx.fillText('Kembalian:', summaryLeftX, y);
    ctx.textAlign = 'right';
    ctx.fillText(formatRupiah(invoice.changeAmount || 0), width - padX - 8, y);
    y += 32;
  }

  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(summaryLeftX, y - 10);
  ctx.lineTo(width - padX, y - 10);
  ctx.stroke();

  y += 20;
  ctx.font = '800 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.fillText('Total Tagihan:', summaryLeftX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#4F46E5';
  ctx.fillText(formatRupiah(invoice.totalAmount), width - padX - 8, y);

  y += 44;

  // 6. Dashed Footer & Website Address
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(width - padX, y);
  ctx.stroke();
  ctx.restore();

  y += 36;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#475569';
  ctx.font = '600 17px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Terima kasih atas kepercayaan Anda berbelanja bersama kami.', width / 2, y);

  y += 30;
  ctx.fillStyle = '#334155';
  ctx.font = '500 16px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText('Cek keaslian invoice & lihat katalog produk kami di website:', width / 2, y);

  y += 28;
  ctx.fillStyle = '#4F46E5';
  ctx.font = '700 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(PUBLIC_WEBSITE_URL, width / 2, y);

  y += 30;
  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 14px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(
    `Nomor Unik: ${invoice.invoiceNumber} · Barang yang sudah dibeli tidak dapat ditukar/dikembalikan.`,
    width / 2,
    y
  );

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Gagal membuat file JPG invoice.'));
      },
      'image/jpeg',
      0.95
    );
  });

  const safeCode = invoice.invoiceNumber.replace(/[^a-zA-Z0-9_-]/g, '');
  return new File([blob], `Invoice-${safeCode}.jpg`, { type: 'image/jpeg' });
}

/**
 * Triggers a browser download for the given File/Blob.
 */
export function downloadInvoiceFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Checks whether the current browser/OS supports sharing File attachments natively (e.g. mobile WhatsApp).
 */
export function supportsNativeFileShare(): boolean {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare) {
    return false;
  }
  try {
    const dummy = new File([''], 'invoice.jpg', { type: 'image/jpeg' });
    return navigator.canShare({ files: [dummy] });
  } catch {
    return false;
  }
}
