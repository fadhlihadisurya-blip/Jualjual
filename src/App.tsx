import React, { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './firebase';
import { TabType, Material, Product, SaleTransaction, CashFlowEntry } from './types';
import { initialMaterials, initialProducts, initialTransactions } from './data/initialData';
import { Navbar } from './components/Navbar';
import { Dashboard } from './components/Dashboard';
import { POS } from './components/POS';
import { ProductManager } from './components/ProductManager';
import { MaterialManager } from './components/MaterialManager';
import { ReportManager } from './components/ReportManager';
import { CashFlowManager } from './components/CashFlowManager';
import { InvoiceModal } from './components/InvoiceModal';
import { InvoiceLookup } from './components/InvoiceLookup';
import { AuthModal } from './components/AuthModal';
import {
  subscribeToUserMaterials,
  subscribeToUserProducts,
  subscribeToUserTransactions,
  subscribeToUserCashFlow,
  subscribeToUserCategories,
  saveUserCategories,
  checkAndInitializeUserData,
  deleteUserTransaction,
  syncPublicInvoice,
} from './services/firestoreService';
import { LogIn, ShieldCheck, Search, FileSearch } from 'lucide-react';

const DEFAULT_PRODUCT_CATEGORIES = [
  'Pakaian',
  'Aksesoris',
  'Kuliner',
  'Kerajinan',
  'Buket',
  'Empek-empek',
  'Lainnya',
];

export default function App() {
  const initialUrlInvoice =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invoice')?.trim().toUpperCase() || ''
      : '';

  const [currentTab, setTab] = useState<TabType>(initialUrlInvoice ? 'invoice-check' : 'dashboard');
  const [lookupInvoiceNumber, setLookupInvoiceNumber] = useState<string>(initialUrlInvoice);
  const [welcomeInvoiceQuery, setWelcomeInvoiceQuery] = useState<string>('');
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // User-scoped data state
  const [materials, setMaterials] = useState<Material[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCategories, setProductCategories] = useState<string[]>(DEFAULT_PRODUCT_CATEGORIES);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [cashFlowEntries, setCashFlowEntries] = useState<CashFlowEntry[]>([]);
  const [activeInvoiceTransaction, setActiveInvoiceTransaction] = useState<SaleTransaction | null>(null);

  const syncedInvoicesRef = useRef<Set<string>>(new Set());

  // 1. Listen for Firebase Auth state changes
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      setAuthLoading(false);

      if (user) {
        const userMatKey = `labacraft_materials_${user.uid}`;
        const userProdKey = `labacraft_products_${user.uid}`;
        const userCatKey = `labacraft_categories_${user.uid}`;
        const userTrxKey = `labacraft_transactions_${user.uid}`;
        const userCfKey = `labacraft_cashflow_${user.uid}`;

        const savedMats = localStorage.getItem(userMatKey);
        setMaterials(savedMats ? JSON.parse(savedMats) : []);

        const savedProds = localStorage.getItem(userProdKey);
        setProducts(savedProds ? JSON.parse(savedProds) : []);

        const savedCats = localStorage.getItem(userCatKey);
        setProductCategories(savedCats ? JSON.parse(savedCats) : DEFAULT_PRODUCT_CATEGORIES);

        const savedTrx = localStorage.getItem(userTrxKey);
        setTransactions(savedTrx ? JSON.parse(savedTrx) : []);

        const savedCf = localStorage.getItem(userCfKey);
        setCashFlowEntries(savedCf ? JSON.parse(savedCf) : []);

        await checkAndInitializeUserData(user.uid, user.email || '', initialMaterials, initialProducts);
      } else {
        const isGuest = localStorage.getItem('labacraft_guest_mode') === 'true';
        if (isGuest) {
          const savedMats = localStorage.getItem('labacraft_materials_guest');
          setMaterials(savedMats ? JSON.parse(savedMats) : initialMaterials);
          const savedProds = localStorage.getItem('labacraft_products_guest');
          setProducts(savedProds ? JSON.parse(savedProds) : initialProducts);
          const savedCats = localStorage.getItem('labacraft_categories_guest');
          setProductCategories(savedCats ? JSON.parse(savedCats) : DEFAULT_PRODUCT_CATEGORIES);
          const savedTrx = localStorage.getItem('labacraft_transactions_guest');
          setTransactions(savedTrx ? JSON.parse(savedTrx) : initialTransactions);
          const savedCf = localStorage.getItem('labacraft_cashflow_guest');
          setCashFlowEntries(savedCf ? JSON.parse(savedCf) : []);
        } else {
          setMaterials([]);
          setProducts([]);
          setProductCategories(DEFAULT_PRODUCT_CATEGORIES);
          setTransactions([]);
          setCashFlowEntries([]);
        }
      }
    });

    return () => unsubscribe();
  }, []);

  // 2. Real-time Firestore sync strictly for currentUser
  useEffect(() => {
    if (!currentUser) return;

    const uid = currentUser.uid;

    const unsubMaterials = subscribeToUserMaterials(uid, (items) => {
      setMaterials(items);
      localStorage.setItem(`labacraft_materials_${uid}`, JSON.stringify(items));
    });

    const unsubProducts = subscribeToUserProducts(uid, (items) => {
      setProducts(items);
      localStorage.setItem(`labacraft_products_${uid}`, JSON.stringify(items));
    });

    const unsubCategories = subscribeToUserCategories(uid, (cats) => {
      if (cats && cats.length > 0) {
        setProductCategories(cats);
        localStorage.setItem(`labacraft_categories_${uid}`, JSON.stringify(cats));
      }
    });

    const unsubTransactions = subscribeToUserTransactions(uid, (items) => {
      setTransactions(items);
      localStorage.setItem(`labacraft_transactions_${uid}`, JSON.stringify(items));

      items.slice(0, 30).forEach((trx) => {
        if (!syncedInvoicesRef.current.has(trx.invoiceNumber)) {
          syncedInvoicesRef.current.add(trx.invoiceNumber);
          syncPublicInvoice(uid, trx).catch(() => {});
        }
      });
    });

    const unsubCashFlow = subscribeToUserCashFlow(uid, (items) => {
      setCashFlowEntries(items);
      localStorage.setItem(`labacraft_cashflow_${uid}`, JSON.stringify(items));
    });

    return () => {
      unsubMaterials();
      unsubProducts();
      unsubCategories();
      unsubTransactions();
      unsubCashFlow();
    };
  }, [currentUser]);

  // Keep guest mode transactions persisted in localStorage
  useEffect(() => {
    if (!currentUser && localStorage.getItem('labacraft_guest_mode') === 'true') {
      localStorage.setItem('labacraft_transactions_guest', JSON.stringify(transactions));
    }
  }, [transactions, currentUser]);

  // Handle updating product categories
  const handleUpdateCategories = (newCategories: string[]) => {
    setProductCategories(newCategories);
    if (currentUser) {
      localStorage.setItem(`labacraft_categories_${currentUser.uid}`, JSON.stringify(newCategories));
      saveUserCategories(currentUser.uid, newCategories).catch((err) => {
        console.error('Error saving product categories:', err);
      });
    } else if (localStorage.getItem('labacraft_guest_mode') === 'true') {
      localStorage.setItem('labacraft_categories_guest', JSON.stringify(newCategories));
    }
  };

  // Handle activating guest mode
  const handleEnableGuestMode = () => {
    localStorage.setItem('labacraft_guest_mode', 'true');
    setMaterials(initialMaterials);
    setProducts(initialProducts);
    setProductCategories(DEFAULT_PRODUCT_CATEGORIES);
    setTransactions(initialTransactions);
    setCashFlowEntries([]);
    if (currentTab === 'invoice-check') {
      setTab('dashboard');
    }
  };

  // Delete transaction from Laporan Keuangan
  const handleDeleteTransaction = (trx: SaleTransaction) => {
    const updated = transactions.filter((t) => t.id !== trx.id);
    setTransactions(updated);

    if (currentUser) {
      localStorage.setItem(`labacraft_transactions_${currentUser.uid}`, JSON.stringify(updated));
      deleteUserTransaction(currentUser.uid, trx.id, trx.invoiceNumber).catch((err) => {
        console.error('Error deleting transaction:', err);
      });
    } else if (localStorage.getItem('labacraft_guest_mode') === 'true') {
      localStorage.setItem('labacraft_transactions_guest', JSON.stringify(updated));
    }
  };

  const handleWelcomeInvoiceSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = welcomeInvoiceQuery.trim().toUpperCase();
    if (!cleaned) return;
    setLookupInvoiceNumber(cleaned);
    setTab('invoice-check');
  };

  const isAppUnlocked = Boolean(currentUser || materials.length > 0);

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900 selection:bg-indigo-500 selection:text-white">
      {/* Navigation Header */}
      <Navbar
        currentTab={currentTab}
        setTab={setTab}
        materials={materials}
        currentUser={currentUser}
        onOpenAuth={() => setIsAuthModalOpen(true)}
      />

      {/* Public Invoice Lookup Tab (Accessible even when not logged in) */}
      {currentTab === 'invoice-check' && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          <InvoiceLookup
            initialInvoiceNumber={lookupInvoiceNumber}
            localTransactions={transactions}
            onBack={() => setTab('dashboard')}
            backLabel={isAppUnlocked ? 'Kembali ke Dashboard' : 'Kembali ke Beranda'}
          />
        </main>
      )}

      {/* If not logged in and not in guest mode, show Welcome + Public Invoice Search */}
      {currentTab !== 'invoice-check' && !currentUser && !authLoading && materials.length === 0 && (
        <div className="max-w-xl mx-auto mt-10 px-4 space-y-5 pb-12">
          <div className="p-8 bg-white rounded-3xl shadow-xl border border-slate-100 text-center space-y-5">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-indigo-50 text-indigo-600">
              <ShieldCheck className="h-8 w-8" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">Selamat Datang di JualJual POS</h2>
              <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                Untuk memastikan data stok bahan baku, resep produk, dan pencatatan arus kas ditampilkan sesuai dengan akun Anda, silakan masuk ke akun toko Anda.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <button
                onClick={() => setIsAuthModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all cursor-pointer"
              >
                <LogIn className="h-4 w-4" />
                Masuk atau Buat Akun
              </button>
              <button
                onClick={handleEnableGuestMode}
                className="inline-flex items-center justify-center rounded-2xl bg-slate-100 px-5 py-3 text-sm font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Jelajahi Mode Demo
              </button>
            </div>
          </div>

          {/* Public Invoice Checker Card */}
          <div className="p-6 bg-white rounded-3xl shadow-sm border border-slate-100 space-y-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <FileSearch className="h-4 w-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">Cek Nomor Invoice Pelanggan</h3>
                <p className="text-[11px] text-slate-500">Masukkan nomor invoice unik untuk memeriksa nota pembelian Anda.</p>
              </div>
            </div>
            <form onSubmit={handleWelcomeInvoiceSearch} className="flex gap-2">
              <input
                type="text"
                value={welcomeInvoiceQuery}
                onChange={(e) => setWelcomeInvoiceQuery(e.target.value)}
                placeholder="Nomor Invoice (contoh: INV-20261203-...)"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-mono font-semibold text-slate-800 placeholder:font-sans placeholder:font-normal placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-hidden uppercase"
              />
              <button
                type="submit"
                disabled={!welcomeInvoiceQuery.trim()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Search className="h-3.5 w-3.5" />
                Cek
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Main Content Container */}
      {currentTab !== 'invoice-check' && isAppUnlocked && (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          {currentTab === 'dashboard' && (
            <Dashboard
              transactions={transactions}
              materials={materials}
              products={products}
              setTab={setTab}
            />
          )}

          {currentTab === 'pos' && (
            <POS
              products={products}
              materials={materials}
              setMaterials={setMaterials}
              transactions={transactions}
              setTransactions={setTransactions}
              onCompleteSale={(trx) => setActiveInvoiceTransaction(trx)}
              userId={currentUser?.uid}
            />
          )}

          {currentTab === 'products' && (
            <ProductManager
              products={products}
              setProducts={setProducts}
              materials={materials}
              setMaterials={setMaterials}
              categories={productCategories}
              onUpdateCategories={handleUpdateCategories}
              userId={currentUser?.uid}
            />
          )}

          {currentTab === 'materials' && (
            <MaterialManager
              materials={materials}
              setMaterials={setMaterials}
              userId={currentUser?.uid}
            />
          )}

          {currentTab === 'reports' && (
            <ReportManager
              transactions={transactions}
              products={products}
              categories={productCategories}
              onSelectTransaction={(trx) => setActiveInvoiceTransaction(trx)}
              onDeleteTransaction={handleDeleteTransaction}
              userId={currentUser?.uid}
            />
          )}

          {currentTab === 'cashflow' && (
            <CashFlowManager
              cashFlowEntries={cashFlowEntries}
              setCashFlowEntries={setCashFlowEntries}
              userId={currentUser?.uid}
              products={products}
            />
          )}
        </main>
      )}

      {/* Invoice Modal */}
      <InvoiceModal
        transaction={activeInvoiceTransaction}
        onClose={() => setActiveInvoiceTransaction(null)}
        userId={currentUser?.uid}
      />

      {/* Email/Password Auth Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
      />
    </div>
  );
}
