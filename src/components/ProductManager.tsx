import React, { useState, useMemo } from 'react';
import { Product, Material, ProductMaterial } from '../types';
import { calculateProductProfit, formatRupiah } from '../utils/calculator';
import {
  Plus,
  Edit2,
  Trash2,
  Search,
  Save,
  X,
  PlusCircle,
  MinusCircle,
  Image as ImageIcon,
  Tag,
  AlertTriangle,
  FolderPlus,
  LayoutGrid,
  Grid3X3,
  List,
  Eye,
  EyeOff
} from 'lucide-react';
import { saveUserProduct, deleteUserProduct, saveUserMaterial } from '../services/firestoreService';
import { MaterialSelect } from './MaterialSelect';

type ProductCatalogViewMode = 'medium' | 'small' | 'list';
type BuyerVisibilityFilter = 'all' | 'active' | 'inactive';
const DEFAULT_PRODUCT_IMAGE = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&q=80&w=600';

interface ProductManagerProps {
  products: Product[];
  setProducts: React.Dispatch<React.SetStateAction<Product[]>>;
  materials: Material[];
  setMaterials?: React.Dispatch<React.SetStateAction<Material[]>>;
  categories: string[];
  onUpdateCategories: (newCategories: string[]) => void;
  userId?: string;
}

