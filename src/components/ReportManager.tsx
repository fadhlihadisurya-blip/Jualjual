import React, { useState, useMemo } from 'react';
import { SaleTransaction, Product, TransactionItem } from '../types';
import { formatRupiah } from '../utils/calculator';
import { getWhatsAppShareLink, buildWhatsAppInvoiceText } from '../utils/invoice';
import {
  generateInvoiceJpgFile,
  downloadInvoiceFile,
  supportsNativeFileShare,
} from '../utils/invoiceImage';
import { syncPublicInvoice } from '../services/firestoreService';
import {
  Search,
  Printer,
  DollarSign,
  TrendingUp,
  Wallet,
  Trash2,
  MessageCircle,
  AlertTriangle,
  Filter,
  Calendar,
  X,
} from 'lucide-react';

interface ReportManagerProps {
  transactions: SaleTransaction[];
  products: Product[];
  categories: string[];
  onSelectTransaction: (trx: SaleTransaction) => void;
  onDeleteTransaction: (trx: SaleTransaction) => void;
  userId?: string;
}

function toYearMonthKey(dateInput: string | Date): string {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function formatMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return yearMonth;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', {
    month: 'long',
    year: 'numeric',
  });
}

export const ReportManager: React.FC<ReportManagerProps> = ({
  transactions,
  products,
  categories,
  onSelectTransaction,
  onDeleteTransaction,
  userId,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [transactionToDelete, setTransactionToDelete] = useState<SaleTransaction | null>(null);
  const [waNotice, setWaNotice] = useState<string | null>(null);

  const productCategoryMap = useMemo(() => {
    const map = new Map<string, string>();
    products.forEach((p) => {
      if (p.id && p.category) {
        map.set(p.id, p.category);
      }
    });
    return map;
  }, [products]);

  const getItemCategory = (item: TransactionItem): string => {
    return item.category || productCategoryMap.get(item.productId) || 'Lainnya';
  };

  const availableCategories = useMemo(() => {
    const set = new Set<string>(categories);
    products.forEach((p) => {
      if (p.category?.trim()) set.add(p.category.trim());
    });
    transactions.forEach((t) => {
      t.items.forEach((item) => {
        set.add(getItemCategory(item));
      });
    });
    return Array.from(set);
  }, [categories, products, transactions, productCategoryMap]);

  const currentMonthKey = toYearMonthKey(new Date());

  const availableMonths = useMemo(() => {
    const set = new Set<string>([currentMonthKey]);
    transactions.forEach((t) => {
      const key = toYearMonthKey(t.date);
      if (key) set.add(key);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, currentMonthKey]);

  const filteredRows = useMemo(() => {
    return transactions
      .map((trx) => {
        const matchesSearch =
          trx.invoiceNumber.toLowerCase().includes(searchTerm.toLowerCase()) ||
          trx.customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
          trx.items.some((i) => i.productName.toLowerCase().includes(searchTerm.toLowerCase()));

        if (!matchesSearch) return null;

        if (selectedMonth !== 'all') {
          const trxMonth = toYearMonthKey(trx.date);
          if (trxMonth !== selectedMonth) return null;
        }

        const itemCategories = Array.from(new Set(trx.items.map(getItemCategory)));

        if (selectedCategory === 'Semua') {
          return {
            trx,
            itemCategories,
            displayAmount: trx.totalAmount,
            displayModal: trx.totalModal,
            displayProfit: trx.totalProfit,
            isPartialCategoryMatch: false,
          };
        }

        const matchedItems = trx.items.filter((item) => getItemCategory(item) === selectedCategory);
        if (matchedItems.length === 0) return null;

        const displayAmount = matchedItems.reduce((acc, i) => acc + i.subtotal, 0);
        const displayModal = matchedItems.reduce((acc, i) => acc + i.subtotalModal, 0);
        const displayProfit = matchedItems.reduce((acc, i) => acc + i.profit, 0);

        return {
          trx,
          itemCategories,
          displayAmount,
          displayModal,
          displayProfit,
          isPartialCategoryMatch: matchedItems.length < trx.items.length,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [transactions, searchTerm, selectedMonth, selectedCategory, productCategoryMap]);

  const totalRevenue = filteredRows.reduce((acc, row) => acc + row.displayAmount, 0);
  const totalModal = filteredRows.reduce((acc, row) => acc + row.displayModal, 0);
  const totalProfit = filteredRows.reduce((acc, row) => acc + row.displayProfit, 0);

  const confirmDelete = () => {
    if (!transactionToDelete) return;
    const deletedInvoice = transactionToDelete.invoiceNumber;
    onDeleteTransaction(transactionToDelete);
    setTransactionToDelete(null);
    setWaNotice(`Transaksi ${deletedInvoice} berhasil dihapus dan stok bahan baku yang terpakai telah dikembalikan.`);
  };

  const handleShareRowToWhatsApp = async (
    e: React.MouseEvent<HTMLAnchorElement>,
    trx: SaleTransaction
  ) => {
    if (userId) {
      syncPublicInvoice(userId, trx).catch(() => {});
    }

    if (supportsNativeFileShare()) {
      e.preventDefault();
      try {
        const jpgFile = await generateInvoiceJpgFile(trx);
        await navigator.share({
          files: [jpgFile],
          title: `Invoice ${trx.invoiceNumber}`,
          text: buildWhatsAppInvoiceText(trx),
        });
        setWaNotice(`Invoice ${trx.invoiceNumber} (JPG & rincian) siap dikirim ke WhatsApp.`);
      } catch (err) {
        const errorName = err instanceof Error ? err.name : '';
        if (errorName !== 'AbortError') {
          try {
            const jpgFile = await generateInvoiceJpgFile(trx);
            downloadInvoiceFile(jpgFile);
            setWaNotice(`Gambar ${jpgFile.name} diunduh. Silakan lampirkan ke chat WhatsApp.`);
          } catch {
            // ignore
          }
        }
      }
      return;
    }

    setWaNotice(
      `Gambar Invoice-${trx.invoiceNumber}.jpg otomatis diunduh. Lampirkan file JPG tersebut pada pesan WhatsApp.`
    );
    generateInvoiceJpgFile(trx)
      .then((jpgFile) => {
        downloadInvoiceFile(jpgFile);
      })
      .catch((err) => {
        console.error('Failed to generate invoice JPG:', err);
      });
  };

  const periodBadgeLabel = selectedMonth !== 'all' ? ` · ${formatMonthLabel(selectedMonth)}` : '';

  return (
    <div className="space-y-6 pb-20 md:pb-8">
      {/* Header & Month Filter */}
      <div className="bg-white p-6 rounded-3xl shadow-sm border border-slate-100 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-xl md:text-2xl font-extrabold text-slate-900">Laporan Keuangan &amp; Riwayat Penjualan</h1>
          <p className="text-xs text-slate-500 mt-1">
            Pantau performa finansial per bulan dan kategori produk, bagikan invoice JPG ke WhatsApp, atau cetak ulang nota.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap w-full md:w-auto">
          <button
            type="button"
            onClick={() => setSelectedMonth('all')}
            className={`rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
              selectedMonth === 'all'
                ? 'bg-indigo-600 text-white shadow-md'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Semua Bulan
          </button>

          <div
            className={`flex items-center gap-2 rounded-xl px-3 py-2 border transition-all ${
              selectedMonth !== 'all'
                ? 'bg-indigo-50 border-indigo-300 text-indigo-800'
                : 'bg-slate-100 border-transparent text-slate-700'
            }`}
          >
            <Calendar className="h-4 w-4 text-indigo-600 shrink-0" />
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="Pilih Bulan Laporan Keuangan"
              className="bg-transparent text-xs font-bold focus:outline-hidden cursor-pointer pr-1"
            >
              <option value="all">Pilih Bulan...</option>
              {availableMonths.map((ym) => (
                <option key={ym} value={ym}>
                  {formatMonthLabel(ym)}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {waNotice && (
        <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs font-medium text-emerald-800 flex items-center justify-between gap-3">
          <span>{waNotice}</span>
          <button
            type="button"
            onClick={() => setWaNotice(null)}
            className="text-emerald-600 hover:text-emerald-900 cursor-pointer shrink-0"
            aria-label="Tutup notifikasi"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="rounded-3xl bg-white p-6 shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Total Pendapatan {selectedCategory !== 'Semua' ? `· ${selectedCategory}` : ''}
              {periodBadgeLabel}
            </span>
            <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{formatRupiah(totalRevenue)}</h3>
          </div>
          <div className="rounded-2xl bg-indigo-50 p-3 text-indigo-600">
            <DollarSign className="h-6 w-6" />
          </div>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Total Modal (HPP) {selectedCategory !== 'Semua' ? `· ${selectedCategory}` : ''}
              {periodBadgeLabel}
            </span>
            <h3 className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">{formatRupiah(totalModal)}</h3>
          </div>
          <div className="rounded-2xl bg-amber-50 p-3 text-amber-600">
            <Wallet className="h-6 w-6" />
          </div>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Total Laba Bersih {selectedCategory !== 'Semua' ? `· ${selectedCategory}` : ''}
              {periodBadgeLabel}
            </span>
            <h3 className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">+{formatRupiah(totalProfit)}</h3>
          </div>
          <div className="rounded-2xl bg-emerald-50 p-3 text-emerald-600">
            <TrendingUp className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Search Bar & Category Filter */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-3 bg-white p-3 rounded-2xl shadow-xs border border-slate-200 w-full md:max-w-md">
          <Search className="h-5 w-5 text-slate-400 ml-2 shrink-0" />
          <input
            type="text"
            placeholder="Cari nomor invoice, produk, atau pelanggan..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-transparent text-sm text-slate-800 placeholder-slate-400 focus:outline-hidden"
          />
        </div>

        <div className="flex items-center gap-2 bg-white px-3.5 py-2.5 rounded-2xl shadow-xs border border-slate-200 w-full md:w-auto">
          <Filter className="h-4 w-4 text-indigo-600 shrink-0" />
          <span className="text-xs font-bold text-slate-500 whitespace-nowrap">Kategori:</span>
          <select
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
            aria-label="Filter Kategori Laporan Keuangan"
            className="bg-transparent text-xs font-bold text-slate-800 focus:outline-hidden cursor-pointer pr-2 flex-1"
          >
            <option value="Semua">Semua Kategori</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>{cat}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Quick Category Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {['Semua', ...availableCategories].map((cat) => {
          const isActive = selectedCategory === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                isActive
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {cat === 'Semua' ? 'Semua Kategori' : cat}
            </button>
          );
        })}
      </div>

      {/* Transactions History Table */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-100 text-xs font-bold text-slate-500 uppercase">
                <th className="py-4 px-6">No. Invoice &amp; Pelanggan</th>
                <th className="py-4 px-4">Tanggal &amp; Waktu</th>
                <th className="py-4 px-4">Metode</th>
                <th className="py-4 px-4 text-right">Pendapatan</th>
                <th className="py-4 px-4 text-right">Laba Bersih</th>
                <th className="py-4 px-6 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-slate-400">
                    Tidak ada riwayat transaksi ditemukan
                    {selectedMonth !== 'all' ? ` pada bulan ${formatMonthLabel(selectedMonth)}` : ''}
                    {selectedCategory !== 'Semua' ? ` untuk kategori "${selectedCategory}"` : ''}.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ trx, itemCategories, displayAmount, displayProfit, isPartialCategoryMatch }) => (
                  <tr key={trx.id} className="hover:bg-slate-50 transition-colors">
                    <td className="py-4 px-6">
                      <p className="font-bold font-mono tabular-nums text-slate-900">{trx.invoiceNumber}</p>
                      <p className="text-xs text-slate-500">
                        {trx.customerName}
                        <span className="mx-1.5 text-slate-300">·</span>
                        <span className="text-indigo-600 font-medium">{itemCategories.join(', ')}</span>
                      </p>
                    </td>
                    <td className="py-4 px-4 text-xs text-slate-600 tabular-nums">
                      {new Date(trx.date).toLocaleDateString('id-ID', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-4 px-4 text-xs font-semibold text-indigo-700">
                      {trx.paymentMethod}
                    </td>
                    <td className="py-4 px-4 text-right font-semibold text-slate-900 tabular-nums">
                      {formatRupiah(displayAmount)}
                      {isPartialCategoryMatch && (
                        <span className="block text-[10px] font-normal text-slate-400">
                          Total nota: {formatRupiah(trx.totalAmount)}
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-4 text-right font-bold text-emerald-600 tabular-nums">
                      +{formatRupiah(displayProfit)}
                    </td>
                    <td className="py-4 px-6">
                      <div className="flex items-center justify-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSelectTransaction(trx)}
                          title="Lihat / Cetak Invoice"
                          aria-label="Lihat / Cetak Invoice"
                          className="p-2 rounded-xl bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        <a
                          href={getWhatsAppShareLink(trx)}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => handleShareRowToWhatsApp(e, trx)}
                          title="Bagikan Invoice (JPG) ke WhatsApp"
                          aria-label="Bagikan Invoice (JPG) ke WhatsApp"
                          className="p-2 rounded-xl bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors cursor-pointer inline-flex items-center justify-center"
                        >
                          <MessageCircle className="h-4 w-4" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setTransactionToDelete(trx)}
                          title="Hapus Transaksi"
                          aria-label="Hapus Transaksi"
                          className="p-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {transactionToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setTransactionToDelete(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Hapus Riwayat Transaksi?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Transaksi <span className="font-mono font-bold text-slate-800">{transactionToDelete.invoiceNumber}</span> ({transactionToDelete.customerName}) senilai{' '}
                  <span className="font-bold text-slate-800">{formatRupiah(transactionToDelete.totalAmount)}</span> akan dihapus permanen dari laporan keuangan dan jumlah stok bahan baku yang terpakai akan dikembalikan.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setTransactionToDelete(null)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Ya, Hapus &amp; Kembalikan Stok
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
