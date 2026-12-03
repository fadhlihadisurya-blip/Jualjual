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
import { Material, Product, SaleTransaction, CashFlowEntry, PublicInvoice } from '../types';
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

// Save or update a product for this user
export async function saveUserProduct(userId: string, product: Product): Promise<void> {
  const path = `users/${userId}/products/${product.id}`;
  try {
    await setDoc(doc(db, 'users', userId, 'products', product.id), stripUndefined(product));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete a product for this user
export async function deleteUserProduct(userId: string, productId: string): Promise<void> {
  const path = `users/${userId}/products/${productId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'products', productId));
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

    // 1. Write the private user transaction (without undefined properties)
    const trxRef = doc(db, 'users', userId, 'transactions', transaction.id);
    batch.set(trxRef, stripUndefined(transaction));

    // 2. Publish sanitized public invoice lookup doc by unique invoiceNumber
    const normalizedInvoice = transaction.invoiceNumber.trim().toUpperCase();
    if (/^[a-zA-Z0-9_-]+$/.test(normalizedInvoice)) {
      const publicRef = doc(db, 'public_invoices', normalizedInvoice);
      batch.set(publicRef, stripUndefined(toPublicInvoice(transaction, userId)));
    }

    // 3. Write updated materials
    for (const mat of updatedMaterials) {
      const matRef = doc(db, 'users', userId, 'materials', mat.id);
      batch.set(matRef, stripUndefined(mat));
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// Delete a user transaction and its public invoice lookup record if owned by user
export async function deleteUserTransaction(
  userId: string,
  transactionId: string,
  invoiceNumber?: string
): Promise<void> {
  const path = `users/${userId}/transactions/${transactionId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', userId, 'transactions', transactionId));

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