export const ProductManager: React.FC<ProductManagerProps> = ({
  products,
  setProducts,
  materials,
  setMaterials,
  categories,
  onUpdateCategories,
  userId
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('Semua');
  const [visibilityFilter, setVisibilityFilter] = useState<BuyerVisibilityFilter>('all');
  const [viewMode, setViewMode] = useState<ProductCatalogViewMode>(() => {
    try {
      const saved = localStorage.getItem('products_catalog_view_mode');
      if (saved === 'medium' || saved === 'small' || saved === 'list') {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return 'medium';
  });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  // Category Manager modal & confirmation states
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [categoryToDelete, setCategoryToDelete] = useState<string | null>(null);
  const [productToDelete, setProductToDelete] = useState<Product | null>(null);

  // Inline quick add category inside product modal
  const [showInlineAddCategory, setShowInlineAddCategory] = useState(false);
  const [inlineCategoryName, setInlineCategoryName] = useState('');

  // Form states
  const [name, setName] = useState('');
  const [category, setCategory] = useState(categories[0] || 'Pakaian');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [sellingPrice, setSellingPrice] = useState<number>(100000);
  const [selectedMaterials, setSelectedMaterials] = useState<ProductMaterial[]>([]);
  const [isPublicActive, setIsPublicActive] = useState<boolean>(true);

  const handleChangeViewMode = (mode: ProductCatalogViewMode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('products_catalog_view_mode', mode);
    } catch {
      // ignore storage errors
    }
  };

  const handleToggleProductVisibility = (prod: Product) => {
    const nextActive = prod.isPublicActive === false ? true : false;
    const updatedProd: Product = {
      ...prod,
      isPublicActive: nextActive,
    };
    setProducts((prev) => prev.map((p) => (p.id === prod.id ? updatedProd : p)));
    if (userId) {
      saveUserProduct(userId, updatedProd).catch((err) => {
        console.error('Firestore visibility toggle error:', err);
      });
    }
  };

  // Combine saved categories with any category currently attached to existing products
  const allCategories = useMemo(() => {
    const set = new Set<string>(categories);
    products.forEach((p) => {
      if (p.category && p.category.trim()) {
        set.add(p.category.trim());
      }
    });
    return Array.from(set);
  }, [categories, products]);

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setName('');
    const defaultCat =
      selectedCategoryFilter !== 'Semua'
        ? selectedCategoryFilter
        : allCategories[0] || 'Lainnya';
    setCategory(defaultCat);
    setDescription('');
    setImageUrl('https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&q=80&w=600');
    setSellingPrice(150000);
    setSelectedMaterials(materials.length > 0 ? [{ materialId: materials[0].id, quantity: 1 }] : []);
    setIsPublicActive(true);
    setShowInlineAddCategory(false);
    setInlineCategoryName('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (prod: Product) => {
    setEditingProduct(prod);
    setName(prod.name);
    setCategory(prod.category);
    setDescription(prod.description || '');
    setImageUrl(prod.imageUrl || '');
    setSellingPrice(prod.sellingPrice);
    setSelectedMaterials([...prod.materials]);
    setIsPublicActive(prod.isPublicActive !== false);
    setShowInlineAddCategory(false);
    setInlineCategoryName('');
    setIsModalOpen(true);
  };

  const handleAddCategory = (rawName: string): string | null => {
    const trimmed = rawName.trim();
    if (!trimmed) {
      setCategoryError('Nama kategori tidak boleh kosong.');
      return null;
    }
    const exists = allCategories.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setCategoryError(`Kategori "${trimmed}" sudah ada.`);
      return null;
    }
    setCategoryError('');
    const updated = [...allCategories, trimmed];
    onUpdateCategories(updated);
    return trimmed;
  };

  const handleSubmitNewCategory = (e: React.FormEvent) => {
    e.preventDefault();
    const added = handleAddCategory(newCategoryName);
    if (added) {
      setNewCategoryName('');
    }
  };

  const handleInlineAddCategory = () => {
    const trimmed = inlineCategoryName.trim();
    if (!trimmed) return;
    const existing = allCategories.find((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      setCategory(existing);
    } else {
      onUpdateCategories([...allCategories, trimmed]);
      setCategory(trimmed);
    }
    setInlineCategoryName('');
    setShowInlineAddCategory(false);
  };

  const handleConfirmDeleteCategory = () => {
    if (!categoryToDelete) return;
    const remaining = allCategories.filter((c) => c !== categoryToDelete);
    const fallbackCategory = remaining.includes('Lainnya')
      ? 'Lainnya'
      : remaining[0] || 'Umum';

    const finalCategories = remaining.length > 0 ? remaining : [fallbackCategory];
    onUpdateCategories(finalCategories);

    // Reassign products that used the deleted category
    const affectedProducts = products.filter((p) => p.category === categoryToDelete);
    if (affectedProducts.length > 0) {
      const updatedProducts = products.map((p) =>
        p.category === categoryToDelete ? { ...p, category: fallbackCategory } : p
      );
      setProducts(updatedProducts);
      if (userId) {
        affectedProducts.forEach((p) => {
          saveUserProduct(userId, { ...p, category: fallbackCategory }).catch((err) =>
            console.error('Firestore category reassign error:', err)
          );
        });
      }
    }

    if (selectedCategoryFilter === categoryToDelete) {
      setSelectedCategoryFilter('Semua');
    }
    if (category === categoryToDelete) {
      setCategory(fallbackCategory);
    }
    setCategoryToDelete(null);
  };

  const handleAddMaterialRow = () => {
    if (materials.length === 0) return;
    const available = materials.find(m => !selectedMaterials.some(sm => sm.materialId === m.id)) || materials[0];
    setSelectedMaterials([...selectedMaterials, { materialId: available.id, quantity: 1 }]);
  };

  const handleRemoveMaterialRow = (index: number) => {
    setSelectedMaterials(selectedMaterials.filter((_, i) => i !== index));
  };

  const handleUpdateMaterialRow = (index: number, field: 'materialId' | 'quantity', value: string | number) => {
    const updated = [...selectedMaterials];
    if (field === 'materialId') {
      updated[index].materialId = value as string;
    } else {
      updated[index].quantity = Number(value);
    }
    setSelectedMaterials(updated);
  };

  const handleAddNewMaterialOnTheFly = (matName: string, index: number) => {
    const newMat: Material = {
      id: `mat-${Date.now()}`,
      name: matName,
      unit: 'pcs',
      totalStock: 100,
      purchasePrice: 0,
      initialQuantity: 100,
      minStock: 5,
      unitCost: 0
    };
    if (setMaterials) {
      setMaterials(prev => [...prev, newMat]);
    }
    if (userId) {
      saveUserMaterial(userId, newMat).catch(err => console.error("Error saving on-the-fly material:", err));
    }
    handleUpdateMaterialRow(index, 'materialId', newMat.id);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const finalCategory = category.trim() || 'Lainnya';
    if (!allCategories.includes(finalCategory)) {
      onUpdateCategories([...allCategories, finalCategory]);
    }

    if (editingProduct) {
      const updatedProd: Product = {
        ...editingProduct,
        name,
        category: finalCategory,
        description,
        imageUrl,
        sellingPrice,
        materials: selectedMaterials,
        isPublicActive
      };
      setProducts(products.map(p => p.id === editingProduct.id ? updatedProd : p));
      if (userId) {
        saveUserProduct(userId, updatedProd).catch(err => console.error("Firestore save error:", err));
      }
    } else {
      const newProd: Product = {
        id: `prod-${Date.now()}`,
        name,
        category: finalCategory,
        description,
        imageUrl: imageUrl || DEFAULT_PRODUCT_IMAGE,
        sellingPrice,
        materials: selectedMaterials,
        isPublicActive
      };
      setProducts([...products, newProd]);
      if (userId) {
        saveUserProduct(userId, newProd).catch(err => console.error("Firestore save error:", err));
      }
    }

    setIsModalOpen(false);
  };

  const handleConfirmDeleteProduct = () => {
    if (!productToDelete) return;
    setProducts(products.filter(p => p.id !== productToDelete.id));
    if (userId) {
      deleteUserProduct(userId, productToDelete.id).catch(err => console.error("Firestore delete error:", err));
    }
    setProductToDelete(null);
  };

  const filteredProducts = products.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.category.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesCat =
      selectedCategoryFilter === 'Semua' || p.category === selectedCategoryFilter;
    const isActive = p.isPublicActive !== false;
    const matchesVisibility =
      visibilityFilter === 'all' ||
      (visibilityFilter === 'active' && isActive) ||
      (visibilityFilter === 'inactive' && !isActive);
    return matchesSearch && matchesCat && matchesVisibility;
  });

  // Temporary product object for previewing HPP inside modal
  const previewProduct: Product = {
    id: 'preview',
    name: name || 'Preview',
    category,
    sellingPrice,
    materials: selectedMaterials
  };
  const { hpp: previewHPP, profit: previewProfit, margin: previewMargin } = calculateProductProfit(previewProduct, materials);

  const affectedProductsCount = categoryToDelete
    ? products.filter((p) => p.category === categoryToDelete).length
    : 0;

  return (
    <div className="space-y-6 pb-20 md:pb-8">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-3xl shadow-sm border border-slate-100">
        <div>
          <h1 className="text-xl md:text-2xl font-extrabold text-slate-900">Katalog Produk & Resep Bahan Baku</h1>
          <p className="text-xs text-slate-500 mt-1">Kelola kategori, pilih bahan baku untuk setiap produk, tentukan harga jual, dan hitung laba bersih otomatis.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setCategoryError('');
              setNewCategoryName('');
              setIsCategoryModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-2xl bg-slate-100 border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700 hover:bg-slate-200 transition-all cursor-pointer whitespace-nowrap"
          >
            <Tag className="h-4 w-4 text-indigo-600" />
            Kelola Kategori
          </button>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-2 rounded-2xl bg-indigo-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-700 transition-all cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Produk Baru
          </button>
        </div>
      </div>

      {/* Search Bar, Category Filter, Status Pembeli & Tampilan Katalog */}
      <div className="bg-white p-4 rounded-3xl shadow-sm border border-slate-100 space-y-3.5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-2xl border border-slate-200 w-full lg:max-w-sm">
            <Search className="h-5 w-5 text-slate-400 ml-1 shrink-0" />
            <input
              type="text"
              placeholder="Cari nama produk atau kategori..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full bg-transparent text-sm text-slate-800 placeholder-slate-400 focus:outline-hidden"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['Semua', ...allCategories].map((cat) => {
              const isActive = selectedCategoryFilter === cat;
              const count = cat === 'Semua'
                ? products.length
                : products.filter((p) => p.category === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategoryFilter(cat)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-indigo-600 text-white border-indigo-600 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span>{cat}</span>
                  <span className={`text-[11px] tabular-nums ${isActive ? 'text-indigo-200' : 'text-slate-400'}`}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Row 2: Akun Pembeli Visibility Filter & Tampilan Katalog Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1">
              Akun Pembeli:
            </span>
            {([
              { id: 'all', label: `Semua (${products.length})` },
              { id: 'active', label: `Aktif (${products.filter((p) => p.isPublicActive !== false).length})` },
              { id: 'inactive', label: `Tidak Aktif (${products.filter((p) => p.isPublicActive === false).length})` },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setVisibilityFilter(opt.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-all cursor-pointer whitespace-nowrap ${
                  visibilityFilter === opt.id
                    ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                    : 'bg-slate-100 text-slate-600 border border-transparent hover:bg-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Tampilan Katalog:
            </span>
            <div className="inline-flex items-center rounded-xl bg-slate-100 p-1 gap-1">
              <button
                type="button"
                onClick={() => handleChangeViewMode('medium')}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                  viewMode === 'medium'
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
                  viewMode === 'small'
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
                  viewMode === 'list'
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
      </div>

      {/* Products Grid / Small Grid / List */}
      <div
        className={
          viewMode === 'list'
            ? 'flex flex-col gap-3'
            : viewMode === 'small'
            ? 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4'
            : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6'
        }
      >
        {filteredProducts.length === 0 ? (
          <div className="col-span-full text-center py-12 text-slate-400 bg-white rounded-3xl border border-slate-100">
            Tidak ada produk ditemukan{selectedCategoryFilter !== 'Semua' ? ` pada kategori "${selectedCategoryFilter}"` : ''}.
          </div>
        ) : (
          filteredProducts.map((prod) => {
            const { hpp, profit, margin } = calculateProductProfit(prod, materials);
            const isActive = prod.isPublicActive !== false;
            const imageSrc = prod.imageUrl || DEFAULT_PRODUCT_IMAGE;

            if (viewMode === 'list') {
              return (
                <div
                  key={prod.id}
                  className={`rounded-2xl bg-white p-3 sm:p-4 shadow-sm border transition-all hover:shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    isActive ? 'border-slate-100' : 'border-slate-200 bg-slate-50/70'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="relative h-16 w-16 shrink-0 rounded-xl bg-slate-100 overflow-hidden">
                      <img
                        src={imageSrc}
                        alt={prod.name}
                        className={`h-full w-full object-cover ${!isActive ? 'opacity-50 grayscale' : ''}`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                          {prod.category}
                        </span>
                        <h3 className="font-bold text-sm text-slate-900 truncate">{prod.name}</h3>
                        {!isActive && (
                          <span className="rounded-md bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600">
                            Sembunyi
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs tabular-nums">
                        <span className="font-semibold text-slate-500">Modal: {formatRupiah(hpp)}</span>
                        <span className="font-bold text-indigo-600">Jual: {formatRupiah(prod.sellingPrice)}</span>
                        <span className="font-bold text-emerald-600">Laba: +{formatRupiah(profit)} ({margin.toFixed(0)}%)</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                    {/* Aktif/Tidak Aktif Toggle */}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isActive}
                      onClick={() => handleToggleProductVisibility(prod)}
                      className={`inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-xs font-bold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                      }`}
                      title={isActive ? 'Aktif tampil di akun pembeli' : 'Disembunyikan dari akun pembeli'}
                    >
                      <span
                        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                          isActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                            isActive ? 'translate-x-3.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                      <span>{isActive ? 'Aktif' : 'Tidak Aktif'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenEdit(prod)}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductToDelete(prod)}
                      className="rounded-xl p-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                      title="Hapus Produk"
                      aria-label="Hapus Produk"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              );
            }

            if (viewMode === 'small') {
              return (
                <div
                  key={prod.id}
                  className={`rounded-2xl bg-white shadow-sm border overflow-hidden flex flex-col justify-between transition-all hover:shadow-md ${
                    isActive ? 'border-slate-100' : 'border-slate-200 bg-slate-50/60'
                  }`}
                >
                  <div>
                    <div className="relative h-28 w-full bg-slate-100 overflow-hidden">
                      <img
                        src={imageSrc}
                        alt={prod.name}
                        className={`h-full w-full object-cover ${!isActive ? 'opacity-50 grayscale' : ''}`}
                      />
                      <span className="absolute top-2 left-2 max-w-[70%] truncate rounded-md bg-white/90 backdrop-blur-md px-2 py-0.5 text-[10px] font-bold text-indigo-700 shadow-2xs">
                        {prod.category}
                      </span>
                      {!isActive && (
                        <span className="absolute bottom-2 left-2 rounded-md bg-slate-900/75 px-2 py-0.5 text-[10px] font-bold text-white inline-flex items-center gap-1">
                          <EyeOff className="h-3 w-3" />
                          Sembunyi
                        </span>
                      )}
                    </div>
                    <div className="p-3">
                      <h3 className="text-sm font-bold text-slate-900 line-clamp-1">{prod.name}</h3>
                      <div className="mt-2 space-y-1 text-[11px] tabular-nums">
                        <div className="flex justify-between text-slate-500">
                          <span>Modal:</span>
                          <span className="font-semibold text-slate-800">{formatRupiah(hpp)}</span>
                        </div>
                        <div className="flex justify-between text-slate-500">
                          <span>Jual:</span>
                          <span className="font-bold text-indigo-600">{formatRupiah(prod.sellingPrice)}</span>
                        </div>
                        <div className="flex justify-between font-bold text-emerald-600">
                          <span>Laba:</span>
                          <span>+{formatRupiah(profit)}</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 pt-0 space-y-2">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isActive}
                      onClick={() => handleToggleProductVisibility(prod)}
                      className={`w-full flex items-center justify-between rounded-xl px-2.5 py-1.5 text-[11px] font-bold border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1">
                        {isActive ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                        {isActive ? 'Aktif' : 'Tidak Aktif'}
                      </span>
                      <span
                        className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
                          isActive ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      >
                        <span
                          className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform ${
                            isActive ? 'translate-x-3.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEdit(prod)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                      >
                        <Edit2 className="h-3 w-3" />
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductToDelete(prod)}
                        className="rounded-xl p-1.5 bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                        title="Hapus Produk"
                        aria-label="Hapus Produk"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={prod.id}
                className={`rounded-3xl bg-white shadow-sm border overflow-hidden flex flex-col justify-between transition-all hover:shadow-md ${
                  isActive ? 'border-slate-100' : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div>
                  <div className="relative h-48 w-full bg-slate-100 overflow-hidden">
                    <img
                      src={imageSrc}
                      alt={prod.name}
                      className={`h-full w-full object-cover ${!isActive ? 'opacity-50 grayscale' : ''}`}
                    />
                    <span className="absolute top-3 left-3 rounded-lg bg-white/90 backdrop-blur-md px-2.5 py-1 text-xs font-bold text-indigo-700 shadow-xs">
                      {prod.category}
                    </span>
                    <span
                      className={`absolute top-3 right-3 rounded-lg px-2.5 py-1 text-[11px] font-bold shadow-xs inline-flex items-center gap-1 ${
                        isActive
                          ? 'bg-emerald-600/90 text-white'
                          : 'bg-slate-800/85 text-slate-100'
                      }`}
                    >
                      {isActive ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                      {isActive ? 'Aktif di Pembeli' : 'Disembunyikan'}
                    </span>
                  </div>

                  <div className="p-5">
                    <h3 className="text-lg font-bold text-slate-900 line-clamp-1">{prod.name}</h3>
                    <p className="text-xs text-slate-500 mt-1 line-clamp-2">{prod.description || 'Tidak ada deskripsi.'}</p>

                    {/* Materials used list summary */}
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Komposisi Bahan:</span>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {prod.materials.map((pm, i) => {
                          const mat = materials.find(m => m.id === pm.materialId);
                          return (
                            <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                              {mat ? mat.name.split(' ')[0] : 'Bahan'} ({pm.quantity} {mat?.unit || ''})
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="p-5 pt-0 bg-white space-y-3">
                  {/* Financial Breakdown card */}
                  <div className="rounded-2xl bg-slate-50 p-3.5 border border-slate-100 space-y-1.5 text-xs tabular-nums">
                    <div className="flex justify-between text-slate-600">
                      <span>Harga Modal (HPP):</span>
                      <span className="font-semibold text-slate-900">{formatRupiah(hpp)}</span>
                    </div>
                    <div className="flex justify-between text-slate-600">
                      <span>Harga Jual:</span>
                      <span className="font-bold text-indigo-600">{formatRupiah(prod.sellingPrice)}</span>
                    </div>
                    <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold">
                      <span className="text-emerald-700">Laba Bersih:</span>
                      <span className="text-emerald-600">+{formatRupiah(profit)} ({margin.toFixed(0)}%)</span>
                    </div>
                  </div>

                  {/* Buyer Visibility Toggle Switch */}
                  <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50/70 px-3.5 py-2">
                    <div className="flex items-center gap-2 text-xs">
                      {isActive ? (
                        <Eye className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <EyeOff className="h-4 w-4 text-slate-400 shrink-0" />
                      )}
                      <span className={`font-bold ${isActive ? 'text-emerald-800' : 'text-slate-600'}`}>
                        {isActive ? 'Tampil di Akun Pembeli' : 'Sembunyi di Akun Pembeli'}
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isActive}
                      onClick={() => handleToggleProductVisibility(prod)}
                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                        isActive ? 'bg-emerald-500' : 'bg-slate-300'
                      }`}
                      title={isActive ? 'Nonaktifkan untuk menyembunyikan dari pembeli' : 'Aktifkan untuk menampilkan di pembeli'}
                    >
                      <span
                        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                          isActive ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Action buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenEdit(prod)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      <Edit2 className="h-3.5 w-3.5" />
                      Edit Resep & Harga
                    </button>
                    <button
                      type="button"
                      onClick={() => setProductToDelete(prod)}
                      className="rounded-xl p-2 bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors cursor-pointer"
                      title="Hapus Produk"
                      aria-label="Hapus Produk"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Add / Edit Product Modal with Recipe & Manual Price */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20 md:pt-28 pb-16 backdrop-blur-xs overflow-y-auto cursor-pointer" onClick={() => setIsModalOpen(false)}>
          <div className="relative w-full max-w-2xl rounded-3xl bg-white p-6 md:p-8 shadow-2xl mb-8 cursor-default" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
              <h3 className="text-lg font-bold text-slate-900">
                {editingProduct ? 'Edit Produk & Resep Bahan' : 'Tambah Produk Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Nama Produk</label>
                  <input
                    type="text"
                    required
                    placeholder="Contoh: Kemeja Flanel Custom"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">Kategori</label>
                    <button
                      type="button"
                      onClick={() => setShowInlineAddCategory(!showInlineAddCategory)}
                      className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                    >
                      {showInlineAddCategory ? 'Batal' : '+ Kategori Baru'}
                    </button>
                  </div>
                  {showInlineAddCategory ? (
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        placeholder="Nama kategori baru..."
                        value={inlineCategoryName}
                        onChange={(e) => setInlineCategoryName(e.target.value)}
                        className="flex-1 rounded-xl border border-indigo-400 px-3 py-2 text-sm font-medium text-slate-800 focus:outline-hidden"
                        autoFocus
                      />
                      <button
                        type="button"
                        onClick={handleInlineAddCategory}
                        className="rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 cursor-pointer"
                      >
                        Simpan
                      </button>
                    </div>
                  ) : (
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden bg-white"
                    >
                      {allCategories.map((cat) => (
                        <option key={cat} value={cat}>{cat}</option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  URL Gambar Produk (Opsional)
                </label>
                <div className="flex items-center gap-3 bg-slate-50 p-2.5 rounded-2xl border border-slate-200">
                  <div className="relative h-12 w-12 rounded-xl bg-slate-200 overflow-hidden border border-slate-300 shrink-0 flex items-center justify-center">
                    {imageUrl ? (
                      <img
                        src={imageUrl}
                        alt="Preview Produk"
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?auto=format&fit=crop&q=80&w=600';
                        }}
                      />
                    ) : (
                      <ImageIcon className="h-5 w-5 text-slate-400" />
                    )}
                  </div>
                  <input
                    type="text"
                    placeholder="Tempel URL gambar (https://...)"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white focus:border-indigo-500 focus:outline-hidden"
                  />
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl('')}
                      className="px-2.5 py-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 transition-colors text-xs font-bold cursor-pointer shrink-0"
                      title="Hapus URL Gambar"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-indigo-700 mb-1">Harga Jual (Ketik Manual)</label>
                <input
                  type="number"
                  required
                  min="0"
                  step="500"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(Number(e.target.value))}
                  className="w-full rounded-xl border-2 border-indigo-500 px-4 py-2.5 text-sm font-bold text-indigo-900 bg-indigo-50/30 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">Deskripsi Singkat</label>
                <textarea
                  rows={2}
                  placeholder="Keterangan produk..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden"
                ></textarea>
              </div>

              <div className="flex items-center justify-between rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
                <div>
                  <p className="text-xs font-bold text-slate-800">Tampilkan di Akun Pembeli</p>
                  <p className="text-[11px] text-slate-500">
                    {isPublicActive ? 'Produk aktif dan terlihat oleh pembeli di halaman Kasir.' : 'Produk tidak aktif dan disembunyikan dari akun pembeli.'}
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isPublicActive}
                  onClick={() => setIsPublicActive(!isPublicActive)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    isPublicActive ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${
                      isPublicActive ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>

              {/* Recipe / Materials Used Section */}
              <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Pilihan Bahan Baku yang Digunakan (Resep)</h4>
                    <p className="text-xs text-slate-500">Tentukan bahan dan takaran untuk menghitung modal (HPP) otomatis.</p>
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

                {selectedMaterials.length === 0 ? (
                  <p className="text-xs text-rose-500 py-3 text-center">Belum ada bahan dipilih. Klik 'Tambah Bahan' di atas.</p>
                ) : (
                  <div className="space-y-2.5">
                    {selectedMaterials.map((sm, index) => {
                      const mat = materials.find(m => m.id === sm.materialId);
                      const unitCost = mat && mat.initialQuantity > 0 ? mat.purchasePrice / mat.initialQuantity : 0;
                      const subtotalMatCost = unitCost * sm.quantity;
                      return (
                        <div key={index} className="flex items-center gap-2 bg-white p-2.5 rounded-xl border border-slate-200 shadow-2xs">
                          <MaterialSelect
                            value={sm.materialId}
                            onChange={(newId) => handleUpdateMaterialRow(index, 'materialId', newId)}
                            materials={materials}
                            onAddNewMaterial={(matName) => handleAddNewMaterialOnTheFly(matName, index)}
                          />
                          <div className="flex items-center gap-1 w-32">
                            <input
                              type="number"
                              step="any"
                              min="0.01"
                              required
                              value={sm.quantity}
                              onChange={(e) => handleUpdateMaterialRow(index, 'quantity', e.target.value)}
                              className="w-20 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800 focus:outline-hidden text-center"
                            />
                            <span className="text-xs text-slate-500">{mat?.unit || ''}</span>
                          </div>
                          <span className="text-xs font-semibold text-slate-600 w-24 text-right tabular-nums">
                            {formatRupiah(subtotalMatCost)}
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

              {/* Real-time calculated HPP & Profit preview inside modal */}
              <div className="rounded-2xl bg-indigo-50 p-4 border border-indigo-100 grid grid-cols-3 gap-4 text-center tabular-nums">
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase">Total HPP (Modal)</span>
                  <p className="text-base font-extrabold text-slate-900 mt-0.5">{formatRupiah(previewHPP)}</p>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase">Harga Jual</span>
                  <p className="text-base font-extrabold text-indigo-600 mt-0.5">{formatRupiah(sellingPrice)}</p>
                </div>
                <div>
                  <span className="text-[11px] font-bold text-slate-500 uppercase">Laba Bersih</span>
                  <p className="text-base font-extrabold text-emerald-600 mt-0.5">+{formatRupiah(previewProfit)} ({previewMargin.toFixed(0)}%)</p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="rounded-xl px-5 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-bold text-white shadow-md hover:bg-indigo-700 transition-all cursor-pointer"
                >
                  <Save className="h-4 w-4" />
                  Simpan Produk
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {isCategoryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 p-4 pt-20 md:pt-28 pb-16 backdrop-blur-xs overflow-y-auto cursor-pointer"
          onClick={() => setIsCategoryModalOpen(false)}
        >
          <div
            className="relative w-full max-w-md rounded-3xl bg-white p-6 md:p-7 shadow-2xl cursor-default space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <FolderPlus className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Kelola Kategori Produk</h3>
                  <p className="text-xs text-slate-500">Tambah atau hapus kategori katalog produk</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Add Category Form */}
            <form onSubmit={handleSubmitNewCategory} className="space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                Tambah Kategori Baru
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="Contoh: Buket Wisuda, Empek-empek..."
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value);
                    if (categoryError) setCategoryError('');
                  }}
                  className="flex-1 rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-hidden"
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  Tambah
                </button>
              </div>
              {categoryError && (
                <p className="text-xs font-medium text-rose-600">{categoryError}</p>
              )}
            </form>

            {/* Category List */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Daftar Kategori ({allCategories.length})
                </span>
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 rounded-2xl border border-slate-100 bg-slate-50/50">
                {allCategories.map((cat) => {
                  const prodCount = products.filter((p) => p.category === cat).length;
                  const canDelete = allCategories.length > 1;
                  return (
                    <div key={cat} className="flex items-center justify-between px-4 py-3 bg-white">
                      <div>
                        <p className="text-sm font-bold text-slate-800">{cat}</p>
                        <p className="text-[11px] text-slate-400 tabular-nums">{prodCount} produk</p>
                      </div>
                      <button
                        type="button"
                        disabled={!canDelete}
                        onClick={() => setCategoryToDelete(cat)}
                        title={canDelete ? `Hapus kategori ${cat}` : 'Minimal harus ada 1 kategori'}
                        className="p-2 rounded-xl bg-rose-50 text-rose-600 hover:bg-rose-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="rounded-xl bg-slate-100 px-5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
              >
                Selesai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Category Confirmation Modal */}
      {categoryToDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setCategoryToDelete(null)}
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
                <h3 className="text-base font-bold text-slate-900">Hapus Kategori "{categoryToDelete}"?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  {affectedProductsCount > 0
                    ? `Terdapat ${affectedProductsCount} produk dalam kategori ini. Jika dihapus, produk tersebut akan otomatis dipindahkan ke kategori lain yang tersedia.`
                    : 'Kategori ini akan dihapus dari daftar kategori produk.'}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCategoryToDelete(null)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteCategory}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Ya, Hapus Kategori
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Product Confirmation Modal */}
      {productToDelete && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          onClick={() => setProductToDelete(null)}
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
                <h3 className="text-base font-bold text-slate-900">Hapus Produk?</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Produk <span className="font-bold text-slate-800">{productToDelete.name}</span> akan dihapus dari katalog produk Anda.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProductToDelete(null)}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteProduct}
                className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-700 transition-colors cursor-pointer"
              >
                Ya, Hapus Produk
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
