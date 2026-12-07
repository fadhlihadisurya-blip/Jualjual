import {
  collection,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  Unsubscribe
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Material, Product, SaleTransaction, CashFlowEntry, PublicInvoice, PublicStoreConfig } from '../types';
import { toPublicInvoice } from '../utils/invoice';

function stripUndefined<T extends Record<string, any>>(obj: T): T {
  const cleaned: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      cleaned[key] = value;
    }
  }
  return cleaned as T;
}

function toPublicProductPayload(product: Product, ownerId: string) {
  const payload: Record<string, any> = {
    id: product.id,
    name: product.name.trim().slice(0, 150),
    category: (product.category || 'Lainnya').trim().slice(0, 80),
    sellingPrice: Math.max(0, Number(product.sellingPrice) || 0),
    isActive: product.isPublicActive !== false,
    ownerId
  };
  if (product.description && product.description.trim()) {
    payload.description = product.description.trim().slice(0, 1000);
  }
  if (product.imageUrl && product.imageUrl.trim()) {
    payload.imageUrl = product.imageUrl.trim().slice(0, 2000);
  }
  return payload;
}

// Public storefront catalog listener (for buyers without seller login; no materials/HPP)
export function subscribeToPublicCatalog(
  onData: (products: Product[]) => void
): Unsubscribe {
  const path = 'public_catalog';
  return onSnapshot(
    collection(db, 'public_catalog'),
    (snapshot) => {
      const items: Product[] = [];
      snapshot.forEach((d) => {
        const data = d.data();
        items.push({
          id: data.id || d.id,
          name: data.name || '',
          category: data.category || 'Lainnya',
          description: data.description || '',
          imageUrl: data.imageUrl || '',
          sellingPrice: Number(data.sellingPrice) || 0,
          materials: [],
          isPublicActive: data.isActive !== false
        });
      });
      onData(items);
    },
    (error) => {
      console.warn(`Public catalog listener warning (${path}):`, error);
    }
  );
}

// Public store config listener (e.g. seller WhatsApp order number)
export function subscribeToPublicStoreConfig(
  onData: (config: PublicStoreConfig | null) => void
): Unsubscribe {
  const path = 'public_store/config';
  return onSnapshot(
    doc(db, 'public_store', 'config'),
    (snapshot) => {
      if (snapshot.exists()) {
        onData(snapshot.data() as PublicStoreConfig);
      } else {
        onData(null);
      }
    },
    (error) => {
      console.warn(`Public store config warning (${path}):`, error);
    }
  );
}

