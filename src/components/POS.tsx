import React, { useState, useEffect } from 'react';
import { Product, Material, CartItem, SaleTransaction, ProductMaterial } from '../types';
import { calculateProductProfit, formatRupiah } from '../utils/calculator';
import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Search,
  CheckCircle,
  AlertTriangle,
  User,
  X,
  PlusCircle,
  MinusCircle,
  Edit3,
  Banknote,
  MessageCircle,
  Phone,
  FileText,
  LayoutGrid,
  Grid3X3,
  List,
  ZoomIn
} from 'lucide-react';
import { saveUserSaleTransaction, saveUserMaterial, checkPublicInvoiceExists } from '../services/firestoreService';
import { MaterialSelect } from './MaterialSelect';
import { generateGuaranteedUniqueInvoiceNumber, buildBuyerWhatsAppOrderLink } from '../utils/invoice';

type PosViewMode = 'medium' | 'small' | 'list';
const DEFAULT_PRODUCT_IMAGE = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&q=80&w=600';

interface POSProps {
  products: Product[];
  materials: Material[];
  setMaterials: React.Dispatch<React.SetStateAction<Material[]>>;
  transactions: SaleTransaction[];
  setTransactions: React.Dispatch<React.SetStateAction<SaleTransaction[]>>;
  onCompleteSale: (transaction: SaleTransaction) => void;
  userId?: string;
  isSeller: boolean;
  sellerWhatsapp?: string;
}

