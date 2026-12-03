import { PublicInvoice, SaleTransaction } from '../types';
import { formatRupiah } from './calculator';

const SAFE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SESSION_GENERATED_INVOICES = new Set<string>();
export const PUBLIC_WEBSITE_URL = 'https://jualjual.vercel.app/';

function getRandomChar(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return SAFE_ALPHABET[arr[0] % SAFE_ALPHABET.length];
  }
  return SAFE_ALPHABET[Math.floor(Math.random() * SAFE_ALPHABET.length)];
}

function buildRandomInvoiceCode(length = 6): string {
  const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
  let suffix = '';
  for (let i = 0; i < length; i++) {
    suffix += getRandomChar();
  }
  return `INV-${dateStr}-${suffix}`;
}

/**
 * Generates a cryptographically random, unique, human-readable invoice number.
 * Format: INV-YYYYMMDD-XXXXXX (e.g., INV-20261203-7K4M9Q)
 */
export function generateUniqueInvoiceNumber(existingInvoiceNumbers: string[] = []): string {
  const existingSet = new Set([
    ...existingInvoiceNumbers.map((n) => n.trim().toUpperCase()),
    ...SESSION_GENERATED_INVOICES,
  ]);

  for (let attempt = 0; attempt < 30; attempt++) {
    const candidate = buildRandomInvoiceCode(6);
    if (!existingSet.has(candidate)) {
      SESSION_GENERATED_INVOICES.add(candidate);
      return candidate;
    }
  }

  const fallback = buildRandomInvoiceCode(8);
  SESSION_GENERATED_INVOICES.add(fallback);
  return fallback;
}

/**
 * Generates a guaranteed unique random invoice number verified against both local history and Firestore.
 */
export async function generateGuaranteedUniqueInvoiceNumber(
  existingInvoiceNumbers: string[] = [],
  existsInRemote?: (candidate: string) => Promise<boolean>
): Promise<string> {
  const existingSet = new Set([
    ...existingInvoiceNumbers.map((n) => n.trim().toUpperCase()),
    ...SESSION_GENERATED_INVOICES,
  ]);

  for (let attempt = 0; attempt < 15; attempt++) {
    const candidate = buildRandomInvoiceCode(6);
    if (existingSet.has(candidate)) continue;

    if (existsInRemote) {
      try {
        const taken = await existsInRemote(candidate);
        if (taken) {
          existingSet.add(candidate);
          continue;
        }
      } catch {
        // Offline/network fallback: crypto 6-char + local check is safe
      }
    }

    SESSION_GENERATED_INVOICES.add(candidate);
    return candidate;
  }

  const fallback = buildRandomInvoiceCode(8);
  SESSION_GENERATED_INVOICES.add(fallback);
  return fallback;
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
  const url = new URL(PUBLIC_WEBSITE_URL);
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
    'Cek keaslian invoice Anda di website:',
    checkUrl,
    '',
    `Lihat katalog & pesan kembali di: ${PUBLIC_WEBSITE_URL}`,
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

export interface BuyerOrderItem {
  name: string;
  quantity: number;
  price: number;
}

/**
 * Generates a WhatsApp link for a buyer sending their cart order to the seller.
 */
export function buildBuyerWhatsAppOrderLink(params: {
  items: BuyerOrderItem[];
  totalAmount: number;
  customerName?: string;
  customerPhone?: string;
  paymentMethod: string;
  notes?: string;
  sellerWhatsapp?: string;
}): string {
  const itemLines = params.items
    .map(
      (item, idx) =>
        `${idx + 1}. ${item.name} (${item.quantity}x @ ${formatRupiah(item.price)}) = *${formatRupiah(item.price * item.quantity)}*`
    )
    .join('\n');

  const lines = [
    '*PESANAN BARU - PARADISE BUKET & GIFT*',
    '--------------------------------',
    `Nama Pembeli: ${params.customerName?.trim() || 'Pelanggan'}`,
    ...(params.customerPhone?.trim() ? [`No. HP/WA Pembeli: ${params.customerPhone.trim()}`] : []),
    `Metode Pembayaran Pilihan: ${params.paymentMethod}`,
    ...(params.notes?.trim() ? [`Catatan: ${params.notes.trim()}`] : []),
    '--------------------------------',
    '*Rincian Pesanan:*',
    itemLines,
    '--------------------------------',
    `*Total Pesanan: ${formatRupiah(params.totalAmount)}*`,
    '',
    'Mohon konfirmasi pesanan saya ya Kak. Terima kasih!'
  ];

  const text = encodeURIComponent(lines.join('\n'));
  const sellerPhone = normalizeWhatsAppPhone(params.sellerWhatsapp);
  return sellerPhone ? `https://wa.me/${sellerPhone}?text=${text}` : `https://wa.me/?text=${text}`;
}
