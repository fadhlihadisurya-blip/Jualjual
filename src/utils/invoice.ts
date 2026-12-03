import { PublicInvoice, SaleTransaction } from '../types';
import { formatRupiah } from './calculator';

const SAFE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/**
 * Generates a unique, human-readable invoice number compatible with Firestore document IDs.
 * Format: INV-YYYYMMDD-XXXXX (e.g., INV-20261203-7K4M9)
 */
export function generateUniqueInvoiceNumber(existingInvoiceNumbers: string[] = []): string {
  const existingSet = new Set(existingInvoiceNumbers.map((n) => n.toUpperCase()));
  const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');

  for (let attempt = 0; attempt < 15; attempt++) {
    let suffix = '';
    for (let i = 0; i < 5; i++) {
      const idx = Math.floor(Math.random() * SAFE_ALPHABET.length);
      suffix += SAFE_ALPHABET[idx];
    }
    const candidate = `INV-${dateStr}-${suffix}`;
    if (!existingSet.has(candidate)) {
      return candidate;
    }
  }

  return `INV-${dateStr}-${Date.now().toString(36).toUpperCase()}`;
}

/**
 * Converts a full SaleTransaction into a sanitized PublicInvoice (no PII, no HPP/profit).
 */
export function toPublicInvoice(transaction: SaleTransaction, ownerId: string): PublicInvoice {
  const publicInvoice: PublicInvoice = {
    invoiceNumber: transaction.invoiceNumber.trim().toUpperCase(),
    transactionId: transaction.id,
    ownerId,
    date: transaction.date,
    customerName: (transaction.customerName || 'Pelanggan Umum').trim().slice(0, 120),
    items: transaction.items.slice(0, 100).map((item) => ({
      productName: item.productName,
      quantity: item.quantity,
      sellingPrice: item.sellingPrice,
      subtotal: item.subtotal,
    })),
    totalAmount: transaction.totalAmount,
    paymentMethod: transaction.paymentMethod,
  };

  if (transaction.paymentMethod === 'Tunai' && typeof transaction.cashTendered === 'number') {
    publicInvoice.cashTendered = transaction.cashTendered;
  }
  if (transaction.paymentMethod === 'Tunai' && typeof transaction.changeAmount === 'number') {
    publicInvoice.changeAmount = transaction.changeAmount;
  }

  return publicInvoice;
}

/**
 * Converts a PublicInvoice into a SaleTransaction-compatible view object for InvoiceModal.
 */
export function publicInvoiceToViewTransaction(pub: PublicInvoice): SaleTransaction {
  return {
    id: pub.transactionId,
    invoiceNumber: pub.invoiceNumber,
    date: pub.date,
    customerName: pub.customerName,
    items: pub.items.map((i, idx) => ({
      productId: `item-${idx}`,
      productName: i.productName,
      quantity: i.quantity,
      sellingPrice: i.sellingPrice,
      unitCost: 0,
      subtotal: i.subtotal,
      subtotalModal: 0,
      profit: 0,
    })),
    totalAmount: pub.totalAmount,
    totalModal: 0,
    totalProfit: 0,
    paymentMethod: pub.paymentMethod,
    cashTendered: pub.cashTendered,
    changeAmount: pub.changeAmount,
  };
}

/**
 * Builds the direct website URL to verify/view an invoice by its unique number.
 */
export function getInvoiceShareUrl(invoiceNumber: string): string {
  if (typeof window === 'undefined') return `?invoice=${encodeURIComponent(invoiceNumber)}`;
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('invoice', invoiceNumber.trim().toUpperCase());
  return url.toString();
}

/**
 * Formats an invoice into a clean, readable WhatsApp message.
 */
export function buildWhatsAppInvoiceText(invoice: SaleTransaction | PublicInvoice): string {
  const formattedDate = new Date(invoice.date).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const itemLines = invoice.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.productName} (${item.quantity}x @ ${formatRupiah(item.sellingPrice)}) = *${formatRupiah(item.subtotal)}*`
    )
    .join('\n');

  const paymentLines =
    invoice.paymentMethod === 'Tunai' && typeof invoice.cashTendered === 'number'
      ? `\nTunai: ${formatRupiah(invoice.cashTendered)}\nKembalian: ${formatRupiah(invoice.changeAmount || 0)}`
      : '';

  const checkUrl = getInvoiceShareUrl(invoice.invoiceNumber);

  return [
    '*NOTA / INVOICE PEMBELIAN*',
    '*Paradise Buket & Gift (JualJual)*',
    '--------------------------------',
    `No. Invoice: *${invoice.invoiceNumber}*`,
    `Tanggal: ${formattedDate}`,
    `Pelanggan: ${invoice.customerName || 'Pelanggan Umum'}`,
    `Status: Lunas (${invoice.paymentMethod})`,
    '--------------------------------',
    '*Rincian Pesanan:*',
    itemLines,
    '--------------------------------',
    `*Total Tagihan: ${formatRupiah(invoice.totalAmount)}*${paymentLines}`,
    '',
    'Cek keaslian & detail invoice online:',
    checkUrl,
    '',
    'Terima kasih telah berbelanja!',
  ].join('\n');
}

/**
 * Normalizes Indonesian phone numbers for wa.me links (e.g. 0812... -> 62812...).
 */
function normalizeWhatsAppPhone(phone?: string): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

/**
 * Generates the wa.me share URL for the invoice.
 */
export function getWhatsAppShareLink(invoice: SaleTransaction | PublicInvoice): string {
  const text = encodeURIComponent(buildWhatsAppInvoiceText(invoice));
  const phone = 'customerPhone' in invoice ? normalizeWhatsAppPhone(invoice.customerPhone) : '';
  return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
}
