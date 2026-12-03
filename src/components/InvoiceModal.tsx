import React, { useState, useEffect } from 'react';
import { SaleTransaction } from '../types';
import { formatRupiah } from '../utils/calculator';
import {
  getWhatsAppShareLink,
  getInvoiceShareUrl,
  buildWhatsAppInvoiceText,
  PUBLIC_WEBSITE_URL,
} from '../utils/invoice';
import {
  generateInvoiceJpgFile,
  downloadInvoiceFile,
  supportsNativeFileShare,
} from '../utils/invoiceImage';
import { syncPublicInvoice } from '../services/firestoreService';
import { Printer, X, CheckCircle2, MessageCircle, Link2, Check, ImageDown } from 'lucide-react';

interface InvoiceModalProps {
  transaction: SaleTransaction | null;
  onClose: () => void;
  userId?: string;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({ transaction, onClose, userId }) => {
  const [copiedLink, setCopiedLink] = useState(false);
  const [isGeneratingJpg, setIsGeneratingJpg] = useState(false);
  const [waShareNotice, setWaShareNotice] = useState<string | null>(null);

  useEffect(() => {
    if (transaction && userId) {
      syncPublicInvoice(userId, transaction).catch(() => {});
    }
    setWaShareNotice(null);

    if (!transaction) return;
    const prevTitle = document.title;
    document.title = `Invoice-${transaction.invoiceNumber}`;
    return () => {
      document.title = prevTitle;
    };
  }, [transaction, userId]);

  if (!transaction) return null;

  const handlePrint = () => {
    const prevTitle = document.title;
    document.title = `Invoice-${transaction.invoiceNumber}`;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 1000);
  };

  const handleCopyLink = async () => {
    const shareUrl = getInvoiceShareUrl(transaction.invoiceNumber);
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleDownloadJpg = async () => {
    if (isGeneratingJpg) return;
    setIsGeneratingJpg(true);
    try {
      const jpgFile = await generateInvoiceJpgFile(transaction);
      downloadInvoiceFile(jpgFile);
      setWaShareNotice(`Gambar invoice (${jpgFile.name}) berhasil diunduh.`);
    } catch (err) {
      console.error('Failed to generate JPG:', err);
    } finally {
      setIsGeneratingJpg(false);
    }
  };

  const handleShareWhatsAppClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (userId) {
      syncPublicInvoice(userId, transaction).catch(() => {});
    }

    const canNativeShareFiles = supportsNativeFileShare();
    if (canNativeShareFiles) {
      e.preventDefault();
      setIsGeneratingJpg(true);
      try {
        const jpgFile = await generateInvoiceJpgFile(transaction);
        await navigator.share({
          files: [jpgFile],
          title: `Invoice ${transaction.invoiceNumber}`,
          text: buildWhatsAppInvoiceText(transaction),
        });
        setWaShareNotice('Invoice JPG & rincian transaksi siap dikirim via WhatsApp.');
      } catch (err) {
        const errorName = err instanceof Error ? err.name : '';
        if (errorName !== 'AbortError') {
          try {
            const jpgFile = await generateInvoiceJpgFile(transaction);
            downloadInvoiceFile(jpgFile);
            setWaShareNotice(`File ${jpgFile.name} diunduh. Silakan lampirkan gambar JPG ini ke chat WhatsApp.`);
          } catch {
            // ignore
          }
        }
      } finally {
        setIsGeneratingJpg(false);
      }
      return;
    }

    // Desktop browser: keep <a href={waLink} target="_blank"> navigation AND download JPG automatically
    setWaShareNotice(`File JPG invoice sedang diunduh. Lampirkan file Invoice-${transaction.invoiceNumber}.jpg di WhatsApp.`);
    generateInvoiceJpgFile(transaction)
      .then((jpgFile) => {
        downloadInvoiceFile(jpgFile);
      })
      .catch((err) => {
        console.error('Failed to generate JPG for WA share:', err);
      });
  };

  const waLink = getWhatsAppShareLink(transaction);

