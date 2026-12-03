import React, { useState, useEffect } from 'react';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  User
} from 'firebase/auth';
import { auth } from '../firebase';
import { saveUserProfile, savePublicStoreConfig } from '../services/firestoreService';
import {
  Lock,
  Mail,
  LogIn,
  UserPlus,
  LogOut,
  X,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Eye,
  EyeOff,
  KeyRound,
  Phone,
  Save
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: User | null;
  sellerWhatsapp?: string;
}

export const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, currentUser, sellerWhatsapp = '' }) => {
  const [isRegister, setIsRegister] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');

  // Seller WhatsApp config state
  const [waNumberInput, setWaNumberInput] = useState(sellerWhatsapp);
  const [savingWa, setSavingWa] = useState(false);

  useEffect(() => {
    setWaNumberInput(sellerWhatsapp || '');
  }, [sellerWhatsapp, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Silakan masukkan alamat email penjual.');
      return;
    }

    if (isRegister && password !== confirmPassword) {
      setErrorMessage('Konfirmasi password tidak cocok.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('Password minimal 6 karakter.');
      return;
    }

    setLoading(true);
    try {
      if (isRegister) {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await saveUserProfile(cred.user.uid, cred.user.email || trimmedEmail);
        setSuccessMessage('Akun penjual berhasil didaftarkan! Menu lengkap kini aktif.');
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
        setSuccessMessage('Berhasil masuk sebagai penjual! Membuka menu lengkap...');
        setTimeout(() => {
          onClose();
        }, 1000);
      }
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/operation-not-allowed') {
        setErrorMessage(
          'Email/Password provider belum aktif di Firebase Console. Silakan buka Firebase Console -> Authentication -> Sign-in method -> aktifkan "Email/Password".'
        );
      } else if (code === 'auth/email-already-in-use') {
        setErrorMessage('Email ini sudah terdaftar. Silakan pilih "Masuk ke Akun Penjual".');
      } else if (code === 'auth/invalid-email') {
        setErrorMessage('Format alamat email tidak valid.');
      } else if (code === 'auth/user-not-found' || code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
        setErrorMessage(
          'Email atau kata sandi salah, atau akun belum terdaftar. Periksa kembali penulisan atau daftar akun baru.'
        );
      } else if (code === 'auth/too-many-requests') {
        setErrorMessage('Terlalu banyak percobaan login. Silakan tunggu beberapa saat atau reset kata sandi Anda.');
      } else if (code === 'auth/weak-password') {
        setErrorMessage('Password terlalu lemah. Gunakan minimal 6 karakter.');
      } else {
        setErrorMessage(err?.message || 'Terjadi kesalahan autentikasi.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async () => {
    setErrorMessage('');
    setSuccessMessage('');
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMessage('Masukkan alamat email Anda terlebih dahulu untuk mengirim link reset kata sandi.');
      return;
    }

    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setSuccessMessage(`Link reset kata sandi telah dikirim ke ${trimmedEmail}. Silakan cek inbox atau folder spam Anda.`);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/invalid-email') {
        setErrorMessage('Format alamat email tidak valid.');
      } else if (code === 'auth/user-not-found') {
        setErrorMessage('Email tidak ditemukan. Silakan daftar akun baru.');
      } else {
        setErrorMessage('Gagal mengirim email reset kata sandi. Coba lagi beberapa saat.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveWhatsapp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setErrorMessage('');
    setSuccessMessage('');
    setSavingWa(true);
    try {
      await savePublicStoreConfig(currentUser.uid, 'Paradise Buket & Gift', waNumberInput.trim());
      setSuccessMessage('Nomor WhatsApp penerima pesanan berhasil disimpan.');
    } catch {
      setErrorMessage('Gagal menyimpan nomor WhatsApp.');
    } finally {
      setSavingWa(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      setSuccessMessage('Berhasil keluar dari akun penjual.');
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err: any) {
      setErrorMessage('Gagal keluar: ' + (err?.message || 'Terjadi kesalahan'));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs cursor-pointer"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-md rounded-3xl bg-white p-6 md:p-8 shadow-2xl cursor-default"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 mb-6">
          <div className="flex items-center space-x-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {currentUser ? 'Akun Penjual' : isRegister ? 'Daftar Akun Penjual' : 'Login Akun Penjual'}
              </h3>
              <p className="text-xs text-slate-500">
                {currentUser ? 'Kelola toko & nomor WhatsApp pesanan' : 'Masuk untuk mengakses seluruh menu pengelolaan'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {errorMessage && (
          <div className="mb-4 rounded-2xl bg-rose-50 p-3.5 border border-rose-200 text-xs text-rose-700 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
            <span className="leading-relaxed">{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="mb-4 rounded-2xl bg-emerald-50 p-3.5 border border-emerald-200 text-xs text-emerald-700 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
            <span>{successMessage}</span>
          </div>
        )}

        {currentUser ? (
          /* Seller Profile, WhatsApp Setting & Logout View */
          <div className="space-y-5">
            <div className="rounded-2xl bg-indigo-50/70 p-4 border border-indigo-100">
              <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">Akun Penjual Aktif</span>
              <p className="text-base font-extrabold text-slate-900 mt-1">{currentUser.email}</p>
            </div>

            <form onSubmit={handleSaveWhatsapp} className="space-y-2 rounded-2xl border border-slate-200 p-4 bg-slate-50/60">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600">
                No. WhatsApp Penjual (Penerima Order Pembeli)
              </label>
              <div className="flex gap-2">
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 bg-white flex-1">
                  <Phone className="h-4 w-4 text-emerald-600 shrink-0" />
                  <input
                    type="tel"
                    placeholder="Contoh: 081234567890"
                    value={waNumberInput}
                    onChange={(e) => setWaNumberInput(e.target.value)}
                    className="w-full bg-transparent text-xs font-semibold text-slate-800 focus:outline-hidden"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingWa}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingWa ? '...' : 'Simpan'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Pembeli yang menekan &ldquo;Kirim Pesanan ke WA Penjual&rdquo; akan langsung diarahkan ke nomor ini.
              </p>
            </form>

            <button
              type="button"
              onClick={handleLogout}
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-50 py-3 text-sm font-bold text-rose-600 hover:bg-rose-100 border border-rose-200 transition-all cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Keluar ke Mode Pembeli
            </button>
          </div>
        ) : (
          /* Seller Login / Register Form */
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                Email Penjual
              </label>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 bg-slate-50 focus-within:border-indigo-500 focus-within:bg-white transition-all">
                <Mail className="h-4 w-4 text-slate-400" />
                <input
                  type="email"
                  required
                  placeholder="nama@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full bg-transparent text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-hidden"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500">
                  Kata Sandi (Password)
                </label>
                {!isRegister && (
                  <button
                    type="button"
                    onClick={handleResetPassword}
                    disabled={loading}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
                  >
                    <KeyRound className="h-3 w-3" />
                    Lupa Password?
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 bg-slate-50 focus-within:border-indigo-500 focus-within:bg-white transition-all">
                <Lock className="h-4 w-4 text-slate-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Minimal 6 karakter"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full bg-transparent text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-hidden"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {isRegister && (
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                  Ulangi Kata Sandi
                </label>
                <div className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 bg-slate-50 focus-within:border-indigo-500 focus-within:bg-white transition-all">
                  <Lock className="h-4 w-4 text-slate-400" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    placeholder="Ketik ulang password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    className="w-full bg-transparent text-sm font-medium text-slate-800 placeholder-slate-400 focus:outline-hidden"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-2xl bg-indigo-600 text-sm font-bold text-white shadow-lg shadow-indigo-200 hover:bg-indigo-700 disabled:opacity-60 transition-all cursor-pointer flex items-center justify-center gap-2 mt-2"
            >
              {loading ? (
                <span>Memproses...</span>
              ) : isRegister ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  Daftar Akun Penjual
                </>
              ) : (
                <>
                  <LogIn className="h-4 w-4" />
                  Masuk Akun Penjual
                </>
              )}
            </button>

            <div className="text-center pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setErrorMessage('');
                  setSuccessMessage('');
                }}
                className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 transition-colors cursor-pointer"
              >
                {isRegister
                  ? 'Sudah punya akun penjual? Masuk di sini'
                  : 'Belum punya akun penjual? Daftar di sini'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
