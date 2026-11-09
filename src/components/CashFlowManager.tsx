import React, { useState, useMemo } from 'react';
import { CashFlowEntry, Product } from '../types';
import { formatRupiah } from '../utils/calculator';
import { 
  Wallet, 
  ArrowDownRight, 
  ArrowUpRight, 
  Trash2, 
  Search, 
  Tag, 
  Filter, 
  FileText, 
  X, 
  CheckCircle,
  ShoppingBag,
  Sparkles
} from 'lucide-react';
import { saveUserCashFlow, deleteUserCashFlow } from '../services/firestoreService';

interface CashFlowManagerProps {
  cashFlowEntries: CashFlowEntry[];
  setCashFlowEntries: React.Dispatch<React.SetStateAction<CashFlowEntry[]>>;
  userId?: string;
  products?: Product[];
}

export const CashFlowManager: React.FC<CashFlowManagerProps> = ({ 
  cashFlowEntries, 
  setCashFlowEntries, 
  userId,
  products = []
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'IN' | 'OUT'>('IN');

  // Form states
  const [amount, setAmount] = useState<number>(50000);
  const [category, setCategory] = useState('Buket');
  const [isCustomCategory, setIsCustomCategory] = useState(false);
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(new Date().toISOString().split('T')[0]);

  // Dynamic & preset categories
  const productCategoriesFromCatalog = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    });
    return Array.from(set);
  }, [products]);

  // Primary product categories requested by user
  const primaryProductCategories = ['Buket', 'Empek-empek', 'Hampers & Gift', 'Kuliner / Makanan', 'Dekorasi & Kerajinan'];

  const categoriesInPresets = useMemo(() => {
    const list = [
      ...primaryProductCategories,
      ...productCategoriesFromCatalog.filter(c => !primaryProductCategories.includes(c)),
      'Penjualan Produk Umum',
      'Modal Usaha',
      'Investasi',
      'Pinjaman Masuk',
      'Pendapatan Lainnya'
    ];
    return Array.from(new Set(list));
  }, [productCategoriesFromCatalog]);

  const categoriesOutPresets = useMemo(() => {
    const list = [
      'Bahan Baku: Buket & Bunga',
      'Bahan Baku: Empek-empek',
      'Bahan Baku: Hampers & Aksesoris',
      'Bahan Baku & Dapur',
      'Operasional Toko',
      'Kemasan & Packaging',
      'Gaji Karyawan',
      'Sewa Tempat',
      'Utilitas (Listrik/Air/Internet)',
      'Prive Owner',
      'Pengeluaran Lainnya'
    ];
    return list;
  }, []);

  // Unique categories existing in entries for the filter dropdown
  const allExistingCategories = useMemo(() => {
    const set = new Set<string>();
    // include requested examples
    set.add('Buket');
    set.add('Empek-empek');
    cashFlowEntries.forEach(e => {
      if (e.category) set.add(e.category);
    });
    return Array.from(set);
  }, [cashFlowEntries]);

  const handleOpenModal = (type: 'IN' | 'OUT') => {
    setModalType(type);
    setAmount(0);
    const defaultCat = type === 'IN' ? 'Buket' : 'Bahan Baku: Buket & Bunga';
    setCategory(defaultCat);
    setIsCustomCategory(false);
    setCustomCategoryInput('');
    setDescription('');
    setDate(new Date().toISOString().split('T')[0]);
    setIsModalOpen(true);
  };

  const handleCategorySelect = (selected: string) => {
    if (selected === '__CUSTOM__') {
      setIsCustomCategory(true);
      setCategory(customCategoryInput || '');
    } else {
      setIsCustomCategory(false);
      setCategory(selected);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalCategory = isCustomCategory ? customCategoryInput.trim() : category.trim();
    if (amount <= 0 || !finalCategory) return;

    const newEntry: CashFlowEntry = {
      id: `cf-${Date.now()}`,
      date: new Date(date).toISOString(),
      type: modalType,
      category: finalCategory,
      amount,
      description: description.trim() || (modalType === 'IN' ? `Kas Masuk (${finalCategory})` : `Kas Keluar (${finalCategory})`)
    };

    setCashFlowEntries([newEntry, ...cashFlowEntries]);
    if (userId) {
      saveUserCashFlow(userId, newEntry).catch(err => console.error("Error saving cash flow:", err));
    }
    setIsModalOpen(false);
  };

  const handleDelete = (id: string) => {
    if (confirm('Apakah Anda yakin ingin menghapus catatan arus kas ini?')) {
      setCashFlowEntries(cashFlowEntries.filter(e => e.id !== id));
      if (userId) {
        deleteUserCashFlow(userId, id).catch(err => console.error("Error deleting cash flow:", err));
      }
    }
  };

  const isCategoryMatch = (entryCategory: string, filter: string) => {
    if (filter === 'ALL') return true;
    const cat = (entryCategory || '').toLowerCase();
    const f = filter.toLowerCase();
    if (f === 'empek-empek' || f === 'pempek') {
      return cat.includes('empek') || cat.includes('pempek');
    }
    if (f === 'buket') {
      return cat.includes('buket');
    }
    if (f === 'hampers' || f === 'gift') {
      return cat.includes('hamper') || cat.includes('gift');
    }
    if (f === 'kuliner') {
      return cat.includes('kuliner') || cat.includes('makan') || cat.includes('dapur');
    }
    return cat === f || cat.includes(f);
  };

  // Entries filtered by category for calculating summary metrics
  const categoryFilteredEntries = useMemo(() => {
    return cashFlowEntries.filter(e => isCategoryMatch(e.category, selectedCategoryFilter));
  }, [cashFlowEntries, selectedCategoryFilter]);

  const totalIn = useMemo(() => {
    return categoryFilteredEntries
      .filter(e => e.type === 'IN')
      .reduce((sum, e) => sum + e.amount, 0);
  }, [categoryFilteredEntries]);

  const totalOut = useMemo(() => {
    return categoryFilteredEntries
      .filter(e => e.type === 'OUT')
      .reduce((sum, e) => sum + e.amount, 0);
  }, [categoryFilteredEntries]);

  const currentBalance = totalIn - totalOut;

  const filteredEntries = cashFlowEntries.filter(e => {
    const matchesSearch = e.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          e.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesType = filterType === 'ALL' || e.type === filterType;
    const matchesCat = isCategoryMatch(e.category, selectedCategoryFilter);
    return matchesSearch && matchesType && matchesCat;
  });

  // Helper badge color
  const getCategoryBadgeClass = (cat: string) => {
    const c = cat.toLowerCase();
    if (c.includes('empek')) return 'bg-amber-50 text-amber-700 border-amber-200';
    if (c.includes('buket')) return 'bg-rose-50 text-rose-700 border-rose-200';
    if (c.includes('hamper') || c.includes('gift')) return 'bg-purple-50 text-purple-700 border-purple-200';
    if (c.includes('kuliner') || c.includes('makan') || c.includes('dapur')) return 'bg-orange-50 text-orange-700 border-orange-200';
    if (c.includes('modal') || c.includes('invest')) return 'bg-emerald-50 text-emerald-700 border-emerald-200';
    if (c.includes('gaji') || c.includes('sewa')) return 'bg-blue-50 text-blue-700 border-blue-200';
    return 'bg-slate-50 text-slate-700 border-slate-200';
  };

  return (
    <div className="space-y-6 pb-24 md:pb-8">
      {/* Category Fast Switcher Pills */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        <span className="text-xs font-bold text-slate-400 whitespace-nowrap flex items-center gap-1.5 pl-1">
          <Tag className="h-3.5 w-3.5 text-indigo-500" /> Kategori:
        </span>
        {[
          { label: 'Semua Kategori', value: 'ALL' },
          { label: 'Buket', value: 'Buket' },
          { label: 'Empek-empek', value: 'Empek-empek' },
          { label: 'Hampers & Gift', value: 'Hampers' },
          { label: 'Kuliner', value: 'Kuliner' }
        ].map(item => {
          const isActive = selectedCategoryFilter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              onClick={() => setSelectedCategoryFilter(item.value)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all cursor-pointer border ${
                isActive
                  ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm ring-2 ring-indigo-200'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Header Banner & Summary Cards (Menyesuaikan Kategori yang Dipilih) */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-3xl bg-white p-6 shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Uang Masuk</p>
              {selectedCategoryFilter !== 'ALL' && (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                  {selectedCategoryFilter}
                </span>
              )}
            </div>
            <h3 className="text-xl md:text-2xl font-extrabold text-emerald-600 mt-1">{formatRupiah(totalIn)}</h3>
            {selectedCategoryFilter !== 'ALL' && (
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">Khusus kategori {selectedCategoryFilter}</p>
            )}
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <ArrowDownRight className="h-6 w-6" />
          </div>
        </div>

        <div className="rounded-3xl bg-white p-6 shadow-sm border border-slate-100 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Total Uang Keluar</p>
              {selectedCategoryFilter !== 'ALL' && (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200/60">
                  {selectedCategoryFilter}
                </span>
              )}
            </div>
            <h3 className="text-xl md:text-2xl font-extrabold text-rose-600 mt-1">{formatRupiah(totalOut)}</h3>
            {selectedCategoryFilter !== 'ALL' && (
              <p className="text-[11px] text-slate-400 font-medium mt-0.5">Khusus kategori {selectedCategoryFilter}</p>
            )}
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-600">
            <ArrowUpRight className="h-6 w-6" />
          </div>
        </div>

        <div className="rounded-3xl bg-gradient-to-tr from-indigo-900 to-violet-800 p-6 text-white shadow-md flex items-center justify-between">
          <div>
            <div className="flex items-center gap-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">Saldo Kas Bersih</p>
              {selectedCategoryFilter !== 'ALL' && (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-white/20 text-white backdrop-blur-xs">
                  {selectedCategoryFilter}
                </span>
              )}
            </div>
            <h3 className="text-xl md:text-2xl font-extrabold text-white mt-1">{formatRupiah(currentBalance)}</h3>
            {selectedCategoryFilter !== 'ALL' && (
              <p className="text-[11px] text-indigo-200/80 font-medium mt-0.5">Laba bersih kas {selectedCategoryFilter}</p>
            )}
          </div>
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 backdrop-blur-md text-white">
            <Wallet className="h-6 w-6" />
          </div>
        </div>
      </div>

      {/* Action Bar & Filters */}
      <div className="rounded-3xl bg-white p-4 sm:p-5 shadow-sm border border-slate-100 flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto flex-1">
          {/* Search */}
          <div className="flex items-center gap-2 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200 flex-1 min-w-[200px] md:max-w-xs">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Cari transaksi / kategori..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-transparent text-xs font-medium text-slate-800 placeholder-slate-400 focus:outline-hidden"
            />
          </div>

          {/* Type filter */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl text-xs font-bold">
            <button
              onClick={() => setFilterType('ALL')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                filterType === 'ALL' ? 'bg-white text-indigo-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Semua
            </button>
            <button
              onClick={() => setFilterType('IN')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                filterType === 'IN' ? 'bg-white text-emerald-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Masuk
            </button>
            <button
              onClick={() => setFilterType('OUT')}
              className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
                filterType === 'OUT' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Keluar
            </button>
          </div>

          {/* Category filter */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={selectedCategoryFilter}
              onChange={(e) => setSelectedCategoryFilter(e.target.value)}
              className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-hidden cursor-pointer"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="Buket">Buket</option>
              <option value="Empek-empek">Empek-empek</option>
              <option value="Hampers">Hampers</option>
              <option value="Kuliner">Kuliner</option>
              {allExistingCategories
                .filter(c => !['Buket', 'Empek-empek', 'Hampers', 'Kuliner'].includes(c))
                .map((cat, idx) => (
                  <option key={idx} value={cat}>{cat}</option>
                ))}
            </select>
          </div>
        </div>

        {/* Buttons to Add */}
        <div className="flex items-center gap-2 w-full md:w-auto">
          <button
            onClick={() => handleOpenModal('IN')}
            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 transition-all cursor-pointer"
          >
            <ArrowDownRight className="h-4 w-4" />
            + Catat Kas Masuk
          </button>
          <button
            onClick={() => handleOpenModal('OUT')}
            className="flex-1 md:flex-initial inline-flex items-center justify-center gap-1.5 rounded-2xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-rose-700 transition-all cursor-pointer"
          >
            <ArrowUpRight className="h-4 w-4" />
            + Catat Kas Keluar
          </button>
        </div>
      </div>

      {/* Cash Flow Table / List */}
      <div className="rounded-3xl bg-white shadow-sm border border-slate-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">Riwayat Arus Kas</h3>
            {selectedCategoryFilter !== 'ALL' && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold bg-indigo-50 text-indigo-700 px-2.5 py-0.5 rounded-full border border-indigo-100">
                Filter: {selectedCategoryFilter}
                <button onClick={() => setSelectedCategoryFilter('ALL')} className="hover:text-indigo-900 cursor-pointer ml-0.5">×</button>
              </span>
            )}
          </div>
          <span className="text-xs font-semibold text-slate-500">{filteredEntries.length} Catatan</span>
        </div>

        {filteredEntries.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <FileText className="h-12 w-12 mx-auto mb-2 opacity-30" />
            <p className="text-sm font-medium">Belum ada catatan arus kas{selectedCategoryFilter !== 'ALL' ? ` untuk kategori "${selectedCategoryFilter}"` : ''}.</p>
            <p className="text-xs text-slate-400 mt-0.5">Gunakan tombol di atas untuk mencatat uang masuk atau keluar.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-400 font-bold uppercase tracking-wider">
                  <th className="py-3 px-6">Tanggal</th>
                  <th className="py-3 px-6">Jenis</th>
                  <th className="py-3 px-6">Kategori Produk / Transaksi</th>
                  <th className="py-3 px-6">Keterangan</th>
                  <th className="py-3 px-6 text-right">Nominal</th>
                  <th className="py-3 px-6 text-center">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700 font-medium">
                {filteredEntries.map(entry => {
                  const entryDate = new Date(entry.date).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  });
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-6 whitespace-nowrap text-slate-500">{entryDate}</td>
                      <td className="py-3.5 px-6 whitespace-nowrap">
                        {entry.type === 'IN' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 border border-emerald-200/60">
                            <ArrowDownRight className="h-3 w-3" />
                            Masuk
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[11px] font-bold text-rose-700 border border-rose-200/60">
                            <ArrowUpRight className="h-3 w-3" />
                            Keluar
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-6">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${getCategoryBadgeClass(entry.category)}`}>
                          <Tag className="h-3 w-3 opacity-60" />
                          {entry.category}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-slate-600 max-w-xs truncate">{entry.description}</td>
                      <td className={`py-3.5 px-6 text-right font-extrabold ${entry.type === 'IN' ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {entry.type === 'IN' ? '+' : '-'}{formatRupiah(entry.amount)}
                      </td>
                      <td className="py-3.5 px-6 text-center">
                        <button
                          onClick={() => handleDelete(entry.id)}
                          className="p-1.5 rounded-xl bg-rose-50 text-rose-500 hover:bg-rose-100 transition-colors cursor-pointer inline-flex items-center justify-center"
                          title="Hapus Catatan"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Cash Flow Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-16 md:pt-24 pb-16 backdrop-blur-xs overflow-y-auto cursor-pointer" onClick={() => setIsModalOpen(false)}>
          <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 md:p-8 shadow-2xl mb-8 cursor-default" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-5">
              <div className="flex items-center gap-2.5">
                <div className={`flex h-10 w-10 items-center justify-center rounded-2xl ${modalType === 'IN' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>
                  {modalType === 'IN' ? <ArrowDownRight className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-900">
                    {modalType === 'IN' ? 'Catat Uang Kas Masuk' : 'Catat Uang Kas Keluar'}
                  </h3>
                  <p className="text-xs text-slate-500">Pencatatan keuangan kas toko & kategori produk</p>
                </div>
              </div>
              <button
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Tanggal</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden bg-white"
                />
              </div>

              {/* Product Category selection */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Kategori Produk / Transaksi
                  </label>
                  <span className="text-[11px] text-indigo-600 font-semibold">Pilih atau ketik</span>
                </div>

                {/* Quick Selection Buttons for Popular Categories */}
                <div className="mb-2.5">
                  <p className="text-[11px] text-slate-400 font-medium mb-1.5">Pilihan Cepat Kategori Produk:</p>
                  <div className="flex flex-wrap gap-1.5">
                    {['Buket', 'Empek-empek', 'Hampers & Gift', 'Kuliner / Makanan'].map((catName) => {
                      const isSelected = !isCustomCategory && (category === catName || category.includes(catName));
                      return (
                        <button
                          key={catName}
                          type="button"
                          onClick={() => {
                            if (modalType === 'OUT') {
                              handleCategorySelect(`Bahan Baku: ${catName}`);
                            } else {
                              handleCategorySelect(catName);
                            }
                          }}
                          className={`text-xs px-2.5 py-1 rounded-xl font-bold transition-all border cursor-pointer inline-flex items-center gap-1 ${
                            isSelected
                              ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs'
                              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          <ShoppingBag className="h-3 w-3" />
                          {catName}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Category Dropdown */}
                <div className="space-y-2">
                  <select
                    value={isCustomCategory ? '__CUSTOM__' : category}
                    onChange={(e) => handleCategorySelect(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden bg-white"
                  >
                    <optgroup label="Kategori Produk & Penjualan">
                      {(modalType === 'IN' ? categoriesInPresets : categoriesOutPresets).map((cat, idx) => (
                        <option key={idx} value={cat}>{cat}</option>
                      ))}
                    </optgroup>
                    <option value="__CUSTOM__">✍️ + Ketik Kategori Sendiri (Kustom)...</option>
                  </select>

                  {/* Custom category input if selected */}
                  {isCustomCategory && (
                    <div className="pt-1">
                      <div className="relative">
                        <input
                          type="text"
                          required
                          placeholder="Masukkan nama kategori baru (contoh: Empek-empek Panggang, Buket Wisuda)..."
                          value={customCategoryInput}
                          onChange={(e) => {
                            setCustomCategoryInput(e.target.value);
                            setCategory(e.target.value);
                          }}
                          className="w-full rounded-xl border-2 border-indigo-400 bg-indigo-50/20 px-4 py-2.5 text-xs font-bold text-slate-800 focus:border-indigo-600 focus:outline-hidden"
                          autoFocus
                        />
                      </div>
                      <p className="text-[11px] text-slate-400 mt-1">Kategori kustom akan disimpan untuk transaksi kas ini.</p>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Nominal (Rp)</label>
                <input
                  type="number"
                  required
                  min="500"
                  step="500"
                  placeholder="Contoh: 150000"
                  value={amount || ''}
                  onChange={(e) => setAmount(Number(e.target.value))}
                  className="w-full rounded-xl border-2 border-indigo-500 px-4 py-2.5 text-sm font-bold text-indigo-900 bg-indigo-50/30 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Keterangan / Catatan</label>
                <textarea
                  rows={2}
                  placeholder={
                    modalType === 'IN' 
                      ? "Contoh: Penjualan cash empek-empek kapal selam 10 porsi / Buket wisuda..."
                      : "Contoh: Pembelian ikan tenggiri / tepung sagu / kertas wrapping buket..."
                  }
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden"
                ></textarea>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className={`inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs font-bold text-white shadow-md transition-all cursor-pointer ${
                    modalType === 'IN' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-rose-600 hover:bg-rose-700'
                  }`}
                >
                  <CheckCircle className="h-4 w-4" />
                  Simpan Catatan Kas
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