  const formattedDate = new Date(transaction.date).toLocaleDateString('id-ID', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 px-3 py-4 sm:p-6 backdrop-blur-xs overflow-y-auto cursor-pointer print:static print:bg-white print:p-0 print:overflow-visible"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-2xl my-auto rounded-2xl bg-white shadow-2xl cursor-default print:shadow-none print:w-full print:max-w-none print:p-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header (Hidden on print) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-5 py-3.5 rounded-t-2xl print:hidden">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
            <h3 className="text-base sm:text-lg font-bold text-slate-800 whitespace-nowrap">Nota / Invoice</h3>
          </div>
          <div className="flex items-center flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
              title="Salin link cek invoice"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5 text-slate-500" />}
              {copiedLink ? 'Tersalin' : 'Salin Link'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJpg}
              disabled={isGeneratingJpg}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
              title="Unduh gambar invoice (.jpg)"
            >
              <ImageDown className="h-3.5 w-3.5 text-indigo-600" />
              Unduh JPG
            </button>
            <a
              href={waLink}
              target="_blank"
              rel="noopener noreferrer"
              onClick={handleShareWhatsAppClick}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <MessageCircle className="h-4 w-4" />
              Share WA + JPG
            </a>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-sm hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Printer className="h-4 w-4" />
              Cetak / PDF
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-400 hover:bg-slate-200 hover:text-slate-600 transition-colors cursor-pointer"
              aria-label="Tutup"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {waShareNotice && (
          <div className="bg-emerald-50 border-b border-emerald-100 px-5 py-2.5 text-xs font-medium text-emerald-800 flex items-center justify-between gap-2 print:hidden">
            <span>{waShareNotice}</span>
            <button
              type="button"
              onClick={() => setWaShareNotice(null)}
              className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Printable Invoice Body */}
        <div className="p-5 sm:p-8 print:p-10 text-slate-800 bg-white">
          {/* Company / Brand Header with Centered Logo & Invoice Number on Bottom Right */}
          <div className="border-b border-slate-200 pb-3 mb-4 flex flex-col items-center text-center">
            <img
              src="/assets/aistudio/photo_2026-11-01_17-27-01_f9a4aa07.jpg"
              alt="Paradise Buket & Gift Logo"
              className="h-28 sm:h-36 w-auto object-contain mx-auto mb-2"
            />
            <div className="w-full flex flex-wrap justify-between items-end gap-2 px-1">
              <div className="text-left text-xs text-slate-500">
                <span className="font-medium">Tanggal: {formattedDate}</span>
              </div>
              <div className="text-right ml-auto">
                <span className="inline-block text-[11px] font-semibold text-emerald-700 mb-0.5">
                  Lunas · {transaction.paymentMethod}
                </span>
                <p className="text-sm font-extrabold font-mono tabular-nums text-slate-900 tracking-tight">
                  {transaction.invoiceNumber}
                </p>
              </div>
            </div>
          </div>

          {/* Customer Info */}
          <div className="mb-5 rounded-xl bg-slate-50 p-4 border border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Kepada Pelanggan:</span>
              <p className="font-bold text-slate-800 text-base">{transaction.customerName || 'Pelanggan Umum'}</p>
              {transaction.customerPhone && (
                <p className="text-xs text-slate-600 tabular-nums">Telp: {transaction.customerPhone}</p>
              )}
            </div>
            <div className="sm:text-right">
              <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Metode Pembayaran:</span>
              <p className="font-semibold text-slate-800">{transaction.paymentMethod}</p>
            </div>
          </div>

          {/* Items Table */}
          <div className="overflow-x-auto mb-5">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                  <th className="py-3 px-2">Item Produk</th>
                  <th className="py-3 px-2 text-center">Jml</th>
                  <th className="py-3 px-2 text-right">Harga Satuan</th>
                  <th className="py-3 px-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {transaction.items.map((item, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="py-3 px-2 font-medium text-slate-800">{item.productName}</td>
                    <td className="py-3 px-2 text-center text-slate-600 tabular-nums">{item.quantity}</td>
                    <td className="py-3 px-2 text-right text-slate-600 tabular-nums">{formatRupiah(item.sellingPrice)}</td>
                    <td className="py-3 px-2 text-right font-semibold text-slate-900 tabular-nums">{formatRupiah(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totals Summary */}
          <div className="border-t border-slate-200 pt-4 flex flex-col items-end space-y-2 tabular-nums">
            <div className="flex justify-between w-full max-w-xs text-sm text-slate-600">
              <span>Total Item:</span>
              <span className="font-medium">{transaction.items.reduce((acc, i) => acc + i.quantity, 0)} Pcs</span>
            </div>
            {transaction.paymentMethod === 'Tunai' && transaction.cashTendered !== undefined && (
              <>
                <div className="flex justify-between w-full max-w-xs text-sm text-slate-600">
                  <span>Tunai Diterima:</span>
                  <span className="font-medium">{formatRupiah(transaction.cashTendered)}</span>
                </div>
                <div className="flex justify-between w-full max-w-xs text-sm text-emerald-700 font-semibold">
                  <span>Kembalian:</span>
                  <span>{formatRupiah(transaction.changeAmount || 0)}</span>
                </div>
              </>
            )}
            <div className="flex justify-between w-full max-w-xs text-base font-bold text-slate-900 border-t border-slate-200 pt-2">
              <span>Total Tagihan:</span>
              <span className="text-indigo-600">{formatRupiah(transaction.totalAmount)}</span>
            </div>
          </div>

          {/* Footer note with website address */}
          <div className="mt-8 border-t border-dashed border-slate-200 pt-5 text-center text-xs text-slate-500 space-y-1">
            <p className="font-medium text-slate-600">Terima kasih atas kepercayaan Anda berbelanja bersama kami.</p>
            <p>
              Cek keaslian invoice &amp; lihat katalog produk kami di website:{' '}
              <a
                href={PUBLIC_WEBSITE_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-indigo-600 hover:underline"
              >
                {PUBLIC_WEBSITE_URL}
              </a>
            </p>
            <p className="text-[11px] text-slate-400">
              Nomor Unik Invoice: <span className="font-mono font-semibold text-slate-600">{transaction.invoiceNumber}</span> · Barang yang sudah dibeli tidak dapat ditukar atau dikembalikan.
            </p>
          </div>
        </div>

        {/* Modal Footer (Hidden on print) */}
        <div className="bg-slate-50 px-6 py-3 border-t border-slate-100 rounded-b-2xl flex justify-end print:hidden">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl bg-slate-200 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-300 transition-colors cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
};
