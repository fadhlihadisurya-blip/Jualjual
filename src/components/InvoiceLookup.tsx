import React, { useState, useEffect } from 'react';
import { PublicInvoice, SaleTransaction } from '../types';
import { formatRupiah } from '../utils/calculator';
import { getPublicInvoiceByNumber } from '../services/firestoreService';
import {
  getInvoiceShareUrl,
  getWhatsAppShareLink,
  buildWhatsAppInvoiceText,
  publicInvoiceToViewTransaction,
  toPublicInvoice,
  PUBLIC_WEBSITE_URL,
} from '../utils/invoice';
import {
  generateInvoiceJpgFile,
  downloadInvoiceFile,
  supportsNativeFileShare,
} from '../utils/invoiceImage';
import {
  Search,
  ShieldCheck,
  Printer,
  MessageCircle,
  Link2,
  Check,
  AlertCircle,
  FileSearch,
  ArrowLeft,
  ImageDown,
} from 'lucide-react';

interface InvoiceLookupProps {
  initialInvoiceNumber?: string;
  localTransactions: SaleTransaction[];
  onBack?: () => void;
  backLabel?: string;
}

export const InvoiceLookup: React.FC<InvoiceLookupProps> = ({
  initialInvoiceNumber = '',
  localTransactions,
  onBack,
  backLabel = 'Kembali',
}) => {
  const [query, setQuery] = useState(initialInvoiceNumber);
  const [loading, setLoading] = useState(false);
  const [foundInvoice, setFoundInvoice] = useState<PublicInvoice | null>(null);
  const [notFoundCode, setNotFoundCode] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const performLookup = async (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    if (!code) return;

    setLoading(true);
    setFoundInvoice(null);
    setNotFoundCode(null);
    setErrorMessage(null);

    try {
      // 1. Check currently loaded transactions first (logged-in user or guest session)
      const localMatch = localTransactions.find(
        (t) => t.invoiceNumber.trim().toUpperCase() === code
      );
      if (localMatch) {
        setFoundInvoice(toPublicInvoice(localMatch, 'local'));
        setLoading(false);
        return;
      }

      // 2. Check Firestore public_invoices collection by exact unique invoiceNumber
      const publicDoc = await getPublicInvoiceByNumber(code);
      if (publicDoc) {
        setFoundInvoice(publicDoc);
      } else {
        setNotFoundCode(code);
      }
    } catch {
      setErrorMessage('Gagal memeriksa nomor invoice. Pastikan nomor invoice benar dan koneksi internet stabil.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialInvoiceNumber) {
      setQuery(initialInvoiceNumber);
      performLookup(initialInvoiceNumber);
    }
  }, [initialInvoiceNumber]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    performLookup(query);
  };

  const handleCopyLink = async () => {
    if (!foundInvoice) return;
    try {
      await navigator.clipboard.writeText(getInvoiceShareUrl(foundInvoice.invoiceNumber));
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setCopiedLink(false);
    }
  };

  const handlePrint = () => {
    if (!foundInvoice) {
      window.print();
      return;
    }
    const prevTitle = document.title;
    document.title = `Invoice-${foundInvoice.invoiceNumber}`;
    const restore = () => {
      document.title = prevTitle;
      window.removeEventListener('afterprint', restore);
    };
    window.addEventListener('afterprint', restore);
    window.print();
    setTimeout(restore, 1000);
  };

  useEffect(() => {
    if (!foundInvoice) return;
    const prevTitle = document.title;
    document.title = `Invoice-${foundInvoice.invoiceNumber}`;
    return () => {
      document.title = prevTitle;
    };
  }, [foundInvoice]);

  const viewTrx = foundInvoice ? publicInvoiceToViewTransaction(foundInvoice) : null;

  const handleDownloadJpg = async () => {
    if (!viewTrx) return;
    try {
      const jpgFile = await generateInvoiceJpgFile(viewTrx);
      downloadInvoiceFile(jpgFile);
    } catch (err) {
      console.error('Failed to generate JPG:', err);
    }
  };

  const handleShareWhatsApp = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (!viewTrx) return;
    if (supportsNativeFileShare()) {
      e.preventDefault();
      try {
        const jpgFile = await generateInvoiceJpgFile(viewTrx);
        await navigator.share({
          files: [jpgFile],
          title: `Invoice ${viewTrx.invoiceNumber}`,
          text: buildWhatsAppInvoiceText(viewTrx),
        });
      } catch (err) {
        const errorName = err instanceof Error ? err.name : '';
        if (errorName !== 'AbortError') {
          try {
            const jpgFile = await generateInvoiceJpgFile(viewTrx);
            downloadInvoiceFile(jpgFile);
          } catch {
            // ignore
          }
        }
      }
      return;
    }

    generateInvoiceJpgFile(viewTrx)
      .then((jpgFile) => {
        downloadInvoiceFile(jpgFile);
      })
      .catch((err) => {
        console.error('Failed to generate JPG:', err);
      });
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20 md:pb-10">
      {/* Top Bar / Search Box (Hidden on Print) */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 shadow-sm border border-slate-100 space-y-5 print:hidden">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <FileSearch className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg sm:text-xl font-extrabold text-slate-900">
                Pencarian & Verifikasi Invoice
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Masukkan nomor unik invoice untuk mengecek keaslian dan rincian nota transaksi.
              </p>
            </div>
          </div>
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {backLabel}
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Contoh: INV-20261203-7K4M9"
              className="w-full rounded-2xl border border-slate-200 bg-slate-50 pl-10 pr-4 py-3 text-sm font-mono font-semibold text-slate-900 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-hidden uppercase"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Search className="h-4 w-4" />
            {loading ? 'Mencari...' : 'Cek Invoice'}
          </button>
        </form>

        {/* Quick-pick from current session if available */}
        {localTransactions.length > 0 && (
          <div className="pt-1">
            <p className="text-[11px] font-semibold text-slate-400 mb-2">
              Invoice Terbaru Anda:
            </p>
            <div className="flex flex-wrap gap-2">
              {localTransactions.slice(0, 4).map((trx) => (
                <button
                  key={trx.id}
                  type="button"
                  onClick={() => {
                    setQuery(trx.invoiceNumber);
                    performLookup(trx.invoiceNumber);
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-mono font-semibold text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 transition-colors cursor-pointer"
                >
                  {trx.invoiceNumber}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="bg-white rounded-3xl p-8 border border-slate-100 shadow-sm space-y-4 animate-pulse print:hidden">
          <div className="h-6 bg-slate-100 rounded-lg w-1/3 mx-auto" />
          <div className="h-24 bg-slate-100 rounded-2xl w-full" />
          <div className="h-32 bg-slate-100 rounded-2xl w-full" />
        </div>
      )}

      {/* Error Message */}
      {errorMessage && !loading && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 flex items-start gap-3 text-rose-800 print:hidden">
          <AlertCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-sm">
            <p className="font-bold">Terjadi Kesalahan</p>
            <p className="text-xs mt-0.5 text-rose-700">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Not Found State */}
      {notFoundCode && !loading && (
        <div className="bg-white rounded-3xl p-8 border border-slate-100 shadow-sm text-center space-y-2 print:hidden">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Invoice Tidak Ditemukan</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Nomor invoice <span className="font-mono font-bold text-slate-800">{notFoundCode}</span> tidak ditemukan dalam sistem. Periksa kembali penulisan huruf dan angka pada nota Anda.
          </p>
        </div>
      )}

      {/* Verified Invoice Result */}
      {foundInvoice && viewTrx && !loading && (
        <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden print:shadow-none print:border-none">
          {/* Action Header (Hidden on print) */}
          <div className="bg-emerald-50/70 border-b border-emerald-100 px-6 py-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
            <div className="flex items-center gap-2 text-emerald-800">
              <ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <p className="text-sm font-bold">Invoice Terverifikasi Resmi</p>
                <p className="text-[11px] text-emerald-700">Data tercatat valid pada sistem JualJual</p>
              </div>
            </div>
            <div className="flex items-center flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5 text-slate-500" />}
                {copiedLink ? 'Tersalin' : 'Salin Link'}
              </button>
              <button
                type="button"
                onClick={handleDownloadJpg}
                className="inline-flex items-center gap-1.5 rounded-xl bg-white border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <ImageDown className="h-3.5 w-3.5 text-indigo-600" />
                Unduh JPG
              </button>
              <a
                href={getWhatsAppShareLink(viewTrx)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={handleShareWhatsApp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <MessageCircle className="h-4 w-4" />
                Share WA + JPG
              </a>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Printer className="h-4 w-4" />
                Cetak / PDF
              </button>
            </div>
          </div>

          {/* Printable Receipt Content */}
          <div className="p-6 sm:p-8 print:p-10 text-slate-800 bg-white">
            <div className="border-b border-slate-200 pb-3 mb-4 flex flex-col items-center text-center">
              <img
                src="/assets/aistudio/photo_2026-11-01_17-27-01_f9a4aa07.jpg"
                alt="Paradise Buket & Gift Logo"
                className="h-48 md:h-56 w-auto object-contain mx-auto mb-2"
              />
              <div className="w-full flex justify-between items-end px-1">
                <div className="text-left text-xs text-slate-500">
                  <span className="font-medium">
                    Tanggal:{' '}
                    {new Date(foundInvoice.date).toLocaleDateString('id-ID', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <div className="text-right">
                  <span className="inline-block text-[11px] font-semibold text-emerald-700 mb-0.5">
                    Lunas · {foundInvoice.paymentMethod}
                  </span>
                  <p className="text-sm font-extrabold font-mono tabular-nums text-slate-900 tracking-tight">
                    {foundInvoice.invoiceNumber}
                  </p>
                </div>
              </div>
            </div>

            <div className="mb-6 rounded-xl bg-slate-50 p-4 border border-slate-100 grid grid-cols-2 gap-4 text-sm">
              <div>
                <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Kepada Pelanggan:</span>
                <p className="font-bold text-slate-800 text-base">{foundInvoice.customerName || 'Pelanggan Umum'}</p>
              </div>
              <div className="text-right">
                <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">Metode Pembayaran:</span>
                <p className="font-semibold text-slate-800">{foundInvoice.paymentMethod}</p>
              </div>
            </div>

            <table className="w-full text-left mb-6 border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-bold text-slate-500 uppercase">
                  <th className="py-3 px-2">Item Produk</th>
                  <th className="py-3 px-2 text-center">Jml</th>
                  <th className="py-3 px-2 text-right">Harga Satuan</th>
                  <th className="py-3 px-2 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {foundInvoice.items.map((item, idx) => (
                  <tr key={idx}>
                    <td className="py-3 px-2 font-medium text-slate-800">{item.productName}</td>
                    <td className="py-3 px-2 text-center text-slate-600 tabular-nums">{item.quantity}</td>
                    <td className="py-3 px-2 text-right text-slate-600 tabular-nums">{formatRupiah(item.sellingPrice)}</td>
                    <td className="py-3 px-2 text-right font-semibold text-slate-900 tabular-nums">{formatRupiah(item.subtotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-slate-200 pt-4 flex flex-col items-end space-y-2 tabular-nums">
              <div className="flex justify-between w-64 text-sm text-slate-600">
                <span>Total Item:</span>
                <span className="font-medium">{foundInvoice.items.reduce((acc, i) => acc + i.quantity, 0)} Pcs</span>
              </div>
              {foundInvoice.paymentMethod === 'Tunai' && foundInvoice.cashTendered !== undefined && (
                <>
                  <div className="flex justify-between w-64 text-sm text-slate-600">
                    <span>Tunai Diterima:</span>
                    <span className="font-medium">{formatRupiah(foundInvoice.cashTendered)}</span>
                  </div>
                  <div className="flex justify-between w-64 text-sm text-emerald-700 font-semibold">
                    <span>Kembalian:</span>
                    <span>{formatRupiah(foundInvoice.changeAmount || 0)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between w-64 text-base font-bold text-slate-900 border-t border-slate-200 pt-2">
                <span>Total Tagihan:</span>
                <span className="text-indigo-600">{formatRupiah(foundInvoice.totalAmount)}</span>
              </div>
            </div>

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
                Nomor Unik Invoice: <span className="font-mono font-semibold text-slate-600">{foundInvoice.invoiceNumber}</span> · Barang yang sudah dibeli tidak dapat ditukar atau dikembalikan.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
