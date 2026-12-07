import React, { useState, useEffect, useRef } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './firebase';
import { TabType, Material, Product, SaleTransaction, CashFlowEntry, PublicStoreConfig } from './types';
import { initialMaterials, initialProducts } from './data/initialData';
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
  subscribeToPublicCatalog,
  subscribeToPublicStoreConfig,
  syncPublicCatalogProducts,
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

const DEFAULT_PRODUCT_CATEGORIES = [
  'Pakaian',
  'Aksesoris',
  'Kuliner',
  'Kerajinan',
  'Buket',
  'Empek-empek',
  'Lainnya',
];

const PUBLIC_FALLBACK_PRODUCTS: Product[] = initialProducts.map((p) => ({
  id: p.id,
  name: p.name,
  category: p.category,
  description: p.description,
  imageUrl: p.imageUrl,
  sellingPrice: p.sellingPrice,
  materials: [],
}));

export default function App() {
  const initialUrlInvoice =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search).get('invoice')?.trim().toUpperCase() || ''
      : '';

  const [currentTab, setTab] = useState<TabType>(initialUrlInvoice ? 'invoice-check' : 'pos');
  const [lookupInvoiceNumber] = useState<string>(initialUrlInvoice);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Public storefront state (for buyers when seller is not logged in)
  const [publicProducts, setPublicProducts] = useState<Product[]>([]);
  const [publicStoreConfig, setPublicStoreConfig] = useState<PublicStoreConfig | null>(null);

  // Seller-scoped data state
  const [materials, setMaterials] = useState<Material[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [productCategories, setProductCategories] = useState<string[]>(DEFAULT_PRODUCT_CATEGORIES);
  const [transactions, setTransactions] = useState<SaleTransaction[]>([]);
  const [cashFlowEntries, setCashFlowEntries] = useState<CashFlowEntry[]>([]);
  const [activeInvoiceTransaction, setActiveInvoiceTransaction] = useState<SaleTransaction | null>(null);

  const syncedInvoicesRef = useRef<Set<string>>(new Set());
  const syncedCatalogRef = useRef<boolean>(false);
  const prevUidRef = useRef<string | null>(null);

  // Clean up legacy guest mode key if it existed
  useEffect(() => {
    localStorage.removeItem('labacraft_guest_mode');
  }, []);

  // 1. Public storefront catalog & store config listeners (always active for buyers)
  useEffect(() => {
    const unsubCatalog = subscribeToPublicCatalog((items) => {
      setPublicProducts(items);
    });
    const unsubConfig = subscribeToPublicStoreConfig((cfg) => {
      setPublicStoreConfig(cfg);
    });
    return () => {
      unsubCatalog();
      unsubConfig();
    };
  }, []);

  // 2. Listen for Firebase Auth state changes (Seller authentication)
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const prevUid = prevUidRef.current;
      prevUidRef.current = user ? user.uid : null;
      setCurrentUser(user);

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

        // When seller freshly logs in, unlock full dashboard view (unless viewing a direct invoice link)
        if (!prevUid && !initialUrlInvoice) {
          setTab('dashboard');
        }

        await checkAndInitializeUserData(user.uid, user.email || '', initialMaterials, initialProducts);
      } else {
        syncedCatalogRef.current = false;
        setMaterials([]);
        setProducts([]);
        setProductCategories(DEFAULT_PRODUCT_CATEGORIES);
        setTransactions([]);
        setCashFlowEntries([]);
        setTab((prev) => (prev === 'invoice-check' ? 'invoice-check' : 'pos'));
      }
    });

    return () => unsubscribe();
  }, [initialUrlInvoice]);

  // 3. Real-time Firestore sync strictly for logged-in seller (currentUser)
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

      if (!syncedCatalogRef.current && items.length > 0) {
        syncedCatalogRef.current = true;
        syncPublicCatalogProducts(uid, items).catch(() => {});
      }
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

  // Handle updating product categories (Seller only)
  const handleUpdateCategories = (newCategories: string[]) => {
    setProductCategories(newCategories);
    if (currentUser) {
      localStorage.setItem(`labacraft_categories_${currentUser.uid}`, JSON.stringify(newCategories));
      saveUserCategories(currentUser.uid, newCategories).catch((err) => {
        console.error('Error saving product categories:', err);
      });
    }
  };

  // Delete transaction from Laporan Keuangan and restore material stock (Seller only)
  const handleDeleteTransaction = (trx: SaleTransaction) => {
    if (!currentUser) return;

    const restoreMap: Record<string, number> = {};
    trx.items.forEach((item) => {
      const recipe =
        item.materialsUsed && item.materialsUsed.length > 0
          ? item.materialsUsed
          : products.find((p) => p.id === item.productId)?.materials || [];
      recipe.forEach((pm) => {
        const qtyToRestore = Number(pm.quantity) * Number(item.quantity);
        if (pm.materialId && qtyToRestore > 0) {
          restoreMap[pm.materialId] = (restoreMap[pm.materialId] || 0) + qtyToRestore;
        }
      });
    });

    const changedMaterials: Material[] = [];
    const updatedMaterials = materials.map((mat) => {
      const addQty = restoreMap[mat.id];
      if (addQty && addQty > 0) {
        const nextMat: Material = {
          ...mat,
          totalStock: Math.round((mat.totalStock + addQty) * 10000) / 10000,
        };
        changedMaterials.push(nextMat);
        return nextMat;
      }
      return mat;
    });

    if (changedMaterials.length > 0) {
      setMaterials(updatedMaterials);
      localStorage.setItem(`labacraft_materials_${currentUser.uid}`, JSON.stringify(updatedMaterials));
    }

    const updated = transactions.filter((t) => t.id !== trx.id);
    setTransactions(updated);
    localStorage.setItem(`labacraft_transactions_${currentUser.uid}`, JSON.stringify(updated));
    deleteUserTransaction(currentUser.uid, trx.id, trx.invoiceNumber, changedMaterials).catch((err) => {
      console.error('Error deleting transaction:', err);
    });
  };

  const isSeller = Boolean(currentUser);
  const buyerVisibleProducts =
    publicProducts.length > 0
      ? publicProducts.filter((p) => p.isPublicActive !== false)
      : PUBLIC_FALLBACK_PRODUCTS;

  // Enforce buyer-only access: if not seller, only allow 'pos' or 'invoice-check'
  const effectiveTab: TabType = isSeller
    ? currentTab
    : currentTab === 'invoice-check'
      ? 'invoice-check'
      : 'pos';

  return (
    <div className="min-h-screen bg-slate-100 font-sans text-slate-900 selection:bg-indigo-500 selection:text-white">
      {/* Navigation Header */}
      <Navbar
        currentTab={effectiveTab}
        setTab={setTab}
        materials={materials}
        currentUser={currentUser}
        onOpenAuth={() => setIsAuthModalOpen(true)}
      />

      {/* Main Content Container */}
      <main className={`max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 ${activeInvoiceTransaction ? 'print:hidden' : ''}`}>
        {effectiveTab === 'invoice-check' && (
          <InvoiceLookup
            initialInvoiceNumber={lookupInvoiceNumber}
            localTransactions={isSeller ? transactions : []}
            onBack={() => setTab(isSeller ? 'dashboard' : 'pos')}
            backLabel={isSeller ? 'Kembali ke Dashboard' : 'Kembali ke Kasir'}
          />
        )}

        {effectiveTab === 'pos' && (
          <POS
            products={isSeller ? products : buyerVisibleProducts}
            materials={isSeller ? materials : []}
            setMaterials={setMaterials}
            transactions={isSeller ? transactions : []}
            setTransactions={setTransactions}
            onCompleteSale={(trx) => setActiveInvoiceTransaction(trx)}
            userId={currentUser?.uid}
            isSeller={isSeller}
            sellerWhatsapp={publicStoreConfig?.sellerWhatsapp}
          />
        )}

        {isSeller && effectiveTab === 'dashboard' && (
          <Dashboard
            transactions={transactions}
            materials={materials}
            products={products}
            setTab={setTab}
          />
        )}

        {isSeller && effectiveTab === 'products' && (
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

        {isSeller && effectiveTab === 'materials' && (
          <MaterialManager
            materials={materials}
            setMaterials={setMaterials}
            userId={currentUser?.uid}
          />
        )}

        {isSeller && effectiveTab === 'reports' && (
          <ReportManager
            transactions={transactions}
            products={products}
            categories={productCategories}
            onSelectTransaction={(trx) => setActiveInvoiceTransaction(trx)}
            onDeleteTransaction={handleDeleteTransaction}
            userId={currentUser?.uid}
          />
        )}

        {isSeller && effectiveTab === 'cashflow' && (
          <CashFlowManager
            cashFlowEntries={cashFlowEntries}
            setCashFlowEntries={setCashFlowEntries}
            userId={currentUser?.uid}
            products={products}
          />
        )}
      </main>

      {/* Invoice Modal (Seller POS / Reports) */}
      <InvoiceModal
        transaction={activeInvoiceTransaction}
        onClose={() => setActiveInvoiceTransaction(null)}
        userId={currentUser?.uid}
      />

      {/* Seller Login & Account Config Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={currentUser}
        sellerWhatsapp={publicStoreConfig?.sellerWhatsapp || ''}
      />
    </div>
  );
}