// Save public store config (seller WhatsApp number)
export async function savePublicStoreConfig(
  userId: string,
  storeName: string,
  sellerWhatsapp: string
): Promise<void> {
  const path = 'public_store/config';
  try {
    await setDoc(doc(db, 'public_store', 'config'), {
      ownerId: userId,
      storeName: (storeName || 'Paradise Buket & Gift').trim().slice(0, 120),
      sellerWhatsapp: sellerWhatsapp.trim().slice(0, 30),
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Sync seller's products to public_catalog so buyers always see up-to-date catalog
export async function syncPublicCatalogProducts(userId: string, products: Product[]): Promise<void> {
  if (!products.length) return;
  try {
    const batch = writeBatch(db);
    let count = 0;
    for (const p of products) {
      if (!/^[a-zA-Z0-9_-]+$/.test(p.id)) continue;
      const pubRef = doc(db, 'public_catalog', p.id);
      batch.set(pubRef, toPublicProductPayload(p, userId));
      count++;
    }
    if (count > 0) {
      await batch.commit();
    }
  } catch (error) {
    console.warn('Syncing public catalog skipped:', error);
  }
}

// Real-time listener for user's Materials
export function subscribeToUserMaterials(
  userId: string,
  onData: (materials: Material[]) => void
): Unsubscribe {
  const path = `users/${userId}/materials`;
  return onSnapshot(
    collection(db, 'users', userId, 'materials'),
    (snapshot) => {
      const items: Material[] = [];
      snapshot.forEach((d) => {
        items.push(d.data() as Material);
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// Real-time listener for user's Products
export function subscribeToUserProducts(
  userId: string,
  onData: (products: Product[]) => void
): Unsubscribe {
  const path = `users/${userId}/products`;
  return onSnapshot(
    collection(db, 'users', userId, 'products'),
    (snapshot) => {
      const items: Product[] = [];
      snapshot.forEach((d) => {
        items.push(d.data() as Product);
      });
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// Real-time listener for user's Transactions
export function subscribeToUserTransactions(
  userId: string,
  onData: (transactions: SaleTransaction[]) => void
): Unsubscribe {
  const path = `users/${userId}/transactions`;
  return onSnapshot(
    collection(db, 'users', userId, 'transactions'),
    (snapshot) => {
      const items: SaleTransaction[] = [];
      snapshot.forEach((d) => {
        items.push(d.data() as SaleTransaction);
      });
      items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// Save or update a material for this specific user
export async function saveUserMaterial(userId: string, material: Material): Promise<void> {
  const path = `users/${userId}/materials/${material.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'materials', material.id), stripUndefined(material));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete a material for this user
export async function deleteUserMaterial(userId: string, materialId: string): Promise<void> {
  const path = `users/${userId}/materials/${materialId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'materials', materialId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Save or update a product for this specific user and publish to public_catalog
export async function saveUserProduct(userId: string, product: Product): Promise<void> {
  const path = `users/${userId}/products/${product.id}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', userId, 'products', product.id), stripUndefined(product));
    if (/^[a-zA-Z0-9_-]+$/.test(product.id)) {
      batch.set(doc(db, 'public_catalog', product.id), toPublicProductPayload(product, userId));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete a product for this user and remove from public_catalog if owned
export async function deleteUserProduct(userId: string, productId: string): Promise<void> {
  const path = `users/${userId}/products/${productId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', userId, 'products', productId));

    if (/^[a-zA-Z0-9_-]+$/.test(productId)) {
      const pubRef = doc(db, 'public_catalog', productId);
      const pubSnap = await getDoc(pubRef);
      if (pubSnap.exists() && pubSnap.data()?.ownerId === userId) {
        batch.delete(pubRef);
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Save a sale transaction, publish public invoice lookup, and update deducted materials in batch
export async function saveUserSaleTransaction(
  userId: string,
  transaction: SaleTransaction,
  updatedMaterials: Material[]
): Promise<void> {
  const path = `users/${userId}/transactions/${transaction.id}`;
  try {
    const batch = writeBatch(db);

    const trxRef = doc(db, 'users', userId, 'transactions', transaction.id);
    batch.set(trxRef, stripUndefined(transaction));

    const normalizedInvoice = transaction.invoiceNumber.trim().toUpperCase();
    if (/^[a-zA-Z0-9_-]+$/.test(normalizedInvoice)) {
      const publicRef = doc(db, 'public_invoices', normalizedInvoice);
      batch.set(publicRef, stripUndefined(toPublicInvoice(transaction, userId)));
    }

    for (const mat of updatedMaterials) {
      const matRef = doc(db, 'users', userId, 'materials', mat.id);
      batch.set(matRef, stripUndefined(mat));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete a user transaction, restore material stocks, and delete its public invoice lookup record if owned by user
export async function deleteUserTransaction(
  userId: string,
  transactionId: string,
  invoiceNumber?: string,
  restoredMaterials: Material[] = []
): Promise<void> {
  const path = `users/${userId}/transactions/${transactionId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', userId, 'transactions', transactionId));

    for (const mat of restoredMaterials) {
      if (/^[a-zA-Z0-9_-]+$/.test(mat.id)) {
        batch.set(doc(db, 'users', userId, 'materials', mat.id), stripUndefined(mat));
      }
    }

    if (invoiceNumber) {
      const normalized = invoiceNumber.trim().toUpperCase();
      if (/^[a-zA-Z0-9_-]+$/.test(normalized)) {
        const publicRef = doc(db, 'public_invoices', normalized);
        const publicSnap = await getDoc(publicRef);
        if (publicSnap.exists() && publicSnap.data()?.ownerId === userId) {
          batch.delete(publicRef);
        }
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Publish/sync an existing transaction to public_invoices so it can be verified online
export async function syncPublicInvoice(userId: string, transaction: SaleTransaction): Promise<void> {
  const normalized = transaction.invoiceNumber.trim().toUpperCase();
  if (!/^[a-zA-Z0-9_-]+$/.test(normalized)) return;
  const path = `public_invoices/${normalized}`;
  try {
    const publicRef = doc(db, 'public_invoices', normalized);
    const snap = await getDoc(publicRef);
    if (!snap.exists()) {
      await setDoc(publicRef, stripUndefined(toPublicInvoice(transaction, userId)));
    }
  } catch (error) {
    console.warn(`Syncing public invoice (${path}) skipped:`, error);
  }
}

// Public lookup by exact unique invoiceNumber (accessible on website without login)
export async function getPublicInvoiceByNumber(invoiceNumber: string): Promise<PublicInvoice | null> {
  const normalized = invoiceNumber.trim().toUpperCase();
  if (!normalized || normalized.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(normalized)) {
    return null;
  }
  const path = `public_invoices/${normalized}`;
  try {
    const snap = await getDoc(doc(db, 'public_invoices', normalized));
    if (!snap.exists()) return null;
    return snap.data() as PublicInvoice;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

// Check if an invoice number already exists in Firestore public_invoices
export async function checkPublicInvoiceExists(invoiceNumber: string): Promise<boolean> {
  const normalized = invoiceNumber.trim().toUpperCase();
  if (!normalized || !/^[a-zA-Z0-9_-]+$/.test(normalized)) return false;
  try {
    const snap = await getDoc(doc(db, 'public_invoices', normalized));
    return snap.exists();
  } catch {
    return false;
  }
}

// Real-time listener for user's Cash Flow entries
export function subscribeToUserCashFlow(
  userId: string,
  onData: (entries: CashFlowEntry[]) => void
): Unsubscribe {
  const path = `users/${userId}/cashflow`;
  return onSnapshot(
    collection(db, 'users', userId, 'cashflow'),
    (snapshot) => {
      const items: CashFlowEntry[] = [];
      snapshot.forEach((d) => {
        items.push(d.data() as CashFlowEntry);
      });
      items.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
      onData(items);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

// Save or update a cash flow entry
export async function saveUserCashFlow(userId: string, entry: CashFlowEntry): Promise<void> {
  const path = `users/${userId}/cashflow/${entry.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'cashflow', entry.id), stripUndefined(entry));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete a cash flow entry
export async function deleteUserCashFlow(userId: string, entryId: string): Promise<void> {
  const path = `users/${userId}/cashflow/${entryId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'cashflow', entryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Check and seed initial template for a new user once in Firestore
export async function checkAndInitializeUserData(
  userId: string,
  email: string,
  initialMaterials: Material[],
  initialProducts: Product[]
): Promise<void> {
  try {
    const userRef = doc(db, 'users', userId);
    const snap = await getDoc(userRef);
    if (!snap.exists() || !snap.data()?.initialized) {
      const batch = writeBatch(db);
      batch.set(
        userRef,
        {
          uid: userId,
          email,
          initialized: true,
          createdAt: new Date().toISOString()
        },
        { merge: true }
      );

      for (const m of initialMaterials) {
        batch.set(doc(db, 'users', userId, 'materials', m.id), m);
      }
      for (const p of initialProducts) {
        batch.set(doc(db, 'users', userId, 'products', p.id), p);
        if (/^[a-zA-Z0-9_-]+$/.test(p.id)) {
          batch.set(doc(db, 'public_catalog', p.id), toPublicProductPayload(p, userId));
        }
      }
      await batch.commit();
    }
  } catch (error) {
    console.error('Initializing user store failed:', error);
  }
}

// Save user profile metadata
export async function saveUserProfile(userId: string, email: string): Promise<void> {
  try {
    await setDoc(doc(db, 'users', userId), {
      uid: userId,
      email,
      createdAt: new Date().toISOString()
    }, { merge: true });
  } catch (error) {
    console.warn('Saving user profile skipped:', error);
  }
}

// Subscribe to user's saved product categories on users/{userId}
export function subscribeToUserCategories(
  userId: string,
  onData: (categories: string[] | null) => void
): Unsubscribe {
  const path = `users/${userId}`;
  return onSnapshot(
    doc(db, 'users', userId),
    (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        if (Array.isArray(data?.productCategories)) {
          onData(data.productCategories.filter((c): c is string => typeof c === 'string' && c.trim().length > 0));
          return;
        }
      }
      onData(null);
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

// Save user's product categories list to users/{userId}
export async function saveUserCategories(userId: string, categories: string[]): Promise<void> {
  const path = `users/${userId}`;
  try {
    await setDoc(
      doc(db, 'users', userId),
      { productCategories: categories },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