export const POS: React.FC<POSProps> = ({
  products,
  materials,
  setMaterials,
  transactions,
  setTransactions,
  onCompleteSale,
  userId,
  isSeller,
  sellerWhatsapp
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('Semua');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderNotes, setOrderNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Tunai' | 'Transfer Bank' | 'QRIS' | 'E-Wallet'>('QRIS');
  const [cashTendered, setCashTendered] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState('');
  const [addedToastProduct, setAddedToastProduct] = useState<string | null>(null);
  const [isCheckingOut, setIsCheckingOut] = useState(false);

  // POS Product Click Modal State (Seller mode only: Customizing Materials & Manual Selling Price)
  const [clickedProduct, setClickedProduct] = useState<Product | null>(null);
  const [customSellingPrice, setCustomSellingPrice] = useState<number>(0);
  const [customMaterials, setCustomMaterials] = useState<ProductMaterial[]>([]);

  // Full-image Lightbox Modal State
  const [previewImageProduct, setPreviewImageProduct] = useState<Product | null>(null);

  // POS Layout View Mode ('medium' | 'small' | 'list') for both Seller and Buyer
  const viewStorageKey = isSeller ? 'pos_seller_view_mode' : 'pos_buyer_view_mode';
  const [viewMode, setViewMode] = useState<PosViewMode>(() => {
    try {
      const saved = localStorage.getItem(viewStorageKey);
      if (saved === 'medium' || saved === 'small' || saved === 'list') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'medium';
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(viewStorageKey);
      if (saved === 'medium' || saved === 'small' || saved === 'list') {
        setViewMode(saved);
      } else {
        setViewMode('medium');
      }
    } catch {
      setViewMode('medium');
    }
  }, [viewStorageKey]);

  const activeViewMode: PosViewMode = viewMode;

  const handleChangeViewMode = (mode: PosViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem(viewStorageKey, mode);
    } catch {
      // ignore storage errors
    }
  };

  useEffect(() => {
    if (!previewImageProduct) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPreviewImageProduct(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewImageProduct]);

  const handleOpenImagePreview = (e: React.MouseEvent, product: Product) => {
    e.stopPropagation();
    setPreviewImageProduct(product);
  };

  const categories = ['Semua', ...Array.from(new Set(products.map(p => p.category)))];

  const filteredProducts = products.filter(p => {
    const matchesSearch = p.name.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCategory = selectedCategory === 'Semua' || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const handleBuyerAddToCart = (product: Product) => {
    const existingIndex = cart.findIndex(item => item.product.id === product.id);
    if (existingIndex > -1) {
      const updated = [...cart];
      updated[existingIndex].quantity += 1;
      setCart(updated);
    } else {
      setCart([...cart, { product, quantity: 1 }]);
    }
    setAddedToastProduct(product.id);
    setTimeout(() => {
      setAddedToastProduct(prev => (prev === product.id ? null : prev));
    }, 900);
  };

  const handleProductClick = (product: Product) => {
    if (!isSeller) {
      handleBuyerAddToCart(product);
      return;
    }
    setClickedProduct(product);
    setCustomSellingPrice(product.sellingPrice);
    setCustomMaterials(product.materials ? product.materials.map(m => ({ ...m })) : []);
  };

  const handleAddMaterialRow = () => {
    if (materials.length === 0) return;
    const available = materials.find(m => !customMaterials.some(cm => cm.materialId === m.id)) || materials[0];
    setCustomMaterials([...customMaterials, { materialId: available.id, quantity: 1 }]);
  };

  const handleRemoveMaterialRow = (index: number) => {
    setCustomMaterials(customMaterials.filter((_, i) => i !== index));
  };

  const handleUpdateMaterialRow = (index: number, field: 'materialId' | 'quantity', value: string | number) => {
    const updated = [...customMaterials];
    if (field === 'materialId') {
      updated[index].materialId = value as string;
    } else {
      updated[index].quantity = Number(value);
    }
    setCustomMaterials(updated);
  };

  const handleAddNewMaterialOnTheFly = (name: string, index: number) => {
    const newMat: Material = {
      id: `mat-${Date.now()}`,
      name,
      unit: 'pcs',
      totalStock: 100,
      purchasePrice: 0,
      initialQuantity: 100,
      minStock: 5,
      unitCost: 0
    };
    setMaterials(prev => [...prev, newMat]);
    if (userId) {
      saveUserMaterial(userId, newMat).catch(err => console.error("Error saving on-the-fly material:", err));
    }
    handleUpdateMaterialRow(index, 'materialId', newMat.id);
  };

  const handleAddToCartWithCustomizations = () => {
    if (!clickedProduct) return;

    const newItem: CartItem = {
      product: clickedProduct,
      quantity: 1,
      customMaterials: customMaterials,
      customSellingPrice: customSellingPrice
    };

    const existingIndex = cart.findIndex(item => item.product.id === clickedProduct.id);
    if (existingIndex > -1) {
      const updated = [...cart];
      updated[existingIndex].quantity += 1;
      updated[existingIndex].customMaterials = customMaterials;
      updated[existingIndex].customSellingPrice = customSellingPrice;
      setCart(updated);
    } else {
      setCart([...cart, newItem]);
    }

    setClickedProduct(null);
  };

  const updateQuantity = (index: number, delta: number) => {
    const updated = [...cart];
    const newQty = updated[index].quantity + delta;
    if (newQty > 0) {
      updated[index].quantity = newQty;
      setCart(updated);
    } else {
      setCart(cart.filter((_, i) => i !== index));
    }
  };

  const removeFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const getItemHPP = (item: CartItem): number => {
    if (!isSeller) return 0;
    const mats = item.customMaterials || item.product.materials;
    if (!mats) return 0;
    let hpp = 0;
    for (const pm of mats) {
      const mat = materials.find(m => m.id === pm.materialId);
      if (mat) {
        const unitCost = mat.initialQuantity > 0 ? mat.purchasePrice / mat.initialQuantity : mat.unitCost || 0;
        hpp += unitCost * pm.quantity;
      }
    }
    return Math.round(hpp);
  };

  const totalCartAmount = cart.reduce((acc, item) => {
    const price = item.customSellingPrice !== undefined ? item.customSellingPrice : item.product.sellingPrice;
    return acc + (price * item.quantity);
  }, 0);

  const totalCartModal = isSeller
    ? cart.reduce((acc, item) => {
        const hpp = getItemHPP(item);
        return acc + (hpp * item.quantity);
      }, 0)
    : 0;

  const totalCartProfit = totalCartAmount - totalCartModal;
  const changeAmount = cashTendered > totalCartAmount ? cashTendered - totalCartAmount : 0;

  const handleCheckout = async () => {
    if (!isSeller || cart.length === 0 || isCheckingOut) return;
    setErrorMessage('');

    if (paymentMethod === 'Tunai') {
      if (cashTendered < totalCartAmount) {
        setErrorMessage(`Uang tunai yang diserahkan (${formatRupiah(cashTendered)}) kurang dari total tagihan (${formatRupiah(totalCartAmount)}).`);
        return;
      }
    }

    // Check if raw materials are sufficient
    const requiredMaterialsMap: { [materialId: string]: number } = {};
    for (const item of cart) {
      const mats = item.customMaterials || item.product.materials;
      for (const pm of mats) {
        requiredMaterialsMap[pm.materialId] = (requiredMaterialsMap[pm.materialId] || 0) + (pm.quantity * item.quantity);
      }
    }

    for (const [matId, reqQty] of Object.entries(requiredMaterialsMap)) {
      const mat = materials.find(m => m.id === matId);
      if (mat && mat.totalStock < reqQty) {
        setErrorMessage(`Stok bahan baku "${mat.name}" tidak mencukupi! Tersedia: ${mat.totalStock} ${mat.unit}, dibutuhkan: ${reqQty} ${mat.unit}.`);
        return;
      }
    }

    setIsCheckingOut(true);

    try {
      // Deduct materials stock
      const updatedMaterials = materials.map(mat => {
        const needed = requiredMaterialsMap[mat.id];
        if (needed) {
          return { ...mat, totalStock: Math.max(0, mat.totalStock - needed) };
        }
        return mat;
      });
      setMaterials(updatedMaterials);

      const invoiceNumber = await generateGuaranteedUniqueInvoiceNumber(
        transactions.map(t => t.invoiceNumber),
        checkPublicInvoiceExists
      );

      const transactionItems = cart.map(item => {
        const unitCost = getItemHPP(item);
        const sellingPrice = item.customSellingPrice !== undefined ? item.customSellingPrice : item.product.sellingPrice;
        const subtotal = sellingPrice * item.quantity;
        const subtotalModal = unitCost * item.quantity;
        const matsUsed = (item.customMaterials || item.product.materials || []).map(m => ({
          materialId: m.materialId,
          quantity: m.quantity
        }));
        return {
          productId: item.product.id,
          productName: item.product.name,
          category: item.product.category,
          quantity: item.quantity,
          sellingPrice,
          unitCost,
          subtotal,
          subtotalModal,
          profit: subtotal - subtotalModal,
          materialsUsed: matsUsed
        };
      });

      const newTransaction: SaleTransaction = {
        id: `trx-${Date.now()}`,
        invoiceNumber,
        date: new Date().toISOString(),
        customerName: customerName.trim() || 'Pelanggan Umum',
        customerPhone: customerPhone.trim(),
        items: transactionItems,
        totalAmount: totalCartAmount,
        totalModal: totalCartModal,
        totalProfit: totalCartProfit,
        paymentMethod,
        ...(paymentMethod === 'Tunai' ? { cashTendered, changeAmount } : {})
      };

      setTransactions([newTransaction, ...transactions]);
      setCart([]);
      setCustomerName('');
      setCustomerPhone('');
      setCashTendered(0);

      if (userId) {
        saveUserSaleTransaction(userId, newTransaction, updatedMaterials).catch(err => {
          console.error("Firestore transaction save error:", err);
        });
      }

      onCompleteSale(newTransaction);
    } finally {
      setIsCheckingOut(false);
    }
  };

  const buyerWaOrderLink = buildBuyerWhatsAppOrderLink({
    items: cart.map((item) => ({
      name: item.product.name,
      quantity: item.quantity,
      price: item.customSellingPrice !== undefined ? item.customSellingPrice : item.product.sellingPrice,
    })),
    totalAmount: totalCartAmount,
    customerName,
    customerPhone,
    paymentMethod,
    notes: orderNotes,
    sellerWhatsapp,
  });

  let previewHPP = 0;
  for (const cm of customMaterials) {
    const mat = materials.find(m => m.id === cm.materialId);
    if (mat) {
      const uc = mat.initialQuantity > 0 ? mat.purchasePrice / mat.initialQuantity : mat.unitCost || 0;
      previewHPP += uc * cm.quantity;
    }
  }
  previewHPP = Math.round(previewHPP);
  const previewProfit = customSellingPrice - previewHPP;
  const previewMargin = customSellingPrice > 0 ? (previewProfit / customSellingPrice) * 100 : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pb-24 md:pb-8">
      
      {/* Left Column: Product Selection Catalog (7 cols) */}
      <div className="lg:col-span-7 space-y-4">
        
        <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-100 space-y-4">
          <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200">
            <Search className="h-5 w-5 text-slate-400 ml-1" />
            <input
              type="text"
              placeholder={isSeller ? 'Cari produk yang dijual...' : 'Cari produk yang ingin dipesan...'}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-transparent text-sm text-slate-800 placeholder-slate-400 focus:outline-hidden"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat, idx) => (
              <button
                key={idx}
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-xl px-4 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-200'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Tampilan Katalog:
            </span>
            <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 gap-1">
              <button
                type="button"
                onClick={() => handleChangeViewMode('medium')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeViewMode === 'medium'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Thumbnail Sedang</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('small')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeViewMode === 'small'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Grid3X3 className="h-3.5 w-3.5" />
                <span>Thumbnail Kecil</span>
              </button>
              <button
                type="button"
                onClick={() => handleChangeViewMode('list')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  activeViewMode === 'list'
                    ? 'bg-white text-indigo-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <List className="h-3.5 w-3.5" />
                <span>List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Product Cards / List View */}
        <div
          className={
            activeViewMode === 'list'
              ? 'flex flex-col gap-2.5 max-h-[600px] overflow-y-auto pr-1'
              : activeViewMode === 'small'
              ? 'grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[600px] overflow-y-auto pr-1'
              : 'grid grid-cols-1 sm:grid-cols-2 gap-4 max-h-[600px] overflow-y-auto pr-1'
          }
        >
          {filteredProducts.length === 0 ? (
            <div className="col-span-full text-center py-12 text-slate-400 bg-white rounded-3xl border border-slate-100">
              Tidak ada produk ditemukan.
            </div>
          ) : (
            filteredProducts.map((prod) => {
              const sellerStats = isSeller ? calculateProductProfit(prod, materials) : null;
              const isJustAdded = addedToastProduct === prod.id;
              const imageSrc = prod.imageUrl || DEFAULT_PRODUCT_IMAGE;

              if (activeViewMode === 'list') {
                return (
                  <div
                    key={prod.id}
                    onClick={() => handleProductClick(prod)}
                    className="group rounded-2xl bg-white p-2.5 sm:p-3 shadow-sm border border-slate-100 hover:border-indigo-500 hover:shadow-md transition-all cursor-pointer flex items-center gap-3"
                  >
                    <div
                      onClick={(e) => handleOpenImagePreview(e, prod)}
                      title="Klik untuk lihat gambar utuh"
                      className="relative h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-xl bg-slate-100 overflow-hidden cursor-zoom-in"
                    >
                      <img
                        src={imageSrc}
                        alt={prod.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute bottom-1 right-1 rounded-md bg-black/50 p-0.5 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                        <ZoomIn className="h-3 w-3" />
                      </span>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 shrink-0">
                          {prod.category}
                        </span>
                        <h3 className="font-bold text-sm text-slate-900 truncate group-hover:text-indigo-600 transition-colors">
                          {prod.name}
                        </h3>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
                        <span className="text-sm font-extrabold text-slate-900">
                          {formatRupiah(prod.sellingPrice)}
                        </span>
                        {isSeller && sellerStats && (
                          <span className="text-[11px] font-medium text-slate-400">
                            Modal: {formatRupiah(sellerStats.hpp)}
                          </span>
                        )}
                      </div>
                    </div>

                    <div
                      className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors whitespace-nowrap ${
                        isJustAdded
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white'
                      }`}
                    >
                      {isSeller ? (
                        <>
                          <Edit3 className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">Pilih Bahan & Harga</span>
                          <span className="sm:hidden">Pilih</span>
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="h-3.5 w-3.5" />
                          <span className="hidden sm:inline">
                            {isJustAdded ? 'Ditambahkan!' : 'Masukkan ke Keranjang'}
                          </span>
                          <span className="sm:hidden">
                            {isJustAdded ? 'Masuk!' : '+ Keranjang'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                );
              }

              if (activeViewMode === 'small') {
                return (
                  <div
                    key={prod.id}
                    onClick={() => handleProductClick(prod)}
                    className="group rounded-2xl bg-white p-2.5 shadow-sm border border-slate-100 hover:border-indigo-500 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
                  >
                    <div>
                      <div
                        onClick={(e) => handleOpenImagePreview(e, prod)}
                        title="Klik untuk lihat gambar utuh"
                        className="relative h-24 w-full rounded-xl bg-slate-100 overflow-hidden mb-2 cursor-zoom-in"
                      >
                        <img
                          src={imageSrc}
                          alt={prod.name}
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <span className="absolute top-1.5 left-1.5 max-w-[75%] truncate rounded-md bg-white/90 backdrop-blur-md px-1.5 py-0.5 text-[9px] font-bold text-indigo-700 shadow-2xs">
                          {prod.category}
                        </span>
                        <span className="absolute bottom-1.5 right-1.5 rounded-md bg-black/50 p-1 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                          <ZoomIn className="h-3 w-3" />
                        </span>
                      </div>
                      <h3 className="text-xs font-bold text-slate-900 line-clamp-1 group-hover:text-indigo-600 transition-colors">
                        {prod.name}
                      </h3>
                    </div>

                    <div className="mt-2 pt-2 border-t border-slate-100 space-y-2">
                      <div className="tabular-nums">
                        {isSeller && sellerStats ? (
                          <span className="block text-[9px] font-medium text-slate-400 uppercase">
                            Modal: {formatRupiah(sellerStats.hpp)}
                          </span>
                        ) : (
                          <span className="block text-[9px] font-medium text-slate-400 uppercase">Harga</span>
                        )}
                        <p className="text-xs font-extrabold text-slate-900">{formatRupiah(prod.sellingPrice)}</p>
                      </div>
                      <div
                        className={`w-full inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[10px] font-bold transition-colors whitespace-nowrap ${
                          isJustAdded
                            ? 'bg-emerald-600 text-white'
                            : 'bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white'
                        }`}
                      >
                        {isSeller ? (
                          <>
                            <Edit3 className="h-3 w-3 shrink-0" />
                            <span className="truncate">Pilih Bahan & Harga</span>
                          </>
                        ) : (
                          <>
                            <ShoppingCart className="h-3 w-3 shrink-0" />
                            <span className="truncate">
                              {isJustAdded ? 'Ditambahkan!' : 'Masukkan ke Keranjang'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={prod.id}
                  onClick={() => handleProductClick(prod)}
                  className="group rounded-3xl bg-white p-4 shadow-sm border border-slate-100 hover:border-indigo-500 hover:shadow-md transition-all cursor-pointer flex flex-col justify-between"
                >
                  <div>
                    <div
                      onClick={(e) => handleOpenImagePreview(e, prod)}
                      title="Klik untuk lihat gambar utuh"
                      className="relative h-36 w-full rounded-2xl bg-slate-100 overflow-hidden mb-3 cursor-zoom-in"
                    >
                      <img
                        src={imageSrc}
                        alt={prod.name}
                        className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <span className="absolute top-2 left-2 rounded-lg bg-white/90 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-bold text-indigo-700 shadow-2xs">
                        {prod.category}
                      </span>
                      <span className="absolute bottom-2 right-2 rounded-lg bg-black/55 px-2 py-1 text-[10px] font-semibold text-white inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <ZoomIn className="h-3 w-3" />
                        Lihat Utuh
                      </span>
                    </div>
                    <h3 className="font-bold text-slate-900 line-clamp-1 group-hover:text-indigo-600 transition-colors">{prod.name}</h3>
                    <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                      {prod.description || (isSeller ? 'Klik untuk atur bahan & harga' : 'Klik untuk masukkan ke keranjang')}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                    <div>
                      {isSeller && sellerStats ? (
                        <span className="text-[10px] font-medium text-slate-400 uppercase tabular-nums">
                          Modal: {formatRupiah(sellerStats.hpp)}
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-400 uppercase">Harga</span>
                      )}
                      <p className="text-sm font-extrabold text-slate-900 tabular-nums">{formatRupiah(prod.sellingPrice)}</p>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                        isJustAdded
                          ? 'bg-emerald-600 text-white'
                          : 'bg-indigo-50 text-indigo-700 group-hover:bg-indigo-600 group-hover:text-white'
                      }`}
                    >
                      {isSeller ? (
                        <>
                          <Edit3 className="h-3 w-3" />
                          Pilih Bahan & Harga
                        </>
                      ) : (
                        <>
                          <ShoppingCart className="h-3 w-3" />
                          {isJustAdded ? 'Ditambahkan!' : 'Masukkan ke Keranjang'}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

      </div>

      {/* Right Column: Cart & Checkout (5 cols) */}
      <div className="lg:col-span-5 bg-white rounded-3xl p-6 shadow-sm border border-slate-100 flex flex-col justify-between h-fit sticky top-24">
        <div>
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-4">
            <div className="flex items-center space-x-2">
              <ShoppingCart className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-bold text-slate-900">Keranjang Belanja</h2>
            </div>
            <span className="rounded-full bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-700 tabular-nums">
              {cart.reduce((a, b) => a + b.quantity, 0)} Item
            </span>
          </div>

          {errorMessage && (
            <div className="mb-4 rounded-2xl bg-rose-50 p-3 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {cart.length === 0 ? (
            <div className="text-center py-16 text-slate-400">
              <ShoppingCart className="h-12 w-12 mx-auto mb-2 opacity-30" />
              <p className="text-sm font-medium">Keranjang masih kosong.</p>
              <p className="text-xs text-slate-400 mt-0.5">
                {isSeller
                  ? 'Klik produk di sebelah kiri untuk memilih bahan & harga.'
                  : 'Klik produk di sebelah kiri untuk memasukkan ke keranjang.'}
              </p>
            </div>
          ) : (
            <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
              {cart.map((item, index) => {
                const itemPrice = item.customSellingPrice !== undefined ? item.customSellingPrice : item.product.sellingPrice;
                return (
                  <div key={index} className="flex items-center justify-between p-3 rounded-2xl bg-slate-50 border border-slate-100">
                    <div className="flex-1 pr-2">
                      <h4 className="text-sm font-bold text-slate-900 line-clamp-1">{item.product.name}</h4>
                      <p className="text-xs text-slate-500 tabular-nums">{formatRupiah(itemPrice)} × {item.quantity}</p>
                    </div>

                    <div className="flex items-center space-x-2">
                      <div className="flex items-center border border-slate-200 rounded-xl bg-white overflow-hidden shadow-2xs">
                        <button
                          type="button"
                          onClick={() => updateQuantity(index, -1)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600 cursor-pointer"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="px-2.5 text-xs font-bold text-slate-800 tabular-nums">{item.quantity}</span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(index, 1)}
                          className="p-1.5 hover:bg-slate-100 text-slate-600 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => removeFromCart(index)}
                        className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Customer & Payment Form */}
        <div className="mt-4 pt-4 border-t border-slate-100 space-y-3">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
              {isSeller ? 'Nama Pelanggan' : 'Nama Pembeli'}
            </label>
            <div className="flex items-center gap-2 bg-slate-50 rounded-xl px-3 border border-slate-200">
              <User className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                placeholder={isSeller ? 'Nama Pelanggan / Umum' : 'Masukkan nama Anda...'}
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full bg-transparent py-2 text-xs font-medium text-slate-800 focus:outline-hidden"
              />
            </div>
          </div>

          {!isSeller && (
            <>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  No. WhatsApp / HP (Opsional)
                </label>
                <div className="flex items-center gap-2 bg-slate-50 rounded-xl px-3 border border-slate-200">
                  <Phone className="h-4 w-4 text-slate-400" />
                  <input
                    type="tel"
                    placeholder="Contoh: 081234567890"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full bg-transparent py-2 text-xs font-medium text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Catatan Pesanan (Opsional)
                </label>
                <div className="flex items-center gap-2 bg-slate-50 rounded-xl px-3 border border-slate-200">
                  <FileText className="h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Ucapan kartu, warna pita, jam ambil..."
                    value={orderNotes}
                    onChange={(e) => setOrderNotes(e.target.value)}
                    className="w-full bg-transparent py-2 text-xs font-medium text-slate-800 focus:outline-hidden"
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1">Metode Pembayaran</label>
            <div className="grid grid-cols-2 gap-2">
              {(['QRIS', 'Transfer Bank', 'Tunai', 'E-Wallet'] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => setPaymentMethod(method)}
                  className={`rounded-xl py-2 px-3 text-xs font-bold transition-all cursor-pointer ${
                    paymentMethod === method
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {method}
                </button>
              ))}
            </div>
          </div>

          {/* Cash Tendered Input (Seller only) */}
          {isSeller && paymentMethod === 'Tunai' && (
            <div className="rounded-2xl bg-amber-50/80 p-3 border border-amber-200 space-y-2">
              <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                <Banknote className="h-4 w-4 text-amber-600" />
                Jumlah Uang Tunai Diterima (Rp)
              </label>
              <input
                type="number"
                step="1000"
                min="0"
                placeholder="Contoh: 100000"
                value={cashTendered || ''}
                onChange={(e) => setCashTendered(Number(e.target.value))}
                className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-sm font-extrabold text-slate-900 focus:border-amber-500 focus:outline-hidden"
              />
              {cashTendered > 0 && (
                <div className="flex justify-between items-center text-xs font-bold pt-1 border-t border-amber-200 text-amber-900 tabular-nums">
                  <span>Jumlah Kembalian:</span>
                  <span className={cashTendered >= totalCartAmount ? 'text-emerald-700 text-sm' : 'text-rose-600'}>
                    {cashTendered >= totalCartAmount ? formatRupiah(changeAmount) : 'Uang Tunai Kurang!'}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Subtotals (Hide HPP/Modal & Profit when in Buyer mode) */}
          <div className="rounded-2xl bg-slate-50 p-3.5 space-y-1.5 text-xs border border-slate-100 tabular-nums">
            {isSeller ? (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>Total Modal (HPP):</span>
                  <span className="font-semibold text-slate-900">{formatRupiah(totalCartModal)}</span>
                </div>
                <div className="flex justify-between text-emerald-600 font-semibold">
                  <span>Estimasi Laba Bersih:</span>
                  <span>+{formatRupiah(totalCartProfit)}</span>
                </div>
              </>
            ) : (
              <div className="flex justify-between text-slate-600">
                <span>Total Item:</span>
                <span className="font-semibold text-slate-900">{cart.reduce((a, b) => a + b.quantity, 0)} Item</span>
              </div>
            )}
            <div className={`flex justify-between ${isSeller ? 'border-t border-slate-200 pt-1.5' : ''} text-sm font-extrabold text-slate-900`}>
              <span>Total Tagihan:</span>
              <span className="text-indigo-600">{formatRupiah(totalCartAmount)}</span>
            </div>
          </div>

          {isSeller ? (
            <button
              type="button"
              onClick={handleCheckout}
              disabled={cart.length === 0 || isCheckingOut}
              className={`w-full py-3.5 rounded-2xl text-sm font-bold shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2 ${
                cart.length === 0 || isCheckingOut
                  ? 'bg-slate-200 text-slate-400 cursor-not-allowed shadow-none'
                  : 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-indigo-200 hover:from-indigo-700 hover:to-violet-700'
              }`}
            >
              <CheckCircle className="h-5 w-5" />
              {isCheckingOut ? 'Memproses Invoice...' : 'Proses Pembayaran & Cetak Invoice'}
            </button>
          ) : cart.length === 0 ? (
            <button
              type="button"
              disabled
              className="w-full py-3.5 rounded-2xl text-sm font-bold bg-slate-200 text-slate-400 cursor-not-allowed flex items-center justify-center gap-2"
            >
              <MessageCircle className="h-5 w-5" />
              Kirim Pesanan ke WA Penjual
            </button>
          ) : (
            <a
              href={buyerWaOrderLink}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3.5 rounded-2xl text-sm font-bold shadow-lg bg-emerald-600 text-white shadow-emerald-200 hover:bg-emerald-700 transition-all cursor-pointer flex items-center justify-center gap-2"
            >
              <MessageCircle className="h-5 w-5" />
              Kirim Pesanan ke WA Penjual
            </a>
          )}
        </div>

      </div>

      {/* CLICKED PRODUCT MODAL (Seller mode only) */}
      {isSeller && clickedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs overflow-y-auto cursor-pointer" onClick={() => setClickedProduct(null)}>
          <div className="relative w-full max-w-xl rounded-3xl bg-white p-6 md:p-8 shadow-2xl my-8 cursor-default" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
              <div>
                <span className="text-xs font-bold text-indigo-600 uppercase tracking-widest">{clickedProduct.category}</span>
                <h3 className="text-xl font-extrabold text-slate-900">{clickedProduct.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setClickedProduct(null)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5">
              {/* Materials Selection */}
              <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Pilihan Bahan Baku (Menentukan Harga Modal / HPP)</h4>
                    <p className="text-xs text-slate-500">Sesuaikan bahan yang digunakan untuk produk ini pada transaksi ini.</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddMaterialRow}
                    className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 transition-colors cursor-pointer"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Tambah Bahan
                  </button>
                </div>

                {customMaterials.length === 0 ? (
                  <p className="text-xs text-rose-500 py-3 text-center">Belum ada bahan dipilih.</p>
                ) : (
                  <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
                    {customMaterials.map((cm, index) => {
                      const mat = materials.find(m => m.id === cm.materialId);
                      const unitCost = mat && mat.initialQuantity > 0 ? mat.purchasePrice / mat.initialQuantity : 0;
                      const sub = unitCost * cm.quantity;
                      return (
                        <div key={index} className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                          <MaterialSelect
                            value={cm.materialId}
                            onChange={(newId) => handleUpdateMaterialRow(index, 'materialId', newId)}
                            materials={materials}
                            onAddNewMaterial={(name) => handleAddNewMaterialOnTheFly(name, index)}
                          />
                          <div className="flex items-center gap-1 w-28">
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              required
                              value={cm.quantity}
                              onChange={(e) => handleUpdateMaterialRow(index, 'quantity', e.target.value)}
                              className="w-16 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-semibold text-slate-800 focus:outline-hidden text-center"
                            />
                            <span className="text-xs text-slate-500">{mat?.unit || ''}</span>
                          </div>
                          <span className="text-xs font-semibold text-slate-600 w-24 text-right tabular-nums">
                            {formatRupiah(sub)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveMaterialRow(index)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                          >
                            <MinusCircle className="h-4 w-4" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Manual Selling Price Input right below */}
              <div className="rounded-2xl border-2 border-indigo-500 p-4 bg-indigo-50/40">
                <label className="block text-xs font-bold uppercase tracking-wider text-indigo-900 mb-1">
                  Harga Jual (Ketik Manual di Bawah)
                </label>
                <div className="flex items-center gap-3">
                  <span className="text-lg font-bold text-indigo-700">Rp</span>
                  <input
                    type="number"
                    step="500"
                    min="0"
                    value={customSellingPrice}
                    onChange={(e) => setCustomSellingPrice(Number(e.target.value))}
                    className="w-full rounded-xl border border-indigo-300 bg-white px-4 py-3 text-lg font-extrabold text-indigo-900 focus:border-indigo-600 focus:outline-hidden"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-1">Anda dapat menyesuaikan harga jual khusus untuk transaksi ini.</p>
              </div>

              {/* Calculated preview */}
              <div className="rounded-2xl bg-slate-900 text-white p-4 grid grid-cols-3 gap-4 text-center tabular-nums">
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Total HPP (Modal)</span>
                  <p className="text-base font-extrabold text-slate-200 mt-0.5">{formatRupiah(previewHPP)}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Harga Jual</span>
                  <p className="text-base font-extrabold text-indigo-400 mt-0.5">{formatRupiah(customSellingPrice)}</p>
                </div>
                <div>
                  <span className="text-[10px] font-bold text-slate-400 uppercase">Laba Bersih</span>
                  <p className="text-base font-extrabold text-emerald-400 mt-0.5">+{formatRupiah(previewProfit)} ({previewMargin.toFixed(0)}%)</p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setClickedProduct(null)}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleAddToCartWithCustomizations}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-md hover:bg-indigo-700 transition-all cursor-pointer"
                >
                  <ShoppingCart className="h-4 w-4" />
                  Masukkan ke Keranjang
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FULL IMAGE POPUP LIGHTBOX (Click side/backdrop to close) */}
      {previewImageProduct && (
        <div
          onClick={() => setPreviewImageProduct(null)}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/80 p-4 sm:p-8 backdrop-blur-xs cursor-pointer"
        >
          <img
            src={previewImageProduct.imageUrl || DEFAULT_PRODUCT_IMAGE}
            alt={previewImageProduct.name}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[82vh] max-w-[92vw] w-auto h-auto object-contain rounded-2xl shadow-2xl cursor-default select-none"
          />
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-3 rounded-2xl bg-white/95 px-4 py-2 text-center shadow-lg cursor-default max-w-[90vw]"
          >
            <p className="text-sm font-bold text-slate-900">{previewImageProduct.name}</p>
            <p className="text-xs font-extrabold text-indigo-600 tabular-nums">
              {formatRupiah(previewImageProduct.sellingPrice)}
            </p>
          </div>
          <p className="mt-2 text-xs text-white/75">Klik di samping gambar untuk menutup</p>
        </div>
      )}

    </div>
  );
};
