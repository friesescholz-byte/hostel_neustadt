import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Users, Calendar, DollarSign, Bed, BedDouble, ShieldCheck,
  CheckCircle2, XCircle, Clock, Search, Filter, Download,
  Trash2, Plus, Edit3, ArrowLeft, ChevronRight, ChevronLeft, AlertCircle,
  Eye, FileText, Check, Lock, LogOut, KeyRound, Sparkles, LogIn, DoorOpen,
  Phone, PhoneCall, UserCheck, CalendarDays, ExternalLink, RefreshCw, Mail,
  Accessibility, Send, LayoutGrid, ChevronDown, ChevronUp, User, Building2, MapPin,
  ArrowLeftRight, ArrowUpDown
} from 'lucide-react';
import { bookingStore, ROOM_DEFINITIONS, calculateBookingTotals, splitTotalWithCityTax } from '../services/bookingStore';
import { downloadInvoicePDF } from '../services/pdfGenerator';
import { resendInvoiceEmail, sendCancellationEmail } from '../services/emailService';
import './AdminPage.css';

export default function AdminPage() {
  // Password Protection Gate
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    return sessionStorage.getItem('hostel_admin_auth') === 'true' || Boolean(sessionStorage.getItem('hostel_admin_auth'));
  });
  const [inputPassword, setInputPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [isAuthenticating, setIsAuthenticating] = useState(false);

  // 2-Factor Authentication (2FA) States
  const [step2FA, setStep2FA] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [challengeId, setChallengeId] = useState('');
  const [destinationEmail, setDestinationEmail] = useState('vermietung@bh-am-ruebenberge.de');
  const [rememberDevice, setRememberDevice] = useState(true);
  const [isVerifying2FA, setIsVerifying2FA] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendSuccess, setResendSuccess] = useState('');

  // Countdown timer for 2FA resend button
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const timer = setTimeout(() => {
      setResendCooldown(prev => prev - 1);
    }, 1000);
    return () => clearTimeout(timer);
  }, [resendCooldown]);

  // Cloudflare Turnstile Bot-Schutz for Admin Login
  const [turnstileToken, setTurnstileToken] = useState('');
  const turnstileContainerRef = useRef(null);
  const turnstileWidgetIdRef = useRef(null);

  useEffect(() => {
    if (isAuthenticated || step2FA) return;

    let checkInterval = null;
    const mountTurnstile = () => {
      const container = turnstileContainerRef.current;
      if (container && window.turnstile && !turnstileWidgetIdRef.current) {
        try {
          container.innerHTML = '';
          const sitekey = import.meta.env.VITE_TURNSTILE_SITE_KEY || '0x4AAAAAADoTu1ACryw85_qr';
          turnstileWidgetIdRef.current = window.turnstile.render(container, {
            sitekey: sitekey,
            callback: (token) => {
              setTurnstileToken(token);
              setAuthError('');
            },
            'expired-callback': () => {
              setTurnstileToken('');
            },
            'error-callback': () => {
              console.warn('[Admin Turnstile] Error callback triggered, auto fallback enabled');
              setTurnstileToken('turnstile-fallback-ok');
              setAuthError('');
            },
            theme: 'light'
          });
        } catch (err) {
          console.error('[Admin Turnstile] render error:', err);
          setTurnstileToken('turnstile-fallback-ok');
        }
      }
    };

    if (window.turnstile) {
      mountTurnstile();
    } else {
      checkInterval = setInterval(() => {
        if (window.turnstile) {
          clearInterval(checkInterval);
          mountTurnstile();
        }
      }, 200);
    }

    return () => {
      if (checkInterval) clearInterval(checkInterval);
      if (turnstileWidgetIdRef.current && window.turnstile) {
        try { window.turnstile.remove(turnstileWidgetIdRef.current); } catch (e) {}
        turnstileWidgetIdRef.current = null;
      }
    };
  }, [isAuthenticated, step2FA]);

  // Dashboard Tabs: 'bookings' | 'inventory' | 'pricing' | 'rooms'
  const [activeTab, setActiveTab] = useState('bookings');
  
  // Dashboard Store Data
  const [bookings, setBookings] = useState([]);
  const [inventory, setInventory] = useState({ einzelzimmer: 3, doppelzimmer: 12 });
  const [roomBlocks, setRoomBlocks] = useState([]);
  const [pricing, setPricing] = useState({
    einzelzimmer: { tier1_3: 70, tier4_6: 65, tier7plus: 60 },
    doppelzimmer: { tier1_3: 100, tier4_6: 90, tier7plus: 80 }
  });
  const [customPeriods, setCustomPeriods] = useState([]);
  const [settings, setSettings] = useState(() => bookingStore.getSettings());

  const [newRoomBlock, setNewRoomBlock] = useState(() => {
    const today = new Date().toISOString().split('T')[0];
    return {
      typeId: 'doppelzimmer',
      count: 1,
      roomNumbers: [],
      startDate: today,
      inclusiveEndDate: today,
      reason: ''
    };
  });

  // UI States
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'today_checkin' | 'today_inhouse' | 'today_checkout' | 'upcoming' | 'open' | 'inquiry' | 'cancelled'
  const [sortBy, setSortBy] = useState('default'); // 'default' | 'checkin_asc' | 'checkin_desc' | 'checkout_asc' | 'created_desc'
  const [selectedBooking, setSelectedBooking] = useState(null);
  const [expandedBookingId, setExpandedBookingId] = useState(null);
  const [showAddPeriodModal, setShowAddPeriodModal] = useState(false);
  const [saveSuccessMessage, setSaveSuccessMessage] = useState('');
  const [nowTime, setNowTime] = useState(Date.now());
  const [isResendingInvoice, setIsResendingInvoice] = useState(false);
  const [isCancellingBooking, setIsCancellingBooking] = useState(false);
  const [calendarViewMode, setCalendarViewMode] = useState('grid'); // 'grid' | 'matrix'

  // Weekly Calendar Navigation State
  const getMonday = (d) => {
    const date = new Date(d);
    const day = date.getDay();
    const diff = date.getDate() - day + (day === 0 ? -6 : 1);
    const monday = new Date(date.setDate(diff));
    monday.setHours(0, 0, 0, 0);
    return monday;
  };

  const [currentWeekMonday, setCurrentWeekMonday] = useState(() => getMonday(new Date()));
  const [jumpDateInput, setJumpDateInput] = useState('');

  // Manual Booking Modal State
  const [showManualBookingModal, setShowManualBookingModal] = useState(false);
  const [createdManualBooking, setCreatedManualBooking] = useState(null);
  const [manualBooking, setManualBooking] = useState({
    firstName: '',
    lastName: '',
    company: '',
    addressExtra: '',
    phone: '',
    email: '',
    street: '',
    zip: '',
    city: '',
    country: '',
    referenceLabel: 'Ihre Referenz',
    referenceValue: '',
    notes: '',
    checkin: '',
    checkout: '',
    countEZ: 1,
    countDZ: 0,
    guestsCount: 1,
    roomNumber: '', // specific assigned room number 1-15 or '' for auto
    paymentStatus: 'paid', // 'paid' | 'pending'
    paymentMethod: 'bar', // 'bar' | 'ec' | 'ueberweisung' | 'rechnung' | 'online'
    customPrice: '',
    includeCityTax: true
  });

  // Retroactive Booking Edit Modal State
  const [editingBooking, setEditingBooking] = useState(null);
  const [editedSavedBooking, setEditedSavedBooking] = useState(null);

  // New Special Condition Form
  const [newPeriod, setNewPeriod] = useState({
    name: '',
    startDate: '',
    endDate: '',
    priceEZ: '',
    priceDZ: '',
    note: ''
  });

  // Edit Special Condition State
  const [editingPeriod, setEditingPeriod] = useState(null);
  const [showEditPeriodModal, setShowEditPeriodModal] = useState(false);

  // Load from store
  const loadData = () => {
    setBookings(bookingStore.getBookings());
    setInventory(bookingStore.getInventory());
    setRoomBlocks(bookingStore.getRoomBlocks());
    setPricing(bookingStore.getPricing());
    setCustomPeriods(bookingStore.getCustomPeriods());
    setSettings(bookingStore.getSettings());
  };

  useEffect(() => {
    if (!isAuthenticated) return;

    loadData();
    bookingStore.syncFromServer();

    const handleUpdate = () => loadData();
    window.addEventListener('hostel_store_change', handleUpdate);

    // Live 1-second ticker for remaining hold times & local auto-cleanup of expired holds
    const ticker = setInterval(() => {
      setNowTime(Date.now());
      setBookings(prev => {
        const hasExpired = prev.some(b => b.status === 'open' && b.expiresAt && b.expiresAt <= Date.now());
        if (hasExpired) {
          bookingStore.syncFromServer();
          return prev.filter(b => !(b.status === 'open' && b.expiresAt && b.expiresAt <= Date.now()));
        }
        return prev;
      });
    }, 1000);

    return () => {
      window.removeEventListener('hostel_store_change', handleUpdate);
      clearInterval(ticker);
    };
  }, [isAuthenticated]);

  // Prevent background page scrolling while any modal is open (especially on mobile)
  useEffect(() => {
    const anyModalOpen = showManualBookingModal || Boolean(editingBooking) || showAddPeriodModal || showEditPeriodModal;
    if (!anyModalOpen) return;

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [showManualBookingModal, editingBooking, showAddPeriodModal, showEditPeriodModal]);

  const formatHoldTimer = (expiresAt) => {
    if (!expiresAt) return '';
    const diffSec = Math.max(0, Math.floor((expiresAt - nowTime) / 1000));
    if (diffSec === 0) return 'Abgelaufen';
    const m = Math.floor(diffSec / 60);
    const s = diffSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')} Min.`;
  };

  const triggerSaveNotification = (msg = 'Änderungen erfolgreich gespeichert!') => {
    setSaveSuccessMessage(msg);
    setTimeout(() => setSaveSuccessMessage(''), 3500);
  };

  // --- Handlers: Authentication & 2FA ---
  const handleLogin = async (e) => {
    e.preventDefault();
    setIsAuthenticating(true);
    setAuthError('');
    setResendSuccess('');

    const deviceToken = localStorage.getItem('hostel_admin_device_token') || '';

    try {
      // 1. Server-side authentication via /api/auth with deviceToken and turnstileToken
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: inputPassword, deviceToken, turnstileToken: turnstileToken || 'turnstile-fallback-ok' })
      });

      let data = null;
      try {
        data = await res.json();
      } catch (jsonErr) {
        // Not JSON
      }

      if (res.ok && data?.success) {
        // Case A: 2FA required (new or unverified device)
        if (data.require2FA) {
          setChallengeId(data.challengeId || '');
          if (data.email) setDestinationEmail(data.email);
          setStep2FA(true);
          setTwoFactorCode('');
          setResendCooldown(45);
          setIsAuthenticating(false);
          return;
        }

        // Case B: Direct login (already trusted device)
        sessionStorage.setItem('hostel_admin_auth', data.token || 'true');
        if (data.deviceToken) {
          localStorage.setItem('hostel_admin_device_token', data.deviceToken);
        }
        setIsAuthenticated(true);
        setAuthError('');
        loadData();
        return;
      }

      setAuthError(data?.error || 'Falsches Passwort. Bitte überprüfen Sie Ihre Eingabe.');
    } catch (err) {
      setAuthError('Verbindungsfehler beim Anmelden. Bitte versuchen Sie es erneut.');
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleVerify2FA = async (e) => {
    e.preventDefault();
    if (!twoFactorCode || twoFactorCode.trim().length < 6) {
      setAuthError('Bitte geben Sie den vollständigen 6-stelligen Code ein.');
      return;
    }

    setIsVerifying2FA(true);
    setAuthError('');
    setResendSuccess('');

    try {
      const res = await fetch('/api/auth/verify-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          challengeId,
          code: twoFactorCode.trim(),
          rememberDevice
        })
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        sessionStorage.setItem('hostel_admin_auth', data.token || 'true');
        if (data.deviceToken) {
          localStorage.setItem('hostel_admin_device_token', data.deviceToken);
        }
        setIsAuthenticated(true);
        setStep2FA(false);
        setAuthError('');
        loadData();
      } else {
        setAuthError(data?.error || 'Der eingegebene Sicherheitscode ist ungültig oder abgelaufen. Bitte fordern Sie einen neuen an.');
      }
    } catch (err) {
      setAuthError('Verbindungsfehler bei der Code-Prüfung. Bitte versuchen Sie es erneut.');
    } finally {
      setIsVerifying2FA(false);
    }
  };

  const handleResend2FA = async () => {
    if (resendCooldown > 0) return;
    setAuthError('');
    setResendSuccess('');
    try {
      const res = await fetch('/api/auth/resend-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: inputPassword })
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        if (data.challengeId) setChallengeId(data.challengeId);
        setResendCooldown(60);
        setResendSuccess('Ein neuer 6-stelliger Sicherheitscode wurde versendet.');
      } else {
        setAuthError(data?.error || 'Konnte keinen neuen Code senden. Bitte versuchen Sie es gleich erneut.');
      }
    } catch (err) {
      setAuthError('Fehler beim Senden des Codes.');
    }
  };

  const handleBackToPassword = () => {
    setStep2FA(false);
    setTwoFactorCode('');
    setAuthError('');
    setResendSuccess('');
  };

  const handleLogout = () => {
    sessionStorage.removeItem('hostel_admin_auth');
    setIsAuthenticated(false);
    setStep2FA(false);
    setTwoFactorCode('');
    setInputPassword('');
  };

  // --- Handlers: Inventory ---
  const handleSaveInventory = (e) => {
    e.preventDefault();
    bookingStore.setInventory(inventory);
    triggerSaveNotification('Zimmerkontingente erfolgreich aktualisiert!');
  };

  // --- Handlers: Temporary Room Blocks (Zimmersperrungen) ---
  const toggleRoomBlockNumber = (roomNumber) => {
    setNewRoomBlock(prev => {
      const exists = prev.roomNumbers.includes(roomNumber);
      const nextNums = exists
        ? prev.roomNumbers.filter(n => n !== roomNumber)
        : [...prev.roomNumbers, roomNumber].sort((a, b) => a - b);
      return {
        ...prev,
        roomNumbers: nextNums,
        count: nextNums.length > 0 ? nextNums.length : prev.count
      };
    });
  };

  const handleAddRoomBlock = async (e) => {
    e.preventDefault();
    try {
      const blk = await bookingStore.addRoomBlock(newRoomBlock);
      loadData();
      const today = new Date().toISOString().split('T')[0];
      setNewRoomBlock({
        typeId: newRoomBlock.typeId,
        count: 1,
        roomNumbers: [],
        startDate: today,
        inclusiveEndDate: today,
        reason: ''
      });
      const label = blk.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer';
      triggerSaveNotification(`${blk.count}× ${label} bis einschl. ${formatDateDE(blk.inclusiveEndDate)} gesperrt!`);
    } catch (err) {
      alert(err.message || 'Fehler beim Sperren der Zimmer');
    }
  };

  const handleDeleteRoomBlock = async (blockId) => {
    await bookingStore.deleteRoomBlock(blockId);
    loadData();
    triggerSaveNotification('Zimmersperrung wieder aufgehoben!');
  };

  // --- Handlers: Base Tiered Pricing ---
  const handleSavePricing = (e) => {
    e.preventDefault();
    bookingStore.setPricing(pricing);
    triggerSaveNotification('Staffelpreise erfolgreich gespeichert!');
  };

  // --- Handlers: Custom Periods (Sonderkonditionen) ---
  const handleAddPeriod = (e) => {
    e.preventDefault();
    if (!newPeriod.name || !newPeriod.startDate || !newPeriod.endDate) {
      alert('Bitte füllen Sie mindestens Bezeichnung, Startdatum und Enddatum aus.');
      return;
    }
    bookingStore.addCustomPeriod({
      ...newPeriod,
      priceEZ: Number(newPeriod.priceEZ) || 70,
      priceDZ: Number(newPeriod.priceDZ) || 100,
      active: true
    });
    setNewPeriod({ name: '', startDate: '', endDate: '', priceEZ: '', priceDZ: '', note: '' });
    setShowAddPeriodModal(false);
    triggerSaveNotification('Sonderkondition erfolgreich angelegt!');
  };

  const handleDeletePeriod = async (id) => {
    if (window.confirm('Möchten Sie diese Sonderkondition wirklich löschen?')) {
      // 1. Sofortiges optimistisches UI-Update
      setCustomPeriods(prev => prev.filter(p => p.id !== id));
      // 2. Im Store & KV löschen und neu synchronisieren
      await bookingStore.deleteCustomPeriod(id);
      loadData();
      triggerSaveNotification('Sonderkondition gelöscht.');
    }
  };

  const handleTogglePeriodActive = (period) => {
    const updated = customPeriods.map(p => p.id === period.id ? { ...p, active: !p.active } : p);
    bookingStore.setCustomPeriods(updated);
    setCustomPeriods(updated);
  };

  const handleStartEditPeriod = (cp) => {
    setEditingPeriod({
      id: cp.id,
      name: cp.name || '',
      startDate: cp.startDate || '',
      endDate: cp.endDate || '',
      priceEZ: cp.priceEZ || '',
      priceDZ: cp.priceDZ || '',
      note: cp.note || '',
      active: cp.active !== false
    });
    setShowEditPeriodModal(true);
  };

  const handleSaveEditPeriod = async (e) => {
    e.preventDefault();
    if (!editingPeriod || !editingPeriod.name || !editingPeriod.startDate || !editingPeriod.endDate) {
      alert('Bitte füllen Sie mindestens Bezeichnung, Startdatum und Enddatum aus.');
      return;
    }

    const updated = {
      ...editingPeriod,
      priceEZ: Number(editingPeriod.priceEZ) || 70,
      priceDZ: Number(editingPeriod.priceDZ) || 100
    };

    setCustomPeriods(prev => prev.map(p => p.id === updated.id ? updated : p));
    await bookingStore.updateCustomPeriod(updated);
    loadData();
    setShowEditPeriodModal(false);
    setEditingPeriod(null);
    triggerSaveNotification('Sonderkondition erfolgreich aktualisiert!');
  };

  // --- Handlers: Bookings ---
  const handleCancelBooking = async (bookingId) => {
    const b = bookings.find(item => item.id === bookingId || item.bookingNumber === bookingId);
    if (!b) return;

    const guestName = `${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`.trim() || 'Gast';
    const isPaid = (b.payment?.status === 'paid' || b.paymentStatus === 'paid');
    const paymentId = b.payment?.transactionId;

    const confirmMsg = isPaid
      ? `Buchung ${b.bookingNumber} (${guestName}) wirklich stornieren?\n\n` +
        `• Gebuchte Zimmer werden sofort freigegeben\n` +
        `• Rückerstattung über Mollie (${Number(b.totalPrice || 0).toFixed(2)} €) wird angewiesen\n` +
        `• Gast (${b.guest?.email || 'keine E-Mail'}) erhält eine Stornierungs-E-Mail mit Details zur Rückabwicklung (2–5 Werktage).`
      : `Buchung ${b.bookingNumber} (${guestName}) wirklich stornieren? Die gebuchten Zimmer werden sofort freigegeben.`;

    if (!window.confirm(confirmMsg)) return;

    setIsCancellingBooking(true);
    let refundDetails = null;

    if (isPaid && paymentId) {
      try {
        const refundRes = await fetch('/api/mollie/refund', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            paymentId,
            amount: b.totalPrice,
            description: `Stornierung Buchung ${b.bookingNumber}`
          })
        });
        const refundData = await refundRes.json();
        if (refundData.success) {
          refundDetails = {
            refundId: refundData.refundId,
            status: refundData.status,
            amount: b.totalPrice,
            refundedAt: new Date().toISOString()
          };
        }
      } catch (err) {
        console.warn('[Admin] Mollie refund API call error:', err);
      }
    }

    const cancelled = bookingStore.cancelBooking(bookingId, refundDetails);
    loadData();

    if (selectedBooking && (selectedBooking.id === bookingId || selectedBooking.bookingNumber === bookingId)) {
      setSelectedBooking(cancelled);
    }

    // Send stylish cancellation email with explanation of refund timeframe (2-5 business days)
    try {
      await sendCancellationEmail(cancelled, refundDetails);
    } catch (mailErr) {
      console.warn('[Admin] Cancellation email dispatch note:', mailErr);
    }

    setIsCancellingBooking(false);
    triggerSaveNotification(`Buchung ${b.bookingNumber} storniert, Zimmer freigegeben & Stornierungs-Mail gesendet.`);
  };

  const handleResendInvoice = async (b) => {
    if (!b) return;
    const email = b.guest?.email;
    if (!email) {
      alert('Für diesen Gast ist keine E-Mail-Adresse hinterlegt.');
      return;
    }
    
    setIsResendingInvoice(true);
    try {
      const res = await resendInvoiceEmail(b, email);
      setIsResendingInvoice(false);
      if (res.success) {
        triggerSaveNotification(`Rechnung & Buchungsbestätigung erfolgreich erneut an ${email} versendet!`);
      } else {
        alert(res.error || 'Fehler beim erneuten E-Mail-Versand');
      }
    } catch (err) {
      setIsResendingInvoice(false);
      alert(err.message || 'Fehler beim Versenden der E-Mail');
    }
  };

  const handleUpdateBookingRoomNumber = (bookingId, roomIndex, newRoomNum) => {
    const updated = bookingStore.updateBookingRoom(bookingId, roomIndex, newRoomNum);
    loadData();
    if (selectedBooking && (selectedBooking.id === bookingId || selectedBooking.bookingNumber === bookingId)) {
      setSelectedBooking(updated);
    }
    triggerSaveNotification(`Zimmernummer erfolgreich auf Zimmer ${newRoomNum} geändert!`);
  };

  const handleDeleteBooking = async (bookingId) => {
    const b = bookings.find(item => item.id === bookingId || item.bookingNumber === bookingId);
    const name = b ? `${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`.trim() : '';
    const num = b?.bookingNumber || bookingId;
    const isHold = b?.status === 'open';

    const confirmMsg = isHold 
      ? `10-Minuten-Reservierung (${num}) abbrechen und Zimmer sofort wieder freigeben?`
      : `Buchung ${num} (${name || 'Gast'}) wirklich komplett und dauerhaft aus dem System entfernen?`;

    if (window.confirm(confirmMsg)) {
      // Optimistic instant state update
      setBookings(prev => prev.filter(item => item.id !== bookingId && item.bookingNumber !== bookingId));
      if (selectedBooking && (selectedBooking.id === bookingId || selectedBooking.bookingNumber === bookingId)) {
        setSelectedBooking(null);
      }
      setExpandedBookingId(null);
      await bookingStore.deleteBooking(bookingId);
      loadData();
      triggerSaveNotification(isHold ? 'Reservierung abgebrochen und Zimmer freigegeben.' : 'Buchung dauerhaft aus dem System gelöscht.');
    }
  };

  const handleMarkBookingPaid = (bookingId, method = 'bar') => {
    bookingStore.markBookingAsPaid(bookingId, method);
    loadData();
    if (selectedBooking && selectedBooking.id === bookingId) {
      const methodLabels = {
        bar: 'Barzahlung vor Ort',
        ec: 'EC-Karte / Terminal vor Ort',
        ueberweisung: 'Banküberweisung',
        rechnung: 'Rechnung auf Ziel',
        online: 'Online bezahlt'
      };
      setSelectedBooking(prev => ({
        ...prev,
        paymentStatus: 'paid',
        payment: {
          ...prev.payment,
          status: 'paid',
          method,
          methodLabel: methodLabels[method] || 'Barzahlung vor Ort',
          paidAt: new Date().toISOString()
        }
      }));
    }
    triggerSaveNotification('Zahlung erfolgreich erfasst! Status ist nun Bezahlt.');
  };

  // --- Helpers: Room & Guest Assignment ("erst alle Zimmer befüllen dann doppelt") ---
  const computeRoomGuestAssignments = (booking) => {
    if (!booking) return [];

    // 1. Gather all persons
    const mainGuestName = `${booking.guest?.firstName || ''} ${booking.guest?.lastName || ''}`.trim() || 'Hauptbucher';
    let additional = [];
    if (Array.isArray(booking.guest?.allGuests) && booking.guest.allGuests.length > 0) {
      additional = booking.guest.allGuests
        .filter(g => !g.isMain)
        .map(g => g.fullName || `${g.firstName || ''} ${g.lastName || ''}`.trim())
        .filter(Boolean);
    } else if (Array.isArray(booking.guest?.additionalGuests)) {
      additional = booking.guest.additionalGuests
        .map(g => typeof g === 'string' ? g.trim() : `${g.firstName || ''} ${g.lastName || ''}`.trim())
        .filter(Boolean);
    }

    const allPersons = [
      { name: mainGuestName, isMain: true },
      ...additional.map(name => ({ name, isMain: false }))
    ];

    // 2. Gather individual room slots (expanding multiple room counts)
    const rawRooms = (Array.isArray(booking.rooms) && booking.rooms.length > 0)
      ? booking.rooms
      : (booking.roomNumbers || [booking.roomNumber || 1]).map(rn => {
          const def = ROOM_DEFINITIONS.find(d => d.number === rn);
          return {
            roomNumber: rn,
            typeId: def?.typeId || ((rn === 1 || rn === 2 || rn === 15) ? 'einzelzimmer' : 'doppelzimmer'),
            name: def?.typeLabel || 'Zimmer ' + rn
          };
        });

    const slots = [];
    let slotCounter = 0;
    rawRooms.forEach((r, originalIdx) => {
      const count = Math.max(1, Number(r.count) || 1);
      for (let c = 0; c < count; c++) {
        const rNum = (c === 0 && r.roomNumber) ? r.roomNumber : (r.roomNumbers?.[c] || r.roomNumber || null);
        const isDouble = r.typeId === 'doppelzimmer' || (rNum && rNum >= 3 && rNum <= 14);
        slots.push({
          slotIndex: slotCounter++,
          originalRoomIndex: originalIdx,
          roomNumber: rNum,
          typeId: r.typeId,
          name: r.name || (isDouble ? 'Doppelzimmer' : 'Einzelzimmer'),
          accessible: Boolean(r.accessible || rNum === 2),
          maxCap: isDouble ? 2 : 1,
          checkin: r.checkin || booking.checkin,
          checkout: r.checkout || booking.checkout,
          nights: r.nights || booking.nights || 1,
          price: r.total || r.totalPrice || 0,
          guests: []
        });
      }
    });

    // Check if custom guest assignments were saved by the admin
    if (booking.customGuestAssignments && Array.isArray(booking.customGuestAssignments)) {
      const assignedNames = new Set();
      booking.customGuestAssignments.forEach((namesInSlot, sIdx) => {
        if (slots[sIdx] && Array.isArray(namesInSlot)) {
          namesInSlot.forEach(pName => {
            const matched = allPersons.find(p => p.name === pName);
            const personObj = matched || { name: pName, isMain: pName === mainGuestName };
            slots[sIdx].guests.push(personObj);
            assignedNames.add(pName);
          });
        }
      });

      // Any person from allPersons not yet assigned to any slot (e.g. if new guests were added)
      const unassigned = allPersons.filter(p => !assignedNames.has(p.name));
      unassigned.forEach(p => {
        const openSlot = slots.find(s => s.guests.length < s.maxCap) || slots[0];
        if (openSlot) {
          openSlot.guests.push(p);
        }
      });

      return slots;
    }

    // Default rule: "erst alle Zimmer befüllen dann doppelt"
    const queue = [...allPersons];

    // Pass 1: Erst alle Zimmer befüllen mit je 1 Person
    for (let i = 0; i < slots.length; i++) {
      if (queue.length > 0) {
        slots[i].guests.push(queue.shift());
      }
    }

    // Pass 2: Dann Doppelzimmer mit zweiter Person befüllen
    for (let i = 0; i < slots.length; i++) {
      if (slots[i].maxCap > 1 && slots[i].guests.length < slots[i].maxCap) {
        if (queue.length > 0) {
          slots[i].guests.push(queue.shift());
        }
      }
    }

    // Pass 3: Übrige Personen anhängen, damit kein Name verloren geht
    while (queue.length > 0) {
      const extra = queue.shift();
      if (slots.length > 0) {
        slots[slots.length - 1].guests.push(extra);
      }
    }

    return slots;
  };

  // Switch or move guests between rooms within the same booking
  const handleGuestRoomAction = (bookingId, sourceSlotIndex, guestName, actionValue) => {
    if (!actionValue) return;
    const parts = actionValue.split(':');
    const actionType = parts[0];
    const targetSlotIndex = parseInt(parts[1], 10);
    const targetGuestName = parts.slice(2).join(':');

    const b = bookings.find(item => item.id === bookingId || item.bookingNumber === bookingId);
    if (!b) return;

    const currentSlots = computeRoomGuestAssignments(b);
    const slotGuestNames = currentSlots.map(s => s.guests.map(g => g.name));

    if (actionType === 'move') {
      slotGuestNames[sourceSlotIndex] = (slotGuestNames[sourceSlotIndex] || []).filter(n => n !== guestName);
      if (!slotGuestNames[targetSlotIndex]) slotGuestNames[targetSlotIndex] = [];
      slotGuestNames[targetSlotIndex].push(guestName);
    } else if (actionType === 'swap') {
      slotGuestNames[sourceSlotIndex] = (slotGuestNames[sourceSlotIndex] || []).map(n => n === guestName ? targetGuestName : n);
      slotGuestNames[targetSlotIndex] = (slotGuestNames[targetSlotIndex] || []).map(n => n === targetGuestName ? guestName : n);
    }

    const updated = bookingStore.updateBooking(bookingId, current => ({
      ...current,
      customGuestAssignments: slotGuestNames
    }));

    loadData();
    if (selectedBooking && (selectedBooking.id === bookingId || selectedBooking.bookingNumber === bookingId)) {
      setSelectedBooking(updated);
    }
    triggerSaveNotification(actionType === 'swap' 
      ? `${guestName} erfolgreich mit ${targetGuestName} getauscht!` 
      : `${guestName} erfolgreich in das andere Zimmer verschoben!`
    );
  };

  const isRoomCheckedIn = (booking, roomNumber, slotIndex = 0) => {
    const key = String(roomNumber ?? `slot_${slotIndex}`);
    return Boolean(booking?.checkinState?.[key]?.checkedIn || (slotIndex === 0 && booking?.checkedIn));
  };

  const isRoomCheckedOut = (booking, roomNumber, slotIndex = 0) => {
    const key = String(roomNumber ?? `slot_${slotIndex}`);
    return Boolean(booking?.checkinState?.[key]?.checkedOut || (slotIndex === 0 && booking?.checkedOut));
  };

  const handleToggleRoomStatus = (bookingId, roomNumber, slotIndex = 0, field) => {
    bookingStore.updateBooking(bookingId, current => {
      const key = String(roomNumber ?? `slot_${slotIndex}`);
      const existingState = current.checkinState || {};
      const roomState = existingState[key] || { checkedIn: false, checkedOut: false };

      const newVal = !roomState[field];
      const updatedRoomState = {
        ...roomState,
        [field]: newVal,
        [`${field}At`]: newVal ? new Date().toISOString() : null
      };

      if (field === 'checkedOut' && newVal) {
        updatedRoomState.checkedIn = true;
      }

      return {
        ...current,
        checkinState: {
          ...existingState,
          [key]: updatedRoomState
        }
      };
    });

    loadData();
    triggerSaveNotification(field === 'checkedIn' ? 'Check-in Status aktualisiert' : 'Check-out Status aktualisiert');
  };

  const handleSelectBookingFromCalendar = (b) => {
    if (!b) return;
    setActiveTab('bookings');
    setStatusFilter('all');
    setExpandedBookingId(b.id);
    setTimeout(() => {
      const el = document.getElementById(`booking-row-${b.id}`) || document.getElementById(`booking-card-${b.id}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 150);
  };

  // --- Inline Accordion Renderer: Grosses, übersichtliches Aufklapp-Panel ---
  const renderExpandedBooking = (b) => {
    const assignedSlots = computeRoomGuestAssignments(b);
    const isInquiry = b.status === 'inquiry';
    const isOpenHold = b.status === 'open';
    const isCancelled = b.status === 'cancelled';
    const isPendingPayment = !isCancelled && !isInquiry && (b.paymentStatus === 'pending' || b.payment?.status === 'pending');

    return (
      <div className="expanded-booking-panel-inner">
        {/* Banner for Special Statuses */}
        {isInquiry && (
          <div className="desk-notes-banner banner-inquiry">
            <Sparkles size={18} className="notes-icon" />
            <div>
              <strong>Individuelle Buchungsanfrage ({b.nights || 14}+ Nächte)</strong>
              <p>Der Gast hat ein individuelles Angebot für einen Langzeitaufenthalt angefragt. Nutzen Sie die Kontaktdaten unten, um direkt per Mail oder Anruf ein Angebot zu unterbreiten.</p>
            </div>
          </div>
        )}

        {isOpenHold && (
          <div className="desk-notes-banner banner-hold">
            <Clock size={18} className="notes-icon" />
            <div>
              <strong>Gast befindet sich im 10-Minuten-Buchungsprozess ({formatHoldTimer(b.expiresAt)})</strong>
              <p>Zimmer sind temporär blockiert. Schließt der Kunde die Zahlung erfolgreich ab, wird die Buchung automatisch als Bezahlt übernommen.</p>
            </div>
          </div>
        )}

        <div className="exp-grid-container">
          {/* Column 1: Kunde & Kontaktdaten + Abrechnung */}
          <div className="exp-card-col">
            <div className="exp-subhead">
              <User size={16} />
              <h4>Kundendaten & Kontakt</h4>
            </div>

            <div className="exp-info-box">
              <div className="exp-field-row">
                <span className="exp-label">Hauptbucher:</span>
                <span className="exp-val"><strong>{b.guest?.firstName} {b.guest?.lastName}</strong></span>
              </div>

              {b.guest?.company && (
                <div className="exp-field-row">
                  <span className="exp-label">Firma:</span>
                  <span className="exp-val"><strong>{b.guest.company}</strong></span>
                </div>
              )}

              {b.guest?.addressExtra && (
                <div className="exp-field-row">
                  <span className="exp-label">Adresszusatz:</span>
                  <span className="exp-val">{b.guest.addressExtra}</span>
                </div>
              )}

              <div className="exp-field-row">
                <span className="exp-label">E-Mail:</span>
                <span className="exp-val">
                  {b.guest?.email ? (
                    <a href={`mailto:${b.guest.email}`} className="exp-link">
                      <Mail size={13} /> {b.guest.email}
                    </a>
                  ) : '-'}
                </span>
              </div>

              <div className="exp-field-row">
                <span className="exp-label">Telefon:</span>
                <span className="exp-val">
                  {b.guest?.phone ? (
                    <a href={`tel:${b.guest.phone}`} className="exp-link">
                      <PhoneCall size={13} /> {b.guest.phone}
                    </a>
                  ) : <span className="text-muted">Keine Angabe</span>}
                </span>
              </div>

              {(b.guest?.street || b.guest?.city) && (
                <div className="exp-field-row">
                  <span className="exp-label">Anschrift:</span>
                  <span className="exp-val">
                    {b.guest?.street ? `${b.guest.street}, ` : ''}{b.guest?.zip || ''} {b.guest?.city || ''}
                    {b.guest?.country && b.guest.country.trim().toLowerCase() !== 'deutschland' ? `, ${b.guest.country.trim()}` : ''}
                  </span>
                </div>
              )}

              {b.guest?.notes && (
                <div className="exp-notes-box">
                  <span className="exp-label">Anmerkungen des Gastes:</span>
                  <p className="exp-notes-text">„{b.guest.notes}“</p>
                </div>
              )}
            </div>

            {/* Rechnungs- und Zahlungsdetails */}
            <div className="exp-subhead mt-4">
              <DollarSign size={16} />
              <h4>Zahlung & Rechnung</h4>
            </div>

            <div className="exp-info-box">
              <div className="exp-field-row">
                <span className="exp-label">Rechnungs-Nr.:</span>
                <span className="exp-val font-mono"><strong>{b.invoiceNumber || '-'}</strong></span>
              </div>

              {b.referenceValue && (
                <div className="exp-field-row">
                  <span className="exp-label">{b.referenceLabel || 'Ihre Referenz'}:</span>
                  <span className="exp-val font-mono"><strong>{b.referenceValue}</strong></span>
                </div>
              )}

              <div className="exp-field-row">
                <span className="exp-label">Gesamtbetrag:</span>
                <span className="exp-val exp-price-highlight">
                  {isInquiry ? 'Auf Anfrage' : `${Number(b.totalPrice || 0).toFixed(2)} €`}
                </span>
              </div>

              {!isInquiry && Number(b.cityTaxGross || 0) > 0 && (
                <div className="exp-field-row">
                  <span className="exp-label">Davon Beherbergungssteuer ({b.cityTaxRate || 4} %):</span>
                  <span className="exp-val text-muted">
                    {Number(b.cityTaxGross).toFixed(2)} € (Netto: {Number(b.cityTaxNet || (b.cityTaxGross / 1.07)).toFixed(2)} €)
                  </span>
                </div>
              )}

              <div className="exp-field-row">
                <span className="exp-label">Zahlungsstatus:</span>
                <span className="exp-val">
                  {isInquiry ? (
                    <span className="badge-pending-inline" style={{ color: '#6d28d9' }}>✨ Offene Anfrage (noch keine Rechnung)</span>
                  ) : isCancelled ? (
                    <span className="badge-cancelled-inline">✕ Storniert</span>
                  ) : isPendingPayment ? (
                    <span className="badge-pending-inline">⏳ Offen (nicht bezahlt)</span>
                  ) : (
                    <span className="badge-paid-inline">✓ Bezahlt ({b.payment?.methodLabel || 'Online-Zahlung'})</span>
                  )}
                </span>
              </div>

              {b.payment?.transactionId && (
                <div className="exp-field-row">
                  <span className="exp-label">Transaktion:</span>
                  <span className="exp-val font-mono text-muted text-xs">{b.payment.transactionId}</span>
                </div>
              )}

              {/* Quick Pay Buttons if pending */}
              {isPendingPayment && (
                <div className="exp-quick-pay-actions">
                  <span className="exp-quick-pay-title">Zahlungseingang erfassen:</span>
                  <div className="exp-quick-pay-btns">
                    <button type="button" className="btn-mark-paid" onClick={() => handleMarkBookingPaid(b.id, 'bar')}>
                      ✓ Bar bezahlt
                    </button>
                    <button type="button" className="btn-mark-paid" onClick={() => handleMarkBookingPaid(b.id, 'ec')}>
                      ✓ EC-Karte
                    </button>
                    <button type="button" className="btn-mark-paid" onClick={() => handleMarkBookingPaid(b.id, 'ueberweisung')}>
                      ✓ Überweisung
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Column 2: Zimmer & Reisende (mit Zimmerzuteilung & Check-in Checkboxen) */}
          <div className="exp-card-col exp-rooms-col">
            <div className="exp-subhead">
              <DoorOpen size={16} />
              <h4>Gebuchte Zimmer & Reisende</h4>
              <span className="exp-subtitle-pill">
                {assignedSlots.length} {assignedSlots.length === 1 ? 'Zimmer' : 'Zimmer'} · Erst alle Zimmer befüllen, dann doppelt
              </span>
            </div>

            <div className="exp-rooms-list">
              {assignedSlots.map((slot) => {
                const checkedIn = isRoomCheckedIn(b, slot.roomNumber, slot.slotIndex);
                const checkedOut = isRoomCheckedOut(b, slot.roomNumber, slot.slotIndex);

                return (
                  <div key={slot.slotIndex} className={`exp-room-card ${checkedOut ? 'room-checked-out' : checkedIn ? 'room-checked-in' : ''}`}>
                    {/* Room Header */}
                    <div className="exp-room-top">
                      <div className="exp-room-title-cluster">
                        <span className={`exp-room-badge ${slot.accessible ? 'badge-accessible' : ''}`}>
                          {slot.roomNumber ? `Zimmer ${slot.roomNumber}` : 'Zimmer unzugewiesen'}
                          {slot.accessible ? ' (♿ Barrierefrei)' : ''}
                        </span>
                        <span className="exp-room-type-text">
                          {slot.typeId === 'einzelzimmer' ? 'Einzelzimmer (1 Person)' : 'Doppelzimmer (max. 2 Personen)'}
                        </span>
                      </div>

                      {/* Discrete Checkboxen: Eingecheckt / Ausgecheckt */}
                      <div className="exp-room-check-cluster">
                        <label 
                          className={`exp-discrete-checkbox ${checkedIn ? 'checked-in' : ''}`}
                          title="Häkchen setzen wenn der Gast anwesend / eingecheckt ist"
                        >
                          <input 
                            type="checkbox" 
                            checked={checkedIn} 
                            onChange={() => handleToggleRoomStatus(b.id, slot.roomNumber, slot.slotIndex, 'checkedIn')} 
                          />
                          <span className="exp-checkbox-box">
                            {checkedIn && <Check size={12} strokeWidth={3} />}
                          </span>
                          <span className="exp-checkbox-text">Anwesend</span>
                        </label>

                        <label 
                          className={`exp-discrete-checkbox ${checkedOut ? 'checked-out' : ''}`}
                          title="Häkchen setzen wenn der Gast abgereist / ausgecheckt ist"
                        >
                          <input 
                            type="checkbox" 
                            checked={checkedOut} 
                            onChange={() => handleToggleRoomStatus(b.id, slot.roomNumber, slot.slotIndex, 'checkedOut')} 
                          />
                          <span className="exp-checkbox-box">
                            {checkedOut && <Check size={12} strokeWidth={3} />}
                          </span>
                          <span className="exp-checkbox-text">Ausgecheckt</span>
                        </label>
                      </div>
                    </div>

                    {/* Room Reassign Select */}
                    {!isInquiry && (() => {
                      const stayCheckin = slot.checkin || getBookingCheckin(b);
                      const stayCheckout = slot.checkout || getBookingCheckout(b);
                      const occupiedOtherBookings = bookingStore.getOccupiedRoomNumbers(stayCheckin, stayCheckout, b.id);
                      const otherSlotsRooms = assignedSlots
                        .filter(s => s.slotIndex !== slot.slotIndex && s.roomNumber)
                        .map(s => Number(s.roomNumber));
                      const allOccupiedNumbers = new Set([...occupiedOtherBookings, ...otherSlotsRooms]);

                      return (
                        <div className="exp-room-reassign-bar">
                          <label htmlFor={`reassign-select-${b.id}-${slot.slotIndex}`}>Zimmernummer ändern:</label>
                          <select 
                            id={`reassign-select-${b.id}-${slot.slotIndex}`}
                            value={slot.roomNumber || ''} 
                            onChange={(e) => handleUpdateBookingRoomNumber(b.id, slot.slotIndex, e.target.value)}
                            className="exp-reassign-select"
                          >
                            <option value="" disabled>Zimmer auswählen...</option>
                            {ROOM_DEFINITIONS.map(def => {
                              const isCurrent = Number(slot.roomNumber) === def.number;
                              const isOccupied = allOccupiedNumbers.has(def.number) && !isCurrent;
                              return (
                                <option key={def.number} value={def.number} disabled={isOccupied}>
                                  Zimmer {def.number} – {def.typeLabel} {def.accessible ? '(♿ Barrierefrei)' : ''} {isCurrent ? '✓ (Aktuell zugewiesen)' : isOccupied ? '✕ (Bereits belegt)' : '(Frei)'}
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      );
                    })()}

                    {/* Assigned Travelers for this specific room */}
                    <div className="exp-assigned-travelers">
                      <div className="exp-travelers-header">
                        <Users size={13} />
                        <span>Zugeordnete Gäste für dieses Zimmer ({slot.guests.length}/{slot.maxCap}):</span>
                      </div>

                      <div className="exp-travelers-list">
                        {slot.guests.length === 0 ? (
                          <span className="text-muted text-xs">Kein Name hinterlegt</span>
                        ) : (
                          slot.guests.map((g, gIdx) => {
                            const canSwitch = assignedSlots.length > 1;

                            return (
                              <div key={gIdx} className={`exp-traveler-row ${g.isMain ? 'is-main-guest' : ''}`}>
                                <div className="exp-traveler-info">
                                  <User size={13} className="pill-user-icon" />
                                  <span className="pill-traveler-name">{g.name}</span>
                                  <span className="pill-traveler-role">
                                    {g.isMain ? 'Hauptbucher' : `Reisender ${gIdx + 1}`}
                                  </span>
                                </div>

                                {canSwitch && (
                                  <div className="exp-traveler-switch-wrap">
                                    <ArrowLeftRight size={12} className="switch-icon" />
                                    <select
                                      className="exp-traveler-switch-select"
                                      defaultValue=""
                                      onChange={(e) => {
                                        handleGuestRoomAction(b.id, slot.slotIndex, g.name, e.target.value);
                                        e.target.value = '';
                                      }}
                                      title="Person mit anderem Zimmer tauschen oder verschieben"
                                    >
                                      <option value="" disabled>Zimmer wechseln / tauschen...</option>
                                      {assignedSlots.filter(otherSlot => otherSlot.slotIndex !== slot.slotIndex).map(otherSlot => {
                                        const roomLabel = otherSlot.roomNumber 
                                          ? `Zimmer ${otherSlot.roomNumber}` 
                                          : `Zimmer (${otherSlot.name})`;
                                        const hasCapacity = otherSlot.guests.length < otherSlot.maxCap;

                                        return (
                                          <React.Fragment key={otherSlot.slotIndex}>
                                            {hasCapacity && (
                                              <option value={`move:${otherSlot.slotIndex}`}>
                                                ➜ In {roomLabel} verschieben (Freier Platz)
                                              </option>
                                            )}
                                            {otherSlot.guests.map((og, ogIdx) => (
                                              <option key={ogIdx} value={`swap:${otherSlot.slotIndex}:${og.name}`}>
                                                ⇄ Tauschen mit {og.name} ({roomLabel})
                                              </option>
                                            ))}
                                          </React.Fragment>
                                        );
                                      })}
                                    </select>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Bottom Actions Bar */}
        <div className="exp-bottom-actions-bar">
          <div className="exp-actions-left">
            {!isOpenHold && !isInquiry && (
              <>
                <button 
                  type="button"
                  className="btn-admin-primary" 
                  onClick={() => downloadInvoicePDF(b)}
                  title="PDF-Rechnung herunterladen"
                >
                  <Download size={15} /> PDF-Rechnung
                </button>

                <button
                  type="button"
                  className="btn-admin-secondary"
                  onClick={() => handleOpenEditBooking(b)}
                  title="Buchung, Rechnungsanschrift, Zimmer oder Preis nachträglich bearbeiten"
                >
                  <Edit3 size={15} /> Bearbeiten
                </button>

                {b.guest?.email && (
                  <button 
                    className="btn-admin-secondary" 
                    onClick={() => handleResendInvoice(b)}
                    disabled={isResendingInvoice}
                    title={`Rechnung erneut an ${b.guest.email} senden`}
                  >
                    {isResendingInvoice ? <RefreshCw size={15} className="spin-icon" /> : <Mail size={15} />}
                    Rechnung erneut senden
                  </button>
                )}
              </>
            )}

            {isInquiry && (
              <>
                <button
                  type="button"
                  className="btn-admin-primary"
                  onClick={() => handleOpenManualFromInquiry(b)}
                  title="Aus dieser Anfrage eine verbindliche Buchung mit Preis & PDF-Rechnung erstellen"
                >
                  <FileText size={15} /> Buchung & Rechnung erstellen
                </button>
                {b.guest?.email && (
                  <a 
                    href={`mailto:${b.guest.email}?subject=Angebot%20f%C3%BCr%20Ihre%20Buchungsanfrage%20${b.bookingNumber}%20-%20Hostel%20Neustadt`}
                    className="btn-admin-secondary"
                    style={{ textDecoration: 'none' }}
                  >
                    <Mail size={15} /> Angebot per E-Mail senden
                  </a>
                )}
                {b.guest?.phone && (
                  <a 
                    href={`tel:${b.guest.phone}`}
                    className="btn-admin-secondary"
                    style={{ textDecoration: 'none' }}
                  >
                    <PhoneCall size={15} /> Jetzt anrufen ({b.guest.phone})
                  </a>
                )}
              </>
            )}

            {b.status === 'confirmed' && (
              <button 
                className="btn-admin-secondary btn-cancel-booking" 
                onClick={() => handleCancelBooking(b.id)}
                disabled={isCancellingBooking}
                title="Buchung stornieren (Zimmer sofort freigeben & Mollie-Erstattung)"
              >
                <XCircle size={15} /> {isCancellingBooking ? 'Storniere...' : 'Buchung stornieren'}
              </button>
            )}
          </div>

          <div className="exp-actions-right">
            <button 
              className="btn-admin-danger" 
              onClick={() => handleDeleteBooking(b.id)}
              title={b.status === 'open' ? 'Hold abbrechen & Zimmer freigeben' : 'Buchung endgültig löschen'}
            >
              <Trash2 size={15} /> {b.status === 'open' ? 'Hold abbrechen' : 'Löschen'}
            </button>
            
            <button 
              className="btn-admin-ghost"
              onClick={() => setExpandedBookingId(null)}
              title="Details einklappen"
            >
              <ChevronUp size={15} /> Zuklappen
            </button>
          </div>
        </div>
      </div>
    );
  };

  // --- Handlers: Manual Bookings (Admin Hub) ---
  const handleOpenManualBooking = (initialDate = null, initialRoomNumber = null) => {
    setCreatedManualBooking(null);
    const today = new Date();
    const checkinDate = initialDate ? new Date(initialDate) : today;
    const checkoutDate = new Date(checkinDate);
    checkoutDate.setDate(checkoutDate.getDate() + 1);

    const checkinStr = checkinDate.toISOString().split('T')[0];
    const checkoutStr = checkoutDate.toISOString().split('T')[0];

    const initialDef = initialRoomNumber 
      ? ROOM_DEFINITIONS.find(def => def.number === Number(initialRoomNumber))
      : null;

    const countEZ = initialDef ? (initialDef.typeId === 'einzelzimmer' ? 1 : 0) : 1;
    const countDZ = initialDef ? (initialDef.typeId === 'doppelzimmer' ? 1 : 0) : 0;

    const calcRoom = bookingStore.calculateRoomPrice(initialDef?.typeId || 'einzelzimmer', checkinStr, checkoutStr);
    const initTotals = calculateBookingTotals(calcRoom.total || 0, settings.cityTaxRate ?? 4, settings.taxRate ?? 7);

    setManualBooking({
      firstName: '',
      lastName: '',
      company: '',
      addressExtra: '',
      phone: '',
      email: '',
      street: '',
      zip: '',
      city: '',
      country: '',
      referenceLabel: 'Ihre Referenz',
      referenceValue: '',
      notes: '',
      checkin: checkinStr,
      checkout: checkoutStr,
      countEZ,
      countDZ,
      guestsCount: countEZ * 1 + countDZ * 2,
      roomNumber: initialRoomNumber ? String(initialRoomNumber) : '',
      paymentStatus: 'paid',
      paymentMethod: 'bar',
      customPrice: initTotals.totalPrice,
      includeCityTax: true
    });
    setShowManualBookingModal(true);
  };

  const handleOpenManualFromInquiry = (inquiry) => {
    if (!inquiry) return;
    setCreatedManualBooking(null);
    const checkinStr = inquiry.checkin || new Date().toISOString().split('T')[0];
    const checkoutStr = inquiry.checkout || checkinStr;
    const countEZ = (inquiry.rooms || []).filter(r => r.typeId === 'einzelzimmer').reduce((sum, r) => sum + (r.count || 1), 0);
    const countDZ = (inquiry.rooms || []).filter(r => r.typeId === 'doppelzimmer').reduce((sum, r) => sum + (r.count || 1), 0);
    const totalGuests = Math.max(
      1,
      (inquiry.rooms || []).reduce((sum, r) => sum + ((r.guests || (r.typeId === 'doppelzimmer' ? 2 : 1)) * (r.count || 1)), 0)
    );

    let sum = 0;
    if (countEZ > 0) {
      sum += (bookingStore.calculateRoomPrice('einzelzimmer', checkinStr, checkoutStr).total || 0) * countEZ;
    }
    if (countDZ > 0) {
      sum += (bookingStore.calculateRoomPrice('doppelzimmer', checkinStr, checkoutStr).total || 0) * countDZ;
    }
    const initTotals = calculateBookingTotals(sum, settings.cityTaxRate ?? 4, settings.taxRate ?? 7);

    setManualBooking({
      firstName: inquiry.guest?.firstName || '',
      lastName: inquiry.guest?.lastName || '',
      company: inquiry.guest?.company || '',
      addressExtra: inquiry.guest?.addressExtra || '',
      phone: inquiry.guest?.phone || '',
      email: inquiry.guest?.email || '',
      street: inquiry.guest?.street || '',
      zip: inquiry.guest?.zip || '',
      city: inquiry.guest?.city || '',
      country: inquiry.guest?.country || '',
      referenceLabel: inquiry.referenceLabel || 'Ihre Referenz',
      referenceValue: inquiry.referenceValue || '',
      notes: inquiry.guest?.notes || `Aus Anfrage ${inquiry.bookingNumber}`,
      checkin: checkinStr,
      checkout: checkoutStr,
      countEZ,
      countDZ,
      guestsCount: totalGuests,
      roomNumber: '',
      paymentStatus: 'pending',
      paymentMethod: 'pending',
      customPrice: initTotals.totalPrice,
      includeCityTax: true
    });
    setShowManualBookingModal(true);
  };

  const updateManualSuggestedPrice = (checkin, checkout, countEZ, countDZ, includeTaxOverride = null) => {
    if (!checkin || !checkout) return;
    let sum = 0;
    if (countEZ > 0) {
      const calcEZ = bookingStore.calculateRoomPrice('einzelzimmer', checkin, checkout);
      sum += (calcEZ.total || 0) * countEZ;
    }
    if (countDZ > 0) {
      const calcDZ = bookingStore.calculateRoomPrice('doppelzimmer', checkin, checkout);
      sum += (calcDZ.total || 0) * countDZ;
    }
    const useCityTax = includeTaxOverride !== null ? includeTaxOverride : (manualBooking.includeCityTax !== false);
    const cityTaxRate = useCityTax ? (settings.cityTaxRate ?? 4) : 0;
    const totals = calculateBookingTotals(sum, cityTaxRate, settings.taxRate ?? 7);
    setManualBooking(prev => ({ ...prev, customPrice: totals.totalPrice }));
  };

  const handleSaveManualBooking = (e) => {
    e.preventDefault();
    if (!manualBooking.firstName || !manualBooking.lastName) {
      alert('Bitte geben Sie mindestens Vor- und Nachname des Gastes ein.');
      return;
    }
    if (!manualBooking.checkin || !manualBooking.checkout) {
      alert('Bitte geben Sie Anreise- und Abreisedatum ein.');
      return;
    }
    if (manualBooking.checkout <= manualBooking.checkin) {
      alert('Das Abreisedatum muss nach dem Anreisedatum liegen.');
      return;
    }
    const countEZ = Number(manualBooking.countEZ) || 0;
    const countDZ = Number(manualBooking.countDZ) || 0;
    if (countEZ === 0 && countDZ === 0 && !manualBooking.roomNumber) {
      alert('Bitte wählen Sie mindestens 1 Zimmer (Einzel- oder Doppelzimmer) aus.');
      return;
    }

    try {
      const roomsToBook = [];
      const chosenRoomDef = manualBooking.roomNumber
        ? ROOM_DEFINITIONS.find(def => def.number === Number(manualBooking.roomNumber))
        : null;

      if (chosenRoomDef) {
        const defaultGuests = chosenRoomDef.typeId === 'doppelzimmer' ? 2 : 1;
        roomsToBook.push({
          typeId: chosenRoomDef.typeId,
          count: 1,
          guests: Math.max(1, Number(manualBooking.guestsCount) || defaultGuests),
          roomNumber: chosenRoomDef.number,
          accessible: chosenRoomDef.accessible,
          name: chosenRoomDef.typeLabel
        });
      } else {
        const defaultTotalGuests = countEZ * 1 + countDZ * 2;
        const totalGuests = Math.max(1, Number(manualBooking.guestsCount) || defaultTotalGuests);
        const slots = [];
        for (let i = 0; i < countEZ; i++) slots.push({ typeId: 'einzelzimmer', guests: 0 });
        for (let i = 0; i < countDZ; i++) slots.push({ typeId: 'doppelzimmer', guests: 0 });

        let remaining = totalGuests;
        for (let i = 0; i < slots.length && remaining > 0; i++) {
          slots[i].guests += 1;
          remaining -= 1;
        }
        for (let i = 0; i < slots.length && remaining > 0; i++) {
          if (slots[i].typeId === 'doppelzimmer' && slots[i].guests < 2) {
            slots[i].guests += 1;
            remaining -= 1;
          }
        }
        if (remaining > 0 && slots.length > 0) {
          slots[slots.length - 1].guests += remaining;
        }
        slots.forEach(s => {
          roomsToBook.push({ typeId: s.typeId, count: 1, guests: Math.max(1, s.guests) });
        });
      }

      const newB = bookingStore.createManualBooking({
        checkin: manualBooking.checkin,
        checkout: manualBooking.checkout,
        rooms: roomsToBook,
        guest: {
          firstName: manualBooking.firstName,
          lastName: manualBooking.lastName,
          company: manualBooking.company,
          addressExtra: manualBooking.addressExtra,
          phone: manualBooking.phone,
          email: manualBooking.email,
          street: manualBooking.street,
          zip: manualBooking.zip,
          city: manualBooking.city,
          country: manualBooking.country,
          notes: manualBooking.notes
        },
        paymentStatus: manualBooking.paymentStatus,
        paymentMethod: manualBooking.paymentMethod,
        customPrice: manualBooking.customPrice !== '' ? Number(manualBooking.customPrice) : null,
        includeCityTax: manualBooking.includeCityTax !== false,
        referenceLabel: manualBooking.referenceLabel,
        referenceValue: manualBooking.referenceValue
      });

      loadData();
      setStatusFilter('all');
      setExpandedBookingId(newB.id);
      setCreatedManualBooking(newB);
      triggerSaveNotification(`Buchung ${newB.bookingNumber} & Rechnung ${newB.invoiceNumber} angelegt!`);
    } catch (err) {
      alert(err.message || 'Fehler beim Anlegen der Buchung');
    }
  };

  // --- Handlers: Retroactive Booking Edit (Admin Hub) ---
  const calculateStandardTotalForSlots = (checkin, checkout, slots, includeTax, cityTaxRateOverride = null) => {
    if (!checkin || !checkout || !Array.isArray(slots) || slots.length === 0) return 0;
    let lodgingSum = 0;
    slots.forEach(s => {
      const calc = bookingStore.calculateRoomPrice(s.typeId || 'einzelzimmer', checkin, checkout);
      lodgingSum += (calc.total || 0);
    });
    const taxRateToUse = includeTax ? (cityTaxRateOverride ?? settings.cityTaxRate ?? 4) : 0;
    const totals = calculateBookingTotals(lodgingSum, taxRateToUse, settings.taxRate ?? 7);
    return totals.totalPrice;
  };

  const handleOpenEditBooking = (booking) => {
    if (!booking) return;
    setEditedSavedBooking(null);

    const flatRooms = [];
    const srcRooms = Array.isArray(booking.rooms) && booking.rooms.length > 0
      ? booking.rooms
      : [{ typeId: 'einzelzimmer', roomNumber: booking.roomNumber || null, count: 1, guests: 1 }];

    srcRooms.forEach(r => {
      const count = Math.max(1, Number(r.count) || 1);
      const rnDef = r.roomNumber ? ROOM_DEFINITIONS.find(d => d.number === Number(r.roomNumber)) : null;
      const resolvedTypeId = rnDef?.typeId || (r.typeId === 'doppelzimmer' ? 'doppelzimmer' : 'einzelzimmer');
      for (let c = 0; c < count; c++) {
        const rNum = (c === 0 && r.roomNumber) ? r.roomNumber : (r.roomNumbers?.[c] || r.roomNumber || '');
        flatRooms.push({
          typeId: resolvedTypeId,
          roomNumber: rNum ? String(rNum) : '',
          accessible: Boolean(r.accessible || Number(rNum) === 2),
          guests: Math.max(1, Number(r.guests) || (resolvedTypeId === 'doppelzimmer' ? 2 : 1))
        });
      }
    });

    const isPaid = !(booking.paymentStatus === 'pending' || booking.payment?.status === 'pending');
    const rawMethod = booking.payment?.method;
    const resolvedMethod = isPaid
      ? (rawMethod === 'mollie'
          ? 'online'
          : (['bar', 'ec', 'ueberweisung', 'rechnung', 'online'].includes(rawMethod) ? rawMethod : 'online'))
      : 'bar';

    const hasCityTax = Number(booking.cityTaxGross || 0) > 0;
    const bookingCityTaxRate = Number(booking.cityTaxRate || 0) > 0
      ? Number(booking.cityTaxRate)
      : (settings.cityTaxRate ?? 4);

    setEditingBooking({
      id: booking.id,
      bookingNumber: booking.bookingNumber,
      invoiceNumber: booking.invoiceNumber,
      status: booking.status,
      cityTaxRate: bookingCityTaxRate,
      checkin: booking.checkin || '',
      checkout: booking.checkout || '',
      rooms: flatRooms,
      firstName: booking.guest?.firstName || '',
      lastName: booking.guest?.lastName || '',
      company: booking.guest?.company || '',
      addressExtra: booking.guest?.addressExtra || '',
      phone: booking.guest?.phone || '',
      email: booking.guest?.email || '',
      street: booking.guest?.street || '',
      zip: booking.guest?.zip || '',
      city: booking.guest?.city || '',
      country: booking.guest?.country || '',
      referenceLabel: booking.referenceLabel || 'Ihre Referenz',
      referenceValue: booking.referenceValue || '',
      notes: booking.guest?.notes || '',
      paymentStatus: isPaid ? 'paid' : 'pending',
      paymentMethod: resolvedMethod,
      totalPrice: Number(booking.totalPrice || 0).toFixed(2),
      includeCityTax: hasCityTax
    });
  };

  const handleSaveEditedBooking = (e) => {
    e.preventDefault();
    if (!editingBooking) return;
    if (!editingBooking.firstName?.trim() || !editingBooking.lastName?.trim()) {
      alert('Bitte geben Sie mindestens Vor- und Nachname des Gastes ein.');
      return;
    }
    if (!editingBooking.checkin || !editingBooking.checkout) {
      alert('Bitte geben Sie Anreise- und Abreisedatum ein.');
      return;
    }
    if (editingBooking.checkout <= editingBooking.checkin) {
      alert('Das Abreisedatum muss nach dem Anreisedatum liegen.');
      return;
    }
    if (!editingBooking.rooms || editingBooking.rooms.length === 0) {
      alert('Bitte wählen Sie mindestens 1 Zimmer aus.');
      return;
    }

    try {
      const updated = bookingStore.updateBookingDetails(editingBooking.id, {
        checkin: editingBooking.checkin,
        checkout: editingBooking.checkout,
        rooms: editingBooking.rooms.map(r => ({
          typeId: r.typeId,
          roomNumber: r.roomNumber ? Number(r.roomNumber) : null,
          accessible: Boolean(r.accessible),
          guests: Math.max(1, Number(r.guests) || 1)
        })),
        guest: {
          firstName: editingBooking.firstName,
          lastName: editingBooking.lastName,
          company: editingBooking.company,
          addressExtra: editingBooking.addressExtra,
          phone: editingBooking.phone,
          email: editingBooking.email,
          street: editingBooking.street,
          zip: editingBooking.zip,
          city: editingBooking.city,
          country: editingBooking.country,
          notes: editingBooking.notes
        },
        paymentStatus: editingBooking.paymentStatus,
        paymentMethod: editingBooking.paymentMethod,
        totalPrice: editingBooking.totalPrice !== '' ? Number(editingBooking.totalPrice) : 0,
        includeCityTax: Boolean(editingBooking.includeCityTax),
        referenceLabel: editingBooking.referenceLabel,
        referenceValue: editingBooking.referenceValue
      });

      loadData();
      if (selectedBooking && (selectedBooking.id === updated.id || selectedBooking.bookingNumber === updated.bookingNumber)) {
        setSelectedBooking(updated);
      }
      setExpandedBookingId(updated.id);
      setEditedSavedBooking(updated);
      triggerSaveNotification(`Buchung ${updated.bookingNumber} aktualisiert – PDF-Rechnung passt sich automatisch an!`);
    } catch (err) {
      alert(err.message || 'Fehler beim Speichern der Änderungen');
    }
  };

  // --- Handlers: Weekly Calendar Navigation ---
  const handlePrevWeek = () => {
    setCurrentWeekMonday(prev => {
      const d = new Date(prev);
      d.setDate(d.getDate() - 7);
      return d;
    });
  };

  const handleNextWeek = () => {
    setCurrentWeekMonday(prev => {
      const d = new Date(prev);
      d.setDate(d.getDate() + 7);
      return d;
    });
  };

  const handleCurrentWeek = () => {
    setCurrentWeekMonday(getMonday(new Date()));
    setJumpDateInput('');
  };

  const handleJumpToDate = (dStr) => {
    if (!dStr) return;
    setJumpDateInput(dStr);
    setCurrentWeekMonday(getMonday(new Date(dStr)));
  };

  // Today's Date String (YYYY-MM-DD)
  const todayStr = useMemo(() => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }, []);

  const formatDateDE = (dStr) => {
    if (!dStr) return '';
    const parts = dStr.split('-');
    if (parts.length === 3) {
      return `${parts[2]}.${parts[1]}.${parts[0]}`;
    }
    return dStr;
  };

  const getBookingCheckin = (b) => {
    if (b.checkin) return b.checkin;
    if (b.rooms && b.rooms.length > 0) {
      const dates = b.rooms.map(r => r.checkin).filter(Boolean);
      if (dates.length > 0) return dates.sort()[0];
    }
    return '';
  };

  const getBookingCheckout = (b) => {
    if (b.checkout) return b.checkout;
    if (b.rooms && b.rooms.length > 0) {
      const dates = b.rooms.map(r => r.checkout).filter(Boolean);
      if (dates.length > 0) return dates.sort().reverse()[0];
    }
    return '';
  };

  // Filtered Bookings for Unified Table & Reception View
  const filteredBookings = useMemo(() => {
    return bookings.filter(b => {
      const isCancelled = b.status === 'cancelled';
      const isOpenHold = b.status === 'open';
      const isInquiry = b.status === 'inquiry';
      const cIn = getBookingCheckin(b);
      const cOut = getBookingCheckout(b);

      if (statusFilter === 'upcoming') {
        if (isCancelled || isOpenHold || isInquiry) return false;
        if (cOut < todayStr) return false;
      } else if (statusFilter === 'today_checkin') {
        if (isCancelled || isOpenHold || isInquiry) return false;
        if (cIn !== todayStr) return false;
      } else if (statusFilter === 'today_inhouse') {
        if (isCancelled || isOpenHold || isInquiry) return false;
        if (!(cIn <= todayStr && cOut > todayStr)) return false;
      } else if (statusFilter === 'today_checkout') {
        if (isCancelled || isOpenHold || isInquiry) return false;
        if (cOut !== todayStr) return false;
      } else if (statusFilter === 'open') {
        if (!isOpenHold) return false;
      } else if (statusFilter === 'inquiry') {
        if (!isInquiry) return false;
      } else if (statusFilter === 'cancelled') {
        if (!isCancelled) return false;
      }
      // 'all': shows all

      // Search term filter (Phone, Name, Company, Email, Booking #, Notes, Co-Travelers, Room Numbers)
      if (searchTerm) {
        const term = searchTerm.toLowerCase().trim();
        const cleanTerm = term.replace(/[\s\-\/\(\)]/g, '');
        const guestName = `${b.guest?.firstName || ''} ${b.guest?.lastName || ''}`.toLowerCase();
        const guestPhone = (b.guest?.phone || '').toLowerCase().replace(/[\s\-\/\(\)]/g, '');
        const guestEmail = (b.guest?.email || '').toLowerCase();
        const company = (b.guest?.company || '').toLowerCase();
        const bookNum = (b.bookingNumber || '').toLowerCase();
        const invNum = (b.invoiceNumber || '').toLowerCase();
        const notes = (b.guest?.notes || '').toLowerCase();

        // Search across all co-travelers / additional guests
        const coTravelers = [
          ...(Array.isArray(b.guest?.allGuests) ? b.guest.allGuests.map(g => `${g.firstName || ''} ${g.lastName || ''} ${g.fullName || ''}`) : []),
          ...(Array.isArray(b.guest?.additionalGuests) ? b.guest.additionalGuests.map(g => typeof g === 'string' ? g : `${g.firstName || ''} ${g.lastName || ''}`) : []),
          ...(Array.isArray(b.customGuestAssignments) ? b.customGuestAssignments.flat() : [])
        ].join(' ').toLowerCase();

        // Search across assigned rooms
        const roomNumbers = [
          b.roomNumber,
          ...(Array.isArray(b.roomNumbers) ? b.roomNumbers : []),
          ...(Array.isArray(b.rooms) ? b.rooms.flatMap(r => [r.roomNumber, ...(Array.isArray(r.roomNumbers) ? r.roomNumbers : [])]) : [])
        ].filter(Boolean);
        const roomTerms = roomNumbers.map(n => `zimmer ${n} zimmer${n} ${n}`).join(' ').toLowerCase();

        const matches = (
          guestName.includes(term) ||
          coTravelers.includes(term) ||
          roomTerms.includes(term) ||
          guestPhone.includes(cleanTerm) ||
          guestEmail.includes(term) ||
          company.includes(term) ||
          bookNum.includes(term) ||
          invNum.includes(term) ||
          notes.includes(term)
        );
        if (!matches) return false;
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'checkin_asc') {
        const cInA = getBookingCheckin(a) || '9999-12-31';
        const cInB = getBookingCheckin(b) || '9999-12-31';
        if (cInA !== cInB) return cInA.localeCompare(cInB);
        const cOutA = getBookingCheckout(a) || '9999-12-31';
        const cOutB = getBookingCheckout(b) || '9999-12-31';
        if (cOutA !== cOutB) return cOutA.localeCompare(cOutB);
      } else if (sortBy === 'checkin_desc') {
        const cInA = getBookingCheckin(a) || '';
        const cInB = getBookingCheckin(b) || '';
        if (cInA !== cInB) return cInB.localeCompare(cInA);
        const cOutA = getBookingCheckout(a) || '';
        const cOutB = getBookingCheckout(b) || '';
        if (cOutA !== cOutB) return cOutB.localeCompare(cOutA);
      } else if (sortBy === 'checkout_asc') {
        const cOutA = getBookingCheckout(a) || '9999-12-31';
        const cOutB = getBookingCheckout(b) || '9999-12-31';
        if (cOutA !== cOutB) return cOutA.localeCompare(cOutB);
        const cInA = getBookingCheckin(a) || '9999-12-31';
        const cInB = getBookingCheckin(b) || '9999-12-31';
        if (cInA !== cInB) return cInA.localeCompare(cInB);
      } else if (sortBy === 'created_desc') {
        const createdA = a.createdAt || getBookingCheckin(a) || '';
        const createdB = b.createdAt || getBookingCheckin(b) || '';
        return createdB.localeCompare(createdA);
      }

      // Default: Prioritize active holds and new inquiries at the top so they are noticed immediately
      if (a.status === 'inquiry' && b.status !== 'inquiry') return -1;
      if (b.status === 'inquiry' && a.status !== 'inquiry') return 1;
      if (a.status === 'open' && b.status !== 'open') return -1;
      if (b.status === 'open' && a.status !== 'open') return 1;
      const createdA = a.createdAt || getBookingCheckin(a) || '';
      const createdB = b.createdAt || getBookingCheckin(b) || '';
      return createdB.localeCompare(createdA);
    });
  }, [bookings, statusFilter, searchTerm, sortBy, todayStr]);

  // Statistics calculation
  const stats = useMemo(() => {
    const confirmed = bookings.filter(b => b.status === 'confirmed');
    const openHolds = bookings.filter(b => b.status === 'open');
    const inquiries = bookings.filter(b => b.status === 'inquiry');
    const cancelled = bookings.filter(b => b.status === 'cancelled');
    const totalRevenue = confirmed.reduce((sum, b) => sum + (b.totalPrice || 0), 0);
    const totalNights = confirmed.reduce((sum, b) => sum + (b.nights || 1), 0);
    const totalGuests = confirmed.reduce((sum, b) => {
      const roomGuests = (b.rooms || []).reduce((rSum, r) => rSum + (r.guests || 1), 0);
      return sum + roomGuests;
    }, 0);

    return {
      revenue: totalRevenue,
      activeBookingsCount: confirmed.length,
      openCount: openHolds.length,
      inquiryCount: inquiries.length,
      cancelledCount: cancelled.length,
      totalNights,
      totalGuests
    };
  }, [bookings]);

  // Reception Desk Counts (Badge numbers)
  const deskCounts = useMemo(() => {
    const confirmed = bookings.filter(b => b.status === 'confirmed');
    const todayCheckin = confirmed.filter(b => getBookingCheckin(b) === todayStr).length;
    const todayInHouse = confirmed.filter(b => {
      const cin = getBookingCheckin(b);
      const cout = getBookingCheckout(b);
      return cin <= todayStr && cout > todayStr;
    }).length;
    const todayCheckout = confirmed.filter(b => getBookingCheckout(b) === todayStr).length;
    const upcoming = confirmed.filter(b => getBookingCheckout(b) >= todayStr).length;
    const openHolds = bookings.filter(b => b.status === 'open').length;
    const inquiries = bookings.filter(b => b.status === 'inquiry').length;
    const cancelled = bookings.filter(b => b.status === 'cancelled').length;
    return {
      todayCheckin,
      todayInHouse,
      todayCheckout,
      upcoming,
      openHolds,
      inquiries,
      cancelled,
      all: bookings.length
    };
  }, [bookings, todayStr]);

  // Guests Checking In / Out Today for Quick KPI Cards
  const todayCheckinGuests = useMemo(() => {
    return bookings.filter(b => b.status === 'confirmed' && getBookingCheckin(b) === todayStr);
  }, [bookings, todayStr]);

  const todayCheckoutGuests = useMemo(() => {
    return bookings.filter(b => b.status === 'confirmed' && getBookingCheckout(b) === todayStr);
  }, [bookings, todayStr]);


  // Live availability in Manual Booking Modal
  const manualModalAvailability = useMemo(() => {
    if (!manualBooking.checkin || !manualBooking.checkout) return null;
    return bookingStore.getAvailableRooms(manualBooking.checkin, manualBooking.checkout);
  }, [manualBooking.checkin, manualBooking.checkout, bookings]);

  const manualOccupiedRooms = useMemo(() => {
    if (!manualBooking.checkin || !manualBooking.checkout) return [];
    return bookingStore.getOccupiedRoomNumbers(manualBooking.checkin, manualBooking.checkout);
  }, [manualBooking.checkin, manualBooking.checkout, bookings]);

  // Live availability in Booking Edit Modal (excludes the booking being edited)
  const editModalAvailability = useMemo(() => {
    if (!editingBooking?.checkin || !editingBooking?.checkout) return null;
    return bookingStore.getAvailableRooms(editingBooking.checkin, editingBooking.checkout, {
      excludeBookingId: editingBooking.id
    });
  }, [editingBooking?.id, editingBooking?.checkin, editingBooking?.checkout, bookings]);

  const editOccupiedRooms = useMemo(() => {
    if (!editingBooking?.checkin || !editingBooking?.checkout) return [];
    return bookingStore.getOccupiedRoomNumbers(editingBooking.checkin, editingBooking.checkout, editingBooking.id);
  }, [editingBooking?.id, editingBooking?.checkin, editingBooking?.checkout, bookings]);

  // 7 Days of the currently selected week (Monday to Sunday)
  const currentWeekDays = useMemo(() => {
    const days = [];
    const monday = new Date(currentWeekMonday);
    const totalEZ = inventory.einzelzimmer || 10;
    const totalDZ = inventory.doppelzimmer || 8;
    const totalRooms = totalEZ + totalDZ;

    for (let i = 0; i < 7; i++) {
      const cur = new Date(monday);
      cur.setDate(cur.getDate() + i);
      const y = cur.getFullYear();
      const m = String(cur.getMonth() + 1).padStart(2, '0');
      const d = String(cur.getDate()).padStart(2, '0');
      const dateStr = `${y}-${m}-${d}`;

      const next = new Date(cur);
      next.setDate(next.getDate() + 1);
      const nextY = next.getFullYear();
      const nextM = String(next.getMonth() + 1).padStart(2, '0');
      const nextD = String(next.getDate()).padStart(2, '0');
      const nextDateStr = `${nextY}-${nextM}-${nextD}`;

      const avail = bookingStore.getAvailableRooms(dateStr, nextDateStr);
      const bookedEZ = Math.max(0, totalEZ - avail.einzelzimmer);
      const bookedDZ = Math.max(0, totalDZ - avail.doppelzimmer);
      const totalBooked = bookedEZ + bookedDZ;
      const rate = totalRooms > 0 ? Math.round((totalBooked / totalRooms) * 100) : 0;

      // Guests staying the night of dateStr
      const guestsOnDate = bookings.filter(b => {
        if (b.status === 'cancelled') return false;
        const cIn = getBookingCheckin(b);
        const cOut = getBookingCheckout(b);
        return cIn <= dateStr && cOut > dateStr;
      });

      const blocksOnDate = roomBlocks.filter(blk => blk.startDate <= dateStr && blk.endDate > dateStr);

      days.push({
        dateStr,
        dayName: cur.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }),
        weekdayName: cur.toLocaleDateString('de-DE', { weekday: 'long' }),
        formattedDate: `${d}.${m}.${y}`,
        isToday: dateStr === todayStr,
        bookedEZ,
        availEZ: avail.einzelzimmer,
        bookedDZ,
        availDZ: avail.doppelzimmer,
        rate,
        guests: guestsOnDate,
        blocks: blocksOnDate
      });
    }
    return days;
  }, [currentWeekMonday, inventory, bookings, roomBlocks, todayStr]);

  const currentWeekRangeLabel = useMemo(() => {
    if (currentWeekDays.length !== 7) return '';
    const first = currentWeekDays[0];
    const last = currentWeekDays[6];
    return `Woche: ${first.formattedDate} – ${last.formattedDate}`;
  }, [currentWeekDays]);

  // =========================================================================
  // VIEW: LOGIN SCREEN (PASSWORD PROTECTED)
  // =========================================================================
  if (!isAuthenticated) {
    if (step2FA) {
      return (
        <div className="admin-login-page">
          <div className="admin-login-box">
            <div className="login-header">
              <div className="login-badge-lock shield">
                <ShieldCheck size={26} />
              </div>
              <h2>2-Faktor-Authentifizierung</h2>
              <span className="login-subtext">
                Sicherheitscode wurde an <strong>{destinationEmail}</strong> gesendet.
              </span>
            </div>

            <form onSubmit={handleVerify2FA} className="admin-login-form">
              <div className="form-group-admin text-center">
                <label htmlFor="twoFactorCode" className="twofa-label">6-stelliger Sicherheitscode</label>
                <input 
                  id="twoFactorCode"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={twoFactorCode}
                  onChange={(e) => {
                    const val = e.target.value.replace(/\D/g, '');
                    setTwoFactorCode(val);
                    if (val.length === 6 && authError) setAuthError('');
                  }}
                  placeholder="000000"
                  className="twofa-code-input"
                  autoFocus
                  autoComplete="one-time-code"
                  required
                />
                <span className="twofa-hint">Code ist 10 Minuten gültig</span>
                {authError && <p className="auth-error-msg">{authError}</p>}
                {resendSuccess && <p className="auth-success-msg">{resendSuccess}</p>}
              </div>

              <div className="twofa-remember-row">
                <label className="twofa-checkbox-label">
                  <input 
                    type="checkbox" 
                    checked={rememberDevice} 
                    onChange={(e) => setRememberDevice(e.target.checked)} 
                  />
                  <span>Dieses Gerät dauerhaft merken (2FA nur beim ersten Mal)</span>
                </label>
              </div>

              <button 
                type="submit" 
                className="btn-admin-primary w-100" 
                disabled={isVerifying2FA || twoFactorCode.length < 6}
              >
                {isVerifying2FA ? 'Prüfe Sicherheitscode...' : 'Code bestätigen & Anmelden'}
              </button>

              <div className="twofa-resend-row">
                {resendCooldown > 0 ? (
                  <span className="text-muted text-xs">Neuen Code anfordern in {resendCooldown}s</span>
                ) : (
                  <button type="button" className="btn-link-action" onClick={handleResend2FA}>
                    <RefreshCw size={13} /> Neuen Code anfordern
                  </button>
                )}
              </div>

              <div className="login-footer">
                <button type="button" className="login-back-link btn-back-plain" onClick={handleBackToPassword}>
                  <ArrowLeft size={16} /> Zurück zur Passworteingabe
                </button>
              </div>
            </form>
          </div>
        </div>
      );
    }

    return (
      <div className="admin-login-page">
        <div className="admin-login-box">
          <div className="login-header">
            <div className="login-badge-lock">
              <Lock size={24} />
            </div>
            <h2>Hostel Neustadt</h2>
            <span className="login-subtext">Geschützter Administrationsbereich</span>
          </div>

          <form onSubmit={handleLogin} className="admin-login-form">
            <div className="form-group-admin">
              <label htmlFor="adminPassword">Administrator-Passwort</label>
              <div className="input-with-icon">
                <KeyRound size={16} className="input-icon-inner" />
                <input 
                  id="adminPassword"
                  type="password"
                  value={inputPassword}
                  onChange={(e) => setInputPassword(e.target.value)}
                  placeholder="Passwort eingeben..."
                  autoFocus
                  required
                />
              </div>
              {authError && <p className="auth-error-msg">{authError}</p>}
            </div>

            {/* Cloudflare Turnstile Bot-Schutz */}
            <div className="admin-turnstile-container my-3" style={{ minHeight: '65px', display: 'flex', justifyContent: 'center' }}>
              <div ref={turnstileContainerRef} id="cf-turnstile-admin" className="cf-turnstile"></div>
            </div>

            <button type="submit" className="btn-admin-primary w-100" disabled={isAuthenticating}>
              {isAuthenticating ? 'Prüfe Passwort...' : 'Anmelden'}
            </button>
          </form>

          <div className="login-footer">
            <Link to="/" className="login-back-link">
              <ArrowLeft size={16} /> Zurück zur Website
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // VIEW: MAIN AUTHENTICATED DASHBOARD
  // =========================================================================
  return (
    <div className="admin-page">
      {/* Top Bar */}
      <header className="admin-header">
        <div className="admin-header-container">
          <div className="admin-brand">
            <Link to="/" className="admin-back-btn" title="Zur öffentlichen Website">
              <ArrowLeft size={18} />
              <span>Website</span>
            </Link>
            <div className="admin-logo-lockup">
              <h2>Hostel Neustadt</h2>
              <span className="admin-badge">Admin Hub</span>
            </div>
          </div>

          <div className="admin-header-actions">
            <button 
              className="btn-admin-secondary btn-logout" 
              onClick={handleLogout}
              title="Vom Dashboard abmelden"
            >
              <LogOut size={16} />
              <span>Abmelden</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="admin-container">
        {/* Toast Notification */}
        <AnimatePresence>
          {saveSuccessMessage && (
            <motion.div 
              className="admin-toast"
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
            >
              <CheckCircle2 size={18} />
              <span>{saveSuccessMessage}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* 4 KPI Summary Cards */}
        <section className="admin-kpi-grid four-cards">
          {/* Card 1: Check-in heute */}
          <div 
            className="admin-kpi-card interactive"
            onClick={() => { setActiveTab('bookings'); setStatusFilter('today_checkin'); }}
            title="Klicken, um heutige Check-ins in der Tabelle anzuzeigen"
          >
            <div className="kpi-icon-box green">
              <LogIn size={22} />
            </div>
            <div className="kpi-data">
              <span className="kpi-label">Check-in heute</span>
              <h3 className="kpi-value">{deskCounts.todayCheckin}</h3>
              <div className="kpi-guests-preview">
                {todayCheckinGuests.length === 0 ? (
                  <span className="kpi-subtext">Keine Anreisen heute</span>
                ) : (
                  <div className="kpi-names-list">
                    {todayCheckinGuests.map((b, i) => (
                      <span key={b.id || i} className="kpi-name-tag">
                        {b.guest?.lastName ? `${b.guest?.firstName ? b.guest.firstName[0] + '. ' : ''}${b.guest.lastName}` : 'Gast'}
                        {(b.rooms || []).length > 0 && (
                          <small className="kpi-room-tag">
                            ({b.rooms.map(r => `${r.count || 1}x ${r.typeId === 'einzelzimmer' ? 'EZ' : 'DZ'}`).join(', ')})
                          </small>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card 2: Check-out heute */}
          <div 
            className="admin-kpi-card interactive"
            onClick={() => { setActiveTab('bookings'); setStatusFilter('today_checkout'); }}
            title="Klicken, um heutige Check-outs in der Tabelle anzuzeigen"
          >
            <div className="kpi-icon-box rose">
              <DoorOpen size={22} />
            </div>
            <div className="kpi-data">
              <span className="kpi-label">Check-out heute</span>
              <h3 className="kpi-value">{deskCounts.todayCheckout}</h3>
              <div className="kpi-guests-preview">
                {todayCheckoutGuests.length === 0 ? (
                  <span className="kpi-subtext">Keine Abreisen heute</span>
                ) : (
                  <div className="kpi-names-list">
                    {todayCheckoutGuests.map((b, i) => (
                      <span key={b.id || i} className="kpi-name-tag checkout">
                        {b.guest?.lastName ? `${b.guest?.firstName ? b.guest.firstName[0] + '. ' : ''}${b.guest.lastName}` : 'Gast'}
                        {(b.rooms || []).length > 0 && (
                          <small className="kpi-room-tag">
                            ({b.rooms.map(r => `${r.count || 1}x ${r.typeId === 'einzelzimmer' ? 'EZ' : 'DZ'}`).join(', ')})
                          </small>
                        )}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Card 3: Aktive Buchungen */}
          <div 
            className="admin-kpi-card interactive"
            onClick={() => { setActiveTab('bookings'); setStatusFilter('all'); }}
            title="Klicken, um alle Buchungen anzuzeigen"
          >
            <div className="kpi-icon-box blue">
              <CheckCircle2 size={22} />
            </div>
            <div className="kpi-data">
              <span className="kpi-label">Aktive Buchungen</span>
              <h3 className="kpi-value">{stats.activeBookingsCount}</h3>
              <span className="kpi-subtext kpi-subtext-desktop">{stats.totalGuests} Gäste · {stats.totalNights} gebuchte Nächte</span>
              <span className="kpi-subtext kpi-subtext-mobile">{stats.totalGuests} Gäste · {stats.totalNights} Nächte</span>
            </div>
          </div>

          {/* Card 4: Zimmerbestand */}
          <div 
            className="admin-kpi-card interactive"
            onClick={() => setActiveTab('rooms')}
            title="Klicken, um Zimmerkontingente & Sperrungen zu öffnen"
          >
            <div className="kpi-icon-box amber">
              <Bed size={22} />
            </div>
            <div className="kpi-data">
              <span className="kpi-label">Zimmerbestand</span>
              <h3 className="kpi-value">
                <span className="kpi-val-num">{(inventory.einzelzimmer || 10) + (inventory.doppelzimmer || 8)}</span>
                <small className="kpi-val-unit"> Zimmer</small>
              </h3>
              <span className="kpi-subtext kpi-subtext-desktop">{inventory.einzelzimmer} Einzelzimmer · {inventory.doppelzimmer} Doppelzimmer</span>
              <span className="kpi-subtext kpi-subtext-mobile">{inventory.einzelzimmer} EZ · {inventory.doppelzimmer} DZ</span>
            </div>
          </div>
        </section>

        {/* Tab Navigation (4 Tabs) */}
        <nav className="admin-nav-tabs">
          <button 
            className={`admin-tab-btn ${activeTab === 'bookings' ? 'active' : ''}`}
            onClick={() => setActiveTab('bookings')}
          >
            <Users size={18} />
            <span className="tab-label-desktop">Buchungsübersicht & Rezeption ({bookings.length})</span>
            <span className="tab-label-mobile">Buchungen ({bookings.length})</span>
          </button>

          <button 
            className={`admin-tab-btn ${activeTab === 'inventory' ? 'active' : ''}`}
            onClick={() => setActiveTab('inventory')}
          >
            <CalendarDays size={18} />
            <span className="tab-label-desktop">Wochen-Belegungskalender</span>
            <span className="tab-label-mobile">Kalender</span>
          </button>

          <button 
            className={`admin-tab-btn ${activeTab === 'pricing' ? 'active' : ''}`}
            onClick={() => setActiveTab('pricing')}
          >
            <Calendar size={18} />
            <span className="tab-label-desktop">Staffelpreise & Sonderkonditionen ({customPeriods.length})</span>
            <span className="tab-label-mobile">Preise ({customPeriods.length})</span>
          </button>

          <button 
            className={`admin-tab-btn ${activeTab === 'rooms' ? 'active' : ''}`}
            onClick={() => setActiveTab('rooms')}
          >
            <Lock size={18} />
            <span className="tab-label-desktop">Zimmer & Sperrungen ({roomBlocks.length})</span>
            <span className="tab-label-mobile">Zimmer ({roomBlocks.length})</span>
          </button>
        </nav>

        {/* =========================================================================
            TAB 1: BUCHUNGEN & REZEPTION
           ========================================================================= */}
        {activeTab === 'bookings' && (
          <section className="admin-tab-content">
            <div className="tab-header-flex">
              <div>
                <h2>Buchungsübersicht & Rezeption</h2>
                <p className="tab-subtitle">Zentrale Verwaltung aller Buchungen: Wer reist an? Wer übernachtet heute? Schnelle Suche bei Anrufen, Check-in Verwaltung, Rechnungsdruck und Stornierungen.</p>
              </div>

              <div className="tab-actions-group">
                <button 
                  className="btn-admin-primary" 
                  onClick={() => handleOpenManualBooking()}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  <Plus size={16} /> Neue Buchung anlegen
                </button>

                <div className="admin-search-wrap">
                  <Search size={16} className="search-icon" />
                  <input 
                    type="text" 
                    placeholder="Gast oder Reisenden suchen (Name, Zimmer, Telefon, Buchungsnr.)..." 
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                  {searchTerm && (
                    <button className="clear-search" onClick={() => setSearchTerm('')}>×</button>
                  )}
                </div>
              </div>
            </div>

            {/* Reception Filter & Sort Bar */}
            <div className="desk-controls-card mb-4">
              <div className="desk-controls-row">
                {/* Desktop: Clean Dropdown Filter */}
                <div className="desk-filter-dropdown-wrap">
                  <label htmlFor="admin-booking-filter" className="desk-sort-label">
                    <Filter size={14} />
                    <span>Ansicht:</span>
                  </label>
                  <select
                    id="admin-booking-filter"
                    className="desk-sort-select"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Buchungen filtern"
                  >
                    <option value="all">Alle Buchungen ({deskCounts.all})</option>
                    <option value="today_checkin">Check-in heute ({deskCounts.todayCheckin})</option>
                    <option value="today_inhouse">Aktuell im Haus ({deskCounts.todayInHouse})</option>
                    <option value="today_checkout">Abreise heute ({deskCounts.todayCheckout})</option>
                    <option value="upcoming">Anstehend ({deskCounts.upcoming})</option>
                    {deskCounts.openHolds > 0 && (
                      <option value="open">In Buchung / Hold ({deskCounts.openHolds})</option>
                    )}
                    {deskCounts.inquiries > 0 && (
                      <option value="inquiry">Langzeit-Anfragen ({deskCounts.inquiries})</option>
                    )}
                    {deskCounts.cancelled > 0 && (
                      <option value="cancelled">Storniert ({deskCounts.cancelled})</option>
                    )}
                  </select>
                  {statusFilter !== 'all' && (
                    <button
                      type="button"
                      className="desk-filter-reset"
                      onClick={() => setStatusFilter('all')}
                      title="Filter zurücksetzen"
                    >
                      Zurücksetzen
                    </button>
                  )}
                </div>

                {/* Mobile: Swipeable Filter Pills */}
                <div className="desk-filter-pills">
                  <button 
                    className={`desk-pill ${statusFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('all')}
                  >
                    <span>Alle</span>
                    <span className="desk-pill-badge">{deskCounts.all}</span>
                  </button>

                  <button 
                    className={`desk-pill ${statusFilter === 'today_checkin' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('today_checkin')}
                  >
                    <span>🛎️ Check-in heute</span>
                    <span className="desk-pill-badge badge-green">{deskCounts.todayCheckin}</span>
                  </button>

                  <button 
                    className={`desk-pill ${statusFilter === 'today_inhouse' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('today_inhouse')}
                  >
                    <span>🛏️ Aktuell im Haus</span>
                    <span className="desk-pill-badge badge-blue">{deskCounts.todayInHouse}</span>
                  </button>

                  <button 
                    className={`desk-pill ${statusFilter === 'today_checkout' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('today_checkout')}
                  >
                    <span>🚪 Abreise heute</span>
                    <span className="desk-pill-badge badge-amber">{deskCounts.todayCheckout}</span>
                  </button>

                  <button 
                    className={`desk-pill ${statusFilter === 'upcoming' ? 'active' : ''}`}
                    onClick={() => setStatusFilter('upcoming')}
                  >
                    <span>📅 Anstehend</span>
                    <span className="desk-pill-badge">{deskCounts.upcoming}</span>
                  </button>

                  {deskCounts.openHolds > 0 && (
                    <button 
                      className={`desk-pill ${statusFilter === 'open' ? 'active' : ''}`}
                      onClick={() => setStatusFilter('open')}
                      title="Aktuell im 10-Minuten-Buchungsprozess"
                      style={{ borderColor: '#f59e0b', color: '#b45309' }}
                    >
                      <span>⏳ In Buchung (Hold)</span>
                      <span className="desk-pill-badge badge-amber">{deskCounts.openHolds}</span>
                    </button>
                  )}

                  {deskCounts.inquiries > 0 && (
                    <button 
                      className={`desk-pill ${statusFilter === 'inquiry' ? 'active' : ''}`}
                      onClick={() => setStatusFilter('inquiry')}
                      title="Individuelle Langzeit-Anfragen (ab 14 Nächte)"
                      style={{ borderColor: '#8b5cf6', color: '#6d28d9' }}
                    >
                      <span>📋 Langzeit-Anfragen</span>
                      <span className="desk-pill-badge" style={{ background: '#7c3aed', color: '#ffffff' }}>{deskCounts.inquiries}</span>
                    </button>
                  )}

                  {deskCounts.cancelled > 0 && (
                    <button 
                      className={`desk-pill ${statusFilter === 'cancelled' ? 'active' : ''}`}
                      onClick={() => setStatusFilter('cancelled')}
                    >
                      <span>✕ Storniert</span>
                      <span className="desk-pill-badge">{deskCounts.cancelled}</span>
                    </button>
                  )}
                </div>

                <div className="desk-sort-control">
                  <label htmlFor="admin-booking-sort" className="desk-sort-label">
                    <ArrowUpDown size={14} />
                    <span>Sortierung:</span>
                  </label>
                  <select
                    id="admin-booking-sort"
                    className="desk-sort-select"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    aria-label="Buchungen sortieren"
                  >
                    <option value="default">Standard (Neueste / Anfragen)</option>
                    <option value="checkin_asc">Reisedatum (Nächste zuerst ↑)</option>
                    <option value="checkin_desc">Reisedatum (Späteste zuerst ↓)</option>
                    <option value="checkout_asc">Abreisedatum (Nächste zuerst ↑)</option>
                    <option value="created_desc">Eingangsdatum (Neueste zuerst)</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Bookings Table */}
            <div className="admin-card table-card">
              {filteredBookings.length === 0 ? (
                <div className="admin-empty-state">
                  <AlertCircle size={40} className="empty-icon" />
                  <h4>Keine Buchungen gefunden</h4>
                  <p>Für die ausgewählten Filterkriterien liegen derzeit keine Buchungsdaten vor.</p>
                </div>
              ) : (
                <>
                  {/* Desktop Table View (>= 768px) */}
                  <div className="table-responsive admin-desktop-table-view">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Buchungs- / Rechnungs-Nr.</th>
                          <th>Kunde / Gast</th>
                          <th>Reisezeitraum</th>
                          <th>Zimmer</th>
                          <th>Betrag</th>
                          <th>Status</th>
                          <th style={{ textAlign: 'right' }}>Aktionen</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredBookings.map((b) => {
                          const isCancelled = b.status === 'cancelled';
                          const isOpenHold = b.status === 'open';
                          const isInquiry = b.status === 'inquiry';
                          const isExpanded = expandedBookingId === b.id;
                          return (
                            <React.Fragment key={b.id}>
                              <tr 
                                id={`booking-row-${b.id}`}
                                className={`${isCancelled ? 'row-cancelled' : ''} ${isOpenHold ? 'row-hold' : ''} ${isInquiry ? 'row-inquiry' : ''} ${isExpanded ? 'row-expanded-active' : ''}`}
                              >
                                <td>
                                  <div className="cell-id">
                                    <strong>{b.bookingNumber}</strong>
                                    <small className="text-muted">{b.invoiceNumber || (isInquiry ? 'Langzeit-Anfrage' : '')}</small>
                                  </div>
                                </td>
                                <td>
                                  <div className="cell-guest">
                                    {b.guest?.company?.trim() ? (
                                      <>
                                        <strong className="guest-name guest-company-only">{b.guest.company.trim()}</strong>
                                        <small className="guest-contact">{b.guest?.email || b.guest?.phone || '-'}</small>
                                      </>
                                    ) : (
                                      <>
                                        <span className="guest-name">{b.guest?.firstName} {b.guest?.lastName}</span>
                                        <small className="guest-contact">{b.guest?.email || b.guest?.phone || '-'}</small>
                                      </>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <div className="cell-dates">
                                    <span>{new Date(b.checkin).toLocaleDateString('de-DE')} – {new Date(b.checkout).toLocaleDateString('de-DE')}</span>
                                    <small className="text-muted">{b.nights} {b.nights === 1 ? 'Nacht' : 'Nächte'}</small>
                                  </div>
                                </td>
                                <td>
                                  <div className="cell-rooms">
                                    {(b.rooms || []).map((r, ri) => (
                                      <span key={ri} className="room-pill">
                                        {r.roomNumber ? <strong>Zimmer {r.roomNumber}{r.roomNumber === 2 ? ' (♿)' : ''} · </strong> : ''}
                                        {r.count || 1}x {r.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer'}
                                      </span>
                                    ))}
                                  </div>
                                </td>
                                <td>
                                  <div className="cell-price">
                                    <strong>{isInquiry ? 'Auf Anfrage' : `${Number(b.totalPrice || 0).toFixed(2)} €`}</strong>
                                    <small className="text-muted">
                                      {isInquiry
                                        ? 'Sonderangebot'
                                        : isOpenHold 
                                        ? '⏳ In Bearbeitung'
                                        : (b.paymentStatus === 'pending' || b.payment?.status === 'pending') 
                                        ? 'Zahlung offen' 
                                        : (b.payment?.methodLabel || 'Online-Zahlung')}
                                    </small>
                                  </div>
                                </td>
                                <td>
                                  {isOpenHold ? (
                                    <span className="status-badge amber" title="Zimmer für 10 Min. reserviert – Zahlung noch offen">
                                      <Clock size={14} /> In Buchung ({formatHoldTimer(b.expiresAt)})
                                    </span>
                                  ) : isInquiry ? (
                                    <span className="status-badge purple" title="Individuelle Langzeit-Anfrage (ab 14 Nächte)">
                                      <Sparkles size={14} /> Langzeit-Anfrage
                                    </span>
                                  ) : isCancelled ? (
                                    <span className="status-badge red">
                                      <XCircle size={14} /> Storniert
                                    </span>
                                  ) : (b.paymentStatus === 'pending' || b.payment?.status === 'pending') ? (
                                    <span className="status-badge amber">
                                      <Clock size={14} /> Offen
                                    </span>
                                  ) : (
                                    <span className="status-badge green">
                                      <CheckCircle2 size={14} /> Bezahlt
                                    </span>
                                  )}
                                </td>
                                <td style={{ textAlign: 'right' }}>
                                  <div className="actions-cluster">
                                    <button 
                                      className={`btn-icon ${isExpanded ? 'btn-icon-active' : ''}`}
                                      title={isExpanded ? "Details einklappen" : "Buchungsdetails aufklappen"}
                                      onClick={() => setExpandedBookingId(isExpanded ? null : b.id)}
                                      aria-expanded={isExpanded}
                                    >
                                      <Eye size={16} />
                                    </button>
                                    {!isOpenHold && !isInquiry && (
                                      <>
                                        <button 
                                          className="btn-icon" 
                                          title="Buchung & Rechnungsanschrift bearbeiten"
                                          onClick={() => handleOpenEditBooking(b)}
                                        >
                                          <Edit3 size={16} />
                                        </button>
                                        <button 
                                          className="btn-icon" 
                                          title="PDF-Rechnung herunterladen"
                                          onClick={() => downloadInvoicePDF(b)}
                                        >
                                          <Download size={16} />
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                              {isExpanded && (
                                <tr className="expanded-booking-tr">
                                  <td colSpan={7} className="expanded-booking-td">
                                    <motion.div 
                                      initial={{ opacity: 0, height: 0 }}
                                      animate={{ opacity: 1, height: 'auto' }}
                                      exit={{ opacity: 0, height: 0 }}
                                      transition={{ duration: 0.25, ease: 'easeOut' }}
                                      className="expanded-booking-panel-wrapper"
                                    >
                                      {renderExpandedBooking(b)}
                                    </motion.div>
                                  </td>
                                </tr>
                              )}
                            </React.Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* Mobile Cards View (< 768px) */}
                  <div className="admin-mobile-booking-cards">
                    {filteredBookings.map((b) => {
                      const isCancelled = b.status === 'cancelled';
                      const isOpenHold = b.status === 'open';
                      const isInquiry = b.status === 'inquiry';
                      const isExpanded = expandedBookingId === b.id;
                      return (
                        <div 
                          key={b.id} 
                          id={`booking-card-${b.id}`}
                          className={`mobile-booking-card ${isCancelled ? 'card-cancelled' : ''} ${isOpenHold ? 'card-hold' : ''} ${isInquiry ? 'card-inquiry' : ''} ${isExpanded ? 'mobile-card-expanded' : ''}`}
                        >
                          <div className="mobile-card-top">
                            <div className="mobile-card-ids">
                              <span className="mobile-card-booking-nr">{b.bookingNumber}</span>
                              {b.invoiceNumber && <span className="mobile-card-sub">{b.invoiceNumber}</span>}
                              {isInquiry && <span className="mobile-card-sub" style={{ color: '#7c3aed', fontWeight: 600 }}>Langzeit-Anfrage</span>}
                            </div>
                            <div className="mobile-card-badge">
                              {isOpenHold ? (
                                <span className="status-badge amber">
                                  <Clock size={12} /> In Buchung ({formatHoldTimer(b.expiresAt)})
                                </span>
                              ) : isInquiry ? (
                                <span className="status-badge purple">
                                  <Sparkles size={12} /> Anfrage ({b.nights || 14}+ N.)
                                </span>
                              ) : isCancelled ? (
                                <span className="status-badge red">
                                  <XCircle size={12} /> Storniert
                                </span>
                              ) : (b.paymentStatus === 'pending' || b.payment?.status === 'pending') ? (
                                <span className="status-badge amber">
                                  <Clock size={12} /> Offen
                                </span>
                              ) : (
                                <span className="status-badge green">
                                  <CheckCircle2 size={12} /> Bezahlt
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="mobile-card-guest-info">
                            {b.guest?.company?.trim() ? (
                              <h4 className="mobile-guest-name">
                                {b.guest.company.trim()}
                              </h4>
                            ) : (
                              <h4 className="mobile-guest-name">
                                {b.guest?.firstName} {b.guest?.lastName}
                              </h4>
                            )}
                          </div>

                          {/* Quick Contact Buttons */}
                          {(b.guest?.phone || b.guest?.email) && (
                            <div className="mobile-contact-pill-bar">
                              {b.guest?.phone && (
                                <a href={`tel:${b.guest.phone}`} className="mobile-contact-tap-pill" title="Gast anrufen">
                                  <PhoneCall size={13} />
                                  <span>{b.guest.phone}</span>
                                </a>
                              )}
                              {b.guest?.email && (
                                <a href={`mailto:${b.guest.email}`} className="mobile-contact-tap-pill" title="E-Mail schreiben">
                                  <Mail size={13} />
                                  <span>{b.guest.email}</span>
                                </a>
                              )}
                            </div>
                          )}

                          <div className="mobile-card-meta-list">
                            <div className="mobile-meta-row">
                              <span className="meta-row-label">Zeitraum:</span>
                              <span className="meta-row-val">
                                {new Date(b.checkin).toLocaleDateString('de-DE')} – {new Date(b.checkout).toLocaleDateString('de-DE')} 
                                <small className="meta-nights-pill"> ({b.nights} {b.nights === 1 ? 'Nacht' : 'Nächte'})</small>
                              </span>
                            </div>

                            <div className="mobile-meta-row">
                              <span className="meta-row-label">Zimmer:</span>
                              <div className="mobile-meta-rooms">
                                {(b.rooms || []).map((r, ri) => (
                                  <span key={ri} className="room-pill-mobile">
                                    {r.roomNumber ? `Zimmer ${r.roomNumber} · ` : ''}{r.count || 1}x {r.typeId === 'einzelzimmer' ? 'EZ' : 'DZ'}{r.roomNumber === 2 ? ' ♿' : ''}
                                  </span>
                                ))}
                              </div>
                            </div>

                            <div className="mobile-meta-row">
                              <span className="meta-row-label">{isInquiry ? 'Kondition:' : 'Betrag:'}</span>
                              <span className="meta-row-price">
                                <strong>{isInquiry ? 'Auf Anfrage' : `${Number(b.totalPrice || 0).toFixed(2)} €`}</strong>
                                {!isInquiry && (
                                  <small className="meta-pay-label">
                                    {isOpenHold 
                                      ? ' · Hold' 
                                      : (b.paymentStatus === 'pending' || b.payment?.status === 'pending') 
                                      ? ' · Offen' 
                                      : ' · Bezahlt'}
                                  </small>
                                )}
                              </span>
                            </div>
                          </div>

                          <div className="mobile-card-action-bar">
                            <button 
                              className={`btn-mobile-act-primary ${isExpanded ? 'active' : ''}`}
                              onClick={() => setExpandedBookingId(isExpanded ? null : b.id)}
                            >
                              <Eye size={15} /> {isExpanded ? 'Zuklappen' : 'Details'}
                            </button>

                            {!isOpenHold && !isInquiry && (
                              <>
                                <button 
                                  className="btn-mobile-act-sec" 
                                  title="Buchung & Rechnungsanschrift bearbeiten"
                                  onClick={() => handleOpenEditBooking(b)}
                                >
                                  <Edit3 size={15} /> Bearbeiten
                                </button>
                                <button 
                                  className="btn-mobile-act-sec" 
                                  title="Rechnung PDF herunterladen"
                                  onClick={() => downloadInvoicePDF(b)}
                                >
                                  <Download size={15} /> PDF
                                </button>
                              </>
                            )}
                          </div>

                          {isExpanded && (
                            <div className="mobile-expanded-booking-panel">
                              {renderExpandedBooking(b)}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          </section>
        )}

        {/* =========================================================================
            TAB 2: WOCHEN-BELEGUNGSPLAN & ZIMMERKONTINGENT
           ========================================================================= */}
        {activeTab === 'inventory' && (
          <section className="admin-tab-content">
            <div className="tab-header-flex">
              <div>
                <h2>Wochen-Belegungskalender</h2>
                <p className="tab-subtitle">
                  Visuelle 7-Tage-Übersicht der Auslastung, Zimmerverfügbarkeiten und Gäste im Haus.
                </p>
              </div>
              <button 
                className="btn-admin-primary"
                onClick={() => handleOpenManualBooking()}
                title="Buchung für einen Gast direkt eintragen"
              >
                <Plus size={16} /> Neue Buchung anlegen
              </button>
            </div>

            {/* WOCHEN-BELEGUNGSPLAN (7-TAGE RASTER MIT NAVIGATION) */}
            <div className="weekly-calendar-section">
              <div className="admin-card">
                <div className="calendar-week-header">
                  <div className="week-header-info">
                    <div className="week-title-badge">
                      <CalendarDays size={20} />
                      <span className="week-current-range">{currentWeekRangeLabel}</span>
                    </div>
                  </div>

                  <div className="calendar-view-toggle">
                    <button 
                      type="button" 
                      className={`btn-view-toggle ${calendarViewMode === 'grid' ? 'active' : ''}`}
                      onClick={() => setCalendarViewMode('grid')}
                      title="Klassische 7-Tage Übersicht"
                    >
                      <CalendarDays size={15} />
                      <span className="btn-week-text-desktop">Tages-Karten</span>
                      <span className="btn-week-text-mobile">Karten</span>
                    </button>
                    <button 
                      type="button" 
                      className={`btn-view-toggle ${calendarViewMode === 'matrix' ? 'active' : ''}`}
                      onClick={() => setCalendarViewMode('matrix')}
                      title="Matrix aller Zimmer 1 bis 15"
                    >
                      <LayoutGrid size={15} />
                      <span className="btn-week-text-desktop">Zimmer-Matrix (1–15)</span>
                      <span className="btn-week-text-mobile">Matrix</span>
                    </button>
                  </div>

                  <div className="calendar-nav-controls">
                    <div className="calendar-btn-nav-group">
                      <button className="btn-week-nav" onClick={handlePrevWeek} title="Vorherige Woche">
                        <ChevronLeft size={16} />
                        <span className="btn-week-text-desktop">Vorherige Woche</span>
                        <span className="btn-week-text-mobile">Zurück</span>
                      </button>
                      <button className="btn-week-nav today-btn" onClick={handleCurrentWeek} title="Zur aktuellen Woche springen">
                        <span className="btn-week-text-desktop">Aktuelle Woche</span>
                        <span className="btn-week-text-mobile">Heute</span>
                      </button>
                      <button className="btn-week-nav" onClick={handleNextWeek} title="Nächste Woche">
                        <span className="btn-week-text-desktop">Nächste Woche</span>
                        <span className="btn-week-text-mobile">Weiter</span>
                        <ChevronRight size={16} />
                      </button>
                    </div>

                    <div className="date-jump-wrap">
                      <Calendar size={15} className="date-jump-icon" />
                      <label htmlFor="jumpDateInput" className="date-jump-label">Datum:</label>
                      <input 
                        id="jumpDateInput"
                        type="date" 
                        value={jumpDateInput} 
                        onChange={(e) => handleJumpToDate(e.target.value)} 
                        title="Direkt zu einer Woche springen"
                      />
                    </div>
                  </div>
                </div>

                {calendarViewMode === 'grid' ? (
                  /* 7 Days Grid */
                  <div className="week-grid-7">
                    {currentWeekDays.map((d, di) => {
                      const isHigh = d.rate >= 75;
                      const isFull = d.availEZ === 0 && d.availDZ === 0;

                      return (
                        <div 
                          key={di} 
                          className={`day-col-card ${d.isToday ? 'is-today' : ''}`}
                        >
                          {/* Day Card Header */}
                          <div className="day-card-header">
                            <div>
                              <span className="day-name-short">{d.dayName}</span>
                              <span className="day-name-long">{d.weekdayName}</span>
                            </div>
                            {d.isToday && <span className="today-badge">Heute</span>}
                          </div>

                          {/* Occupancy Rate Bar */}
                          <div className="day-rate-box">
                            <div className="progress-track">
                              <div 
                                className={`progress-fill ${isFull ? 'red' : (isHigh ? 'amber' : 'green')}`}
                                style={{ width: `${d.rate}%` }}
                              ></div>
                            </div>
                            <span className="day-rate-text">{d.rate}% belegt</span>
                          </div>

                          {/* Room stats */}
                          <div className="day-rooms-stat">
                            <div className="room-stat-chip">
                              <strong>EZ:</strong> <span className={d.availEZ === 0 ? 'text-danger' : 'text-success'}>{d.availEZ} frei</span>
                            </div>
                            <div className="room-stat-chip">
                              <strong>DZ:</strong> <span className={d.availDZ === 0 ? 'text-danger' : 'text-success'}>{d.availDZ} frei</span>
                            </div>
                          </div>

                          {d.blocks && d.blocks.length > 0 && (
                            <button
                              type="button"
                              className="day-blocks-mini-list"
                              onClick={() => setActiveTab('rooms')}
                              title="Zimmersperrungen verwalten"
                            >
                              {d.blocks.map((blk) => {
                                const typeShort = blk.typeId === 'einzelzimmer' ? 'EZ' : 'DZ';
                                const qty = (blk.roomNumbers && blk.roomNumbers.length > 0) ? blk.roomNumbers.length : (blk.count || 1);
                                const roomsTxt = (blk.roomNumbers && blk.roomNumbers.length > 0)
                                  ? `Zi. ${blk.roomNumbers.join(', ')}`
                                  : `${qty}× ${typeShort}`;
                                return (
                                  <span key={blk.id} className="day-block-mini-pill">
                                    <Lock size={11} />
                                    <span>{roomsTxt} gesperrt · bis {formatDateDE(blk.inclusiveEndDate).slice(0, 5)}.</span>
                                  </span>
                                );
                              })}
                            </button>
                          )}

                          {/* Guests in House this day */}
                          <div className="day-guests-container">
                            <span className="day-guests-title">Gäste im Haus ({d.guests.length}):</span>
                            {d.guests.length === 0 ? (
                              <span className="no-guests-label">Keine Buchungen</span>
                            ) : (
                              <ul className="day-guests-list">
                                {d.guests.map((g, gi) => {
                                  const ezCount = (g.rooms || []).filter(r => r.typeId === 'einzelzimmer').reduce((sum, r) => sum + (r.count || 1), 0);
                                  const dzCount = (g.rooms || []).filter(r => r.typeId === 'doppelzimmer').reduce((sum, r) => sum + (r.count || 1), 0);
                                  const roomDesc = [ezCount > 0 && `${ezCount}× EZ`, dzCount > 0 && `${dzCount}× DZ`].filter(Boolean).join(', ');

                                  return (
                                    <li 
                                      key={gi} 
                                      className="day-guest-chip" 
                                      onClick={() => handleSelectBookingFromCalendar(g)}
                                      title={`Klicken für Details: ${g.guest?.firstName} ${g.guest?.lastName}`}
                                    >
                                      <span className="guest-chip-name">{g.guest?.lastName || 'Gast'}</span>
                                      {roomDesc && <span className="guest-chip-rooms">({roomDesc})</span>}
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>

                          {/* Quick action: Add booking for this day */}
                          <button 
                            className="btn-add-booking-day"
                            onClick={() => handleOpenManualBooking(d.dateStr)}
                            title={`Neue Reservierung ab ${d.formattedDate} anlegen`}
                          >
                            <Plus size={13} /> Buchung eintragen
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* Zimmer-Belegungsmatrix (Zimmer 1 bis 15) */
                  <div className="room-matrix-container">
                    <div className="room-matrix-legend">
                      <div className="matrix-legend-item">
                        <span className="legend-indicator indicator-free"></span>
                        <span>Frei (Klick zum Reservieren)</span>
                      </div>
                      <div className="matrix-legend-item">
                        <span className="legend-indicator indicator-occupied"></span>
                        <span>Belegt (Klick für Gast-Details)</span>
                      </div>
                      <div className="matrix-legend-item">
                        <span className="legend-indicator indicator-checkin"></span>
                        <span>Anreise am Tag</span>
                      </div>
                      <div className="matrix-legend-item">
                        <span className="legend-indicator indicator-blocked"></span>
                        <span>Vorübergehend gesperrt</span>
                      </div>
                      <div className="matrix-legend-item accessibility-legend">
                        <Accessibility size={14} className="text-accessibility" />
                        <span>Zimmer 2 ist barrierefrei / rollstuhlgerecht ♿</span>
                      </div>
                    </div>

                    <div className="room-matrix-table-scroll">
                      <table className="room-matrix-table">
                        <thead>
                          <tr>
                            <th className="th-matrix-room">Zimmer (1–15)</th>
                            {currentWeekDays.map((d, di) => {
                              const ezBlocked = (d.blocks || []).filter(b => b.typeId === 'einzelzimmer').reduce((s, b) => s + (b.roomNumbers?.length || b.count || 1), 0);
                              const dzBlocked = (d.blocks || []).filter(b => b.typeId === 'doppelzimmer').reduce((s, b) => s + (b.roomNumbers?.length || b.count || 1), 0);
                              const blockSummary = [ezBlocked > 0 && `${ezBlocked}× EZ`, dzBlocked > 0 && `${dzBlocked}× DZ`].filter(Boolean).join(', ');

                              return (
                                <th key={di} className={`th-matrix-day ${d.isToday ? 'is-today-th' : ''}`}>
                                  <div className="matrix-day-name">{d.dayName}</div>
                                  <div className="matrix-day-date">{d.formattedDate.slice(0, 5)}</div>
                                  {d.isToday && <span className="matrix-today-pill">Heute</span>}
                                  {blockSummary && (
                                    <button
                                      type="button"
                                      className="matrix-block-mini-badge"
                                      onClick={() => setActiveTab('rooms')}
                                      title={`Vorübergehend gesperrt: ${blockSummary} (Klicken zum Verwalten)`}
                                    >
                                      <Lock size={10} /> {blockSummary}
                                    </button>
                                  )}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {ROOM_DEFINITIONS.map(def => {
                            return (
                              <tr key={def.number} className={`matrix-row ${def.accessible ? 'is-accessible-row' : ''}`}>
                                <td className="td-matrix-room-meta">
                                  <div className="matrix-room-info-cell">
                                    <div className="matrix-room-number-wrap">
                                      <span className="matrix-room-badge">Zimmer {def.number}</span>
                                      {def.accessible && (
                                        <span className="matrix-badge-accessible" title="Barrierefreies Einzelzimmer">
                                          <Accessibility size={12} /> Barrierefrei
                                        </span>
                                      )}
                                    </div>
                                    <span className="matrix-room-type-label">
                                      {def.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer'}
                                    </span>
                                  </div>
                                </td>

                                {currentWeekDays.map((d, di) => {
                                  const occBooking = bookings.find(b => {
                                    if (b.status === 'cancelled') return false;
                                    const inRange = b.checkin <= d.dateStr && b.checkout > d.dateStr;
                                    if (!inRange) return false;
                                    if (b.rooms && Array.isArray(b.rooms) && b.rooms.length > 0) {
                                      return b.rooms.some(r => Number(r.roomNumber) === def.number);
                                    }
                                    return Number(b.roomNumber) === def.number;
                                  });

                                  const isCheckin = occBooking && occBooking.checkin === d.dateStr;

                                  if (occBooking) {
                                    return (
                                      <td key={di} className="td-matrix-day-slot">
                                        <div 
                                          className={`matrix-slot-card slot-occupied ${isCheckin ? 'is-checkin' : ''}`}
                                          onClick={() => handleSelectBookingFromCalendar(occBooking)}
                                          title={`Buchung: ${occBooking.bookingNumber}\nGast: ${occBooking.guest?.firstName} ${occBooking.guest?.lastName}\nZeitraum: ${formatDateDE(occBooking.checkin)} – ${formatDateDE(occBooking.checkout)}\nKlicken für vollständige Details`}
                                        >
                                          <div className="slot-guest-header">
                                            {isCheckin && <span className="slot-badge-checkin">IN</span>}
                                            <span className="slot-guest-name">
                                              {occBooking.guest?.lastName || 'Gast'}
                                            </span>
                                          </div>
                                          <div className="slot-booking-no">{occBooking.bookingNumber}</div>
                                        </div>
                                      </td>
                                    );
                                  }

                                  const specificBlock = (d.blocks || []).find(
                                    blk => Array.isArray(blk.roomNumbers) && blk.roomNumbers.includes(def.number)
                                  );

                                  if (specificBlock) {
                                    return (
                                      <td key={di} className="td-matrix-day-slot">
                                        <button
                                          type="button"
                                          className="matrix-slot-card slot-blocked"
                                          onClick={() => setActiveTab('rooms')}
                                          title={`Zimmer ${def.number} gesperrt bis einschl. ${formatDateDE(specificBlock.inclusiveEndDate)}${specificBlock.reason ? ` (${specificBlock.reason})` : ''}`}
                                        >
                                          <div className="slot-guest-header">
                                            <Lock size={11} />
                                            <span className="slot-guest-name">Gesperrt</span>
                                          </div>
                                          <div className="slot-booking-no">
                                            bis {formatDateDE(specificBlock.inclusiveEndDate).slice(0, 5)}.
                                          </div>
                                        </button>
                                      </td>
                                    );
                                  }

                                  return (
                                    <td key={di} className="td-matrix-day-slot">
                                      <button 
                                        type="button"
                                        className="matrix-slot-free-btn"
                                        onClick={() => handleOpenManualBooking(d.dateStr, def.number)}
                                        title={`Zimmer ${def.number} ab ${d.formattedDate} reservieren`}
                                      >
                                        <Plus size={13} />
                                        <span>Frei</span>
                                      </button>
                                    </td>
                                  );
                                })}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>

            </div>
          </section>
        )}

        {/* =========================================================================
            TAB 3: PREISE & SONDERKONDITIONEN
           ========================================================================= */}
        {activeTab === 'pricing' && (
          <section className="admin-tab-content">
            <div className="tab-header-flex">
              <div>
                <h2>Preise & Zimmerverwaltung</h2>
                <p className="tab-subtitle">Reguläre Übernachtungs-Staffelpreise, Sonderkonditionen für Messen & Saisons sowie Zimmerkontingente.</p>
              </div>
            </div>

            {/* Staffelpreise Config Form */}
            <div className="admin-card mb-8">
              <div className="card-header">
                <h3>Reguläre Staffelpreise (pro Zimmer / Nacht)</h3>
              </div>
              <form onSubmit={handleSavePricing} className="admin-pricing-form">
                <div className="pricing-grid-2">
                  {/* Einzelzimmer */}
                  <div className="pricing-box">
                    <div className="pricing-box-header">
                      <h4>Einzelzimmer</h4>
                      <span className="pill-badge">Private Single</span>
                    </div>

                    <div className="tier-input-row">
                      <label>1–3 Tage:</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          value={pricing.einzelzimmer?.tier1_3 || 70}
                          onChange={(e) => setPricing({
                            ...pricing,
                            einzelzimmer: { ...pricing.einzelzimmer, tier1_3: Number(e.target.value) }
                          })}
                          required 
                        />
                        <span>€</span>
                      </div>
                    </div>

                    <div className="tier-input-row">
                      <label>4–6 Tage:</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          value={pricing.einzelzimmer?.tier4_6 || 65}
                          onChange={(e) => setPricing({
                            ...pricing,
                            einzelzimmer: { ...pricing.einzelzimmer, tier4_6: Number(e.target.value) }
                          })}
                          required 
                        />
                        <span>€</span>
                      </div>
                    </div>

                    <div className="tier-input-row highlight">
                      <label>ab 7 Tage (Sparpreis):</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          value={pricing.einzelzimmer?.tier7plus || 60}
                          onChange={(e) => setPricing({
                            ...pricing,
                            einzelzimmer: { ...pricing.einzelzimmer, tier7plus: Number(e.target.value) }
                          })}
                          required 
                        />
                        <span>€</span>
                      </div>
                    </div>
                  </div>

                  {/* Doppelzimmer */}
                  <div className="pricing-box">
                    <div className="pricing-box-header">
                      <h4>Doppelzimmer</h4>
                      <span className="pill-badge">Private Double</span>
                    </div>

                    <div className="tier-input-row">
                      <label>1–3 Tage:</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          value={pricing.doppelzimmer?.tier1_3 || 100}
                          onChange={(e) => setPricing({
                            ...pricing,
                            doppelzimmer: { ...pricing.doppelzimmer, tier1_3: Number(e.target.value) }
                          })}
                          required 
                        />
                        <span>€</span>
                      </div>
                    </div>

                    <div className="tier-input-row">
                      <label>4–6 Tage:</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          value={pricing.doppelzimmer?.tier4_6 || 90}
                          onChange={(e) => setPricing({
                            ...pricing,
                            doppelzimmer: { ...pricing.doppelzimmer, tier4_6: Number(e.target.value) }
                          })}
                          required 
                        />
                        <span>€</span>
                      </div>
                    </div>

                    <div className="tier-input-row highlight">
                      <label>ab 7 Tage (Sparpreis):</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          value={pricing.doppelzimmer?.tier7plus || 80}
                          onChange={(e) => setPricing({
                            ...pricing,
                            doppelzimmer: { ...pricing.doppelzimmer, tier7plus: Number(e.target.value) }
                          })}
                          required 
                        />
                        <span>€</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="form-submit-row">
                  <button type="submit" className="btn-admin-primary">
                    <Check size={16} /> Staffelpreise speichern
                  </button>
                </div>
              </form>
            </div>

            {/* Custom Periods (Sonderkonditionen) Table */}
            <div className="admin-card">
              <div className="card-header space-between">
                <div>
                  <h3>Sonderkonditionen & Messezeiträume ({customPeriods.length})</h3>
                  <small className="text-muted">Für Daten innerhalb dieser Intervalle überschreiben diese Preise die reguläre Staffel.</small>
                </div>
                <button className="btn-admin-primary" onClick={() => setShowAddPeriodModal(true)}>
                  <Plus size={16} /> Neue Sonderkondition hinzufügen
                </button>
              </div>

              {customPeriods.length === 0 ? (
                <div className="admin-empty-state">
                  <Calendar size={36} className="empty-icon" />
                  <h4>Keine Sonderkonditionen hinterlegt</h4>
                  <p>Legen Sie Sonderzeiträume an, um zu bestimmten Terminen angepasste Raten festzulegen.</p>
                  <button className="btn-admin-primary mt-4" onClick={() => setShowAddPeriodModal(true)}>
                    <Plus size={16} /> Neue Sonderkondition hinzufügen
                  </button>
                </div>
              ) : (
                <div className="table-responsive">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Bezeichnung</th>
                        <th>Zeitraum (Von – Bis)</th>
                        <th>Preis EZ / Nacht</th>
                        <th>Preis DZ / Nacht</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Aktionen</th>
                      </tr>
                    </thead>
                    <tbody>
                      {customPeriods.map((cp) => (
                        <tr key={cp.id}>
                          <td>
                            <strong>{cp.name}</strong>
                            {cp.note && <small className="text-muted block">{cp.note}</small>}
                          </td>
                          <td>
                            <span>{new Date(cp.startDate).toLocaleDateString('de-DE')} – {new Date(cp.endDate).toLocaleDateString('de-DE')}</span>
                          </td>
                          <td>
                            <strong className="text-primary">{cp.priceEZ} €</strong>
                          </td>
                          <td>
                            <strong className="text-primary">{cp.priceDZ} €</strong>
                          </td>
                          <td>
                            <button 
                              className={`status-toggle ${cp.active ? 'active' : 'inactive'}`}
                              onClick={() => handleTogglePeriodActive(cp)}
                              title={cp.active ? 'Klicken zum Pausieren' : 'Klicken zum Aktivieren'}
                            >
                              {cp.active ? 'Aktiv' : 'Pausiert'}
                            </button>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '0.4rem', justifyContent: 'flex-end' }}>
                              <button 
                                className="btn-icon" 
                                onClick={() => handleStartEditPeriod(cp)}
                                title="Zeitraum bearbeiten"
                              >
                                <Edit3 size={15} />
                              </button>
                              <button 
                                className="btn-icon danger" 
                                onClick={() => handleDeletePeriod(cp.id)}
                                title="Zeitraum entfernen"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        )}

        {/* =========================================================================
            TAB 4: ZIMMER & SPERRUNGEN (KONTINGENT & TEMPORÄRE SPERREN)
           ========================================================================= */}
        {activeTab === 'rooms' && (
          <section className="admin-tab-content">
            <div className="tab-header-flex">
              <div>
                <h2>Zimmer & Sperrungen</h2>
                <p className="tab-subtitle">
                  Zimmer vorübergehend aus dem Verkauf nehmen (z. B. Wartung, Renovierung, Eigenbedarf) sowie Gesamtkontingent & Überbuchungsschutz steuern.
                </p>
              </div>
            </div>

            <div className="rooms-tab-grid">
              {/* 1. Zimmer vorübergehend sperren */}
              <div className="admin-card">
                <div className="card-header">
                  <h3>Zimmer vorübergehend sperren</h3>
                  <p className="text-muted text-xs">
                    Gesperrte Zimmer werden auf der Buchungsseite sofort blockiert und im Wochen-Kalender dezent markiert.
                  </p>
                </div>

                <form onSubmit={handleAddRoomBlock} className="admin-form">
                  <div className="form-grid-2-admin">
                    <div className="form-group-admin">
                      <label htmlFor="block-type-select">Zimmerkategorie</label>
                      <select
                        id="block-type-select"
                        className="desk-sort-select"
                        value={newRoomBlock.typeId}
                        onChange={(e) => setNewRoomBlock({
                          ...newRoomBlock,
                          typeId: e.target.value,
                          roomNumbers: [],
                          count: 1
                        })}
                      >
                        <option value="doppelzimmer">Doppelzimmer (max. {inventory.doppelzimmer || 12})</option>
                        <option value="einzelzimmer">Einzelzimmer (max. {inventory.einzelzimmer || 3})</option>
                      </select>
                    </div>

                    <div className="form-group-admin">
                      <label htmlFor="block-count-input">
                        Anzahl Zimmer {newRoomBlock.roomNumbers.length > 0 ? '(über Auswahl)' : ''}
                      </label>
                      <div className="input-with-stepper">
                        <input
                          id="block-count-input"
                          type="number"
                          min="1"
                          max={newRoomBlock.typeId === 'einzelzimmer' ? (inventory.einzelzimmer || 3) : (inventory.doppelzimmer || 12)}
                          value={newRoomBlock.roomNumbers.length > 0 ? newRoomBlock.roomNumbers.length : newRoomBlock.count}
                          disabled={newRoomBlock.roomNumbers.length > 0}
                          onChange={(e) => setNewRoomBlock({
                            ...newRoomBlock,
                            count: Math.max(1, parseInt(e.target.value, 10) || 1)
                          })}
                          required
                        />
                        <span className="unit-label">Zimmer</span>
                      </div>
                    </div>
                  </div>

                  {/* Optional: konkrete Zimmernummern antippen */}
                  <div className="form-group-admin">
                    <label>
                      <span>Bestimmte Zimmer wählen (optional)</span>
                      <small className="help-text">
                        Leer lassen für reine Kontingent-Sperre (z. B. „2 Doppelzimmer“) – oder einzelne Zimmer antippen:
                      </small>
                    </label>
                    <div className="block-room-chips">
                      {ROOM_DEFINITIONS.filter(r => r.typeId === newRoomBlock.typeId).map(r => {
                        const isSelected = newRoomBlock.roomNumbers.includes(r.number);
                        return (
                          <button
                            key={r.number}
                            type="button"
                            className={`block-room-chip ${isSelected ? 'selected' : ''}`}
                            onClick={() => toggleRoomBlockNumber(r.number)}
                          >
                            <span>Zi. {r.number}{r.accessible ? ' ♿' : ''}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="form-grid-2-admin">
                    <div className="form-group-admin">
                      <label htmlFor="block-start-date">Gesperrt ab (inkl. Nacht)</label>
                      <input
                        id="block-start-date"
                        type="date"
                        value={newRoomBlock.startDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setNewRoomBlock(prev => ({
                            ...prev,
                            startDate: val,
                            inclusiveEndDate: prev.inclusiveEndDate < val ? val : prev.inclusiveEndDate
                          }));
                        }}
                        required
                      />
                    </div>

                    <div className="form-group-admin">
                      <label htmlFor="block-end-date">Bis einschl. (letzte gesperrte Nacht)</label>
                      <input
                        id="block-end-date"
                        type="date"
                        min={newRoomBlock.startDate}
                        value={newRoomBlock.inclusiveEndDate}
                        onChange={(e) => setNewRoomBlock({ ...newRoomBlock, inclusiveEndDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-group-admin">
                    <label htmlFor="block-reason-input">Grund / Notiz (optional)</label>
                    <input
                      id="block-reason-input"
                      type="text"
                      placeholder="z. B. Renovierung, Wartung, Eigenbedarf"
                      value={newRoomBlock.reason}
                      onChange={(e) => setNewRoomBlock({ ...newRoomBlock, reason: e.target.value })}
                    />
                  </div>

                  <button type="submit" className="btn-admin-primary">
                    <Lock size={16} /> Zimmer vorübergehend sperren
                  </button>
                </form>
              </div>

              {/* 2. Aktive & geplante Zimmersperrungen */}
              <div className="admin-card">
                <div className="card-header">
                  <h3>Aktive & geplante Sperrungen ({roomBlocks.length})</h3>
                  <p className="text-muted text-xs">
                    Bereits abgelaufene oder nicht mehr benötigte Sperren können jederzeit mit einem Klick freigegeben werden.
                  </p>
                </div>

                {roomBlocks.length === 0 ? (
                  <div className="room-blocks-empty">
                    <CheckCircle2 size={28} className="text-success" />
                    <p>Aktuell sind keine Zimmer vorübergehend gesperrt. Alle Zimmer stehen regulär zum Verkauf.</p>
                  </div>
                ) : (
                  <div className="room-blocks-list">
                    {roomBlocks.map((blk) => {
                      const typeLabel = blk.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer';
                      const qty = (blk.roomNumbers && blk.roomNumbers.length > 0) ? blk.roomNumbers.length : (blk.count || 1);
                      const hasRooms = Array.isArray(blk.roomNumbers) && blk.roomNumbers.length > 0;
                      const isExpired = blk.inclusiveEndDate < todayStr;

                      return (
                        <div key={blk.id} className={`room-block-item ${isExpired ? 'is-expired' : ''}`}>
                          <div className="room-block-item-main">
                            <div className="room-block-title-row">
                              <span className="room-block-badge">
                                <Lock size={12} /> {qty}× {typeLabel}
                              </span>
                              {hasRooms && (
                                <span className="room-block-rooms-tag">
                                  Zimmer {blk.roomNumbers.join(', ')}
                                </span>
                              )}
                              {isExpired && (
                                <span className="room-block-expired-tag">Abgelaufen</span>
                              )}
                            </div>

                            <div className="room-block-dates">
                              {formatDateDE(blk.startDate)} bis einschl. {formatDateDE(blk.inclusiveEndDate)}
                              <span className="room-block-free-hint"> (frei ab {formatDateDE(blk.endDate)})</span>
                            </div>

                            {blk.reason && (
                              <div className="room-block-reason">Grund: {blk.reason}</div>
                            )}
                          </div>

                          <button
                            type="button"
                            className="btn-block-release"
                            onClick={() => handleDeleteRoomBlock(blk.id)}
                            title="Sperrung aufheben und Zimmer wieder freigeben"
                          >
                            <Trash2 size={15} />
                            <span>Freigeben</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* 3. Hostel-Zimmerkontingent & Überbuchungsschutz */}
            <div className="admin-card mt-6">
              <div className="card-header">
                <h3>Hostel-Zimmerkontingent & Überbuchungsschutz</h3>
                <p className="text-muted text-xs">Gesamtzahl physischer Zimmer zur automatischen Überbuchungsvermeidung</p>
              </div>
              <form onSubmit={handleSaveInventory} className="admin-form">
                <div className="admin-split-grid">
                  <div className="form-group-admin">
                    <label>
                      <span>Verfügbare Einzelzimmer (Gesamtkontingent)</span>
                      <small className="help-text">Physische Einzelzimmer im Gebäude</small>
                    </label>
                    <div className="input-with-stepper">
                      <input 
                        type="number" 
                        min="1" 
                        max="50" 
                        value={inventory.einzelzimmer}
                        onChange={(e) => setInventory({ ...inventory, einzelzimmer: parseInt(e.target.value) || 0 })}
                        required
                      />
                      <span className="unit-label">Zimmer</span>
                    </div>
                  </div>

                  <div className="form-group-admin">
                    <label>
                      <span>Verfügbare Doppelzimmer (Gesamtkontingent)</span>
                      <small className="help-text">Physische Doppelzimmer im Gebäude</small>
                    </label>
                    <div className="input-with-stepper">
                      <input 
                        type="number" 
                        min="1" 
                        max="50" 
                        value={inventory.doppelzimmer}
                        onChange={(e) => setInventory({ ...inventory, doppelzimmer: parseInt(e.target.value) || 0 })}
                        required
                      />
                      <span className="unit-label">Zimmer</span>
                    </div>
                  </div>
                </div>

                <div className="inventory-summary-box">
                  <ShieldCheck size={20} className="shield-icon" />
                  <div>
                    <strong>Überbuchungsschutz aktiv</strong>
                    <p>Vor jeder Reservierung prüft das System in Echtzeit das Kontingent (inkl. aktiver Zimmersperrungen). Sobald alle Zimmer belegt oder gesperrt sind, blockiert die Buchungsseite weitere Anfragen für den Zeitraum automatisch.</p>
                  </div>
                </div>

                <button type="submit" className="btn-admin-primary">
                  <Check size={16} /> Zimmerkontingente aktualisieren
                </button>
              </form>
            </div>
          </section>
        )}
      </main>



      {/* =========================================================================
          MODAL: NEUE SONDERKONDITION
         ========================================================================= */}
      <AnimatePresence>
        {showAddPeriodModal && (
          <div className="admin-modal-backdrop" onClick={() => setShowAddPeriodModal(false)}>
            <motion.div 
              className="admin-modal-card"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <span className="modal-badge">Sonderkondition</span>
                  <h3>Neue Sonderkondition / Messezeit anlegen</h3>
                </div>
                <button className="modal-close" onClick={() => setShowAddPeriodModal(false)}>×</button>
              </div>

              <form onSubmit={handleAddPeriod} className="admin-form">
                <div className="modal-body">
                  <div className="form-group-admin">
                    <label>Bezeichnung des Anlasses (z. B. Messe, Event, Saison) *</label>
                    <input 
                      type="text" 
                      placeholder="z. B. Hannover Messe, Interschutz, Domfest..."
                      value={newPeriod.name}
                      onChange={(e) => setNewPeriod({ ...newPeriod, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-grid-2-admin">
                    <div className="form-group-admin">
                      <label>Von (Erster Tag) *</label>
                      <input 
                        type="date" 
                        value={newPeriod.startDate}
                        onChange={(e) => setNewPeriod({ ...newPeriod, startDate: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>Bis (Letzter Tag) *</label>
                      <input 
                        type="date" 
                        value={newPeriod.endDate}
                        min={newPeriod.startDate}
                        onChange={(e) => setNewPeriod({ ...newPeriod, endDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-grid-2-admin">
                    <div className="form-group-admin">
                      <label>Preis Einzelzimmer pro Nacht *</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          placeholder="z. B. 120"
                          value={newPeriod.priceEZ}
                          onChange={(e) => setNewPeriod({ ...newPeriod, priceEZ: e.target.value })}
                          required
                        />
                        <span>€</span>
                      </div>
                    </div>
                    <div className="form-group-admin">
                      <label>Preis Doppelzimmer pro Nacht *</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          placeholder="z. B. 160"
                          value={newPeriod.priceDZ}
                          onChange={(e) => setNewPeriod({ ...newPeriod, priceDZ: e.target.value })}
                          required
                        />
                        <span>€</span>
                      </div>
                    </div>
                  </div>

                  <div className="form-group-admin">
                    <label>Notiz / Beschreibung (optional)</label>
                    <textarea 
                      rows="2"
                      placeholder="Zusätzliche interne Notizen..."
                      value={newPeriod.note}
                      onChange={(e) => setNewPeriod({ ...newPeriod, note: e.target.value })}
                    />
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn-admin-secondary" onClick={() => setShowAddPeriodModal(false)}>
                    Abbrechen
                  </button>
                  <button type="submit" className="btn-admin-primary">
                    <Plus size={16} /> Zeitraum speichern
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}

        {showEditPeriodModal && editingPeriod && (
          <div className="admin-modal-backdrop" onClick={() => setShowEditPeriodModal(false)}>
            <motion.div 
              className="admin-modal-card"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <h3 className="text-lg font-bold">Sonderkondition bearbeiten</h3>
                  <p className="text-xs text-muted">Messe- oder Saisonzeitraum und Zimmerpreise anpassen</p>
                </div>
                <button className="modal-close" onClick={() => setShowEditPeriodModal(false)}>×</button>
              </div>

              <form onSubmit={handleSaveEditPeriod} className="admin-form">
                <div className="modal-body">
                  <div className="form-group-admin">
                    <label>Bezeichnung des Anlasses (z. B. Messe, Event, Saison) *</label>
                    <input 
                      type="text" 
                      placeholder="z. B. Hannover Messe, EuroTier..."
                      value={editingPeriod.name}
                      onChange={(e) => setEditingPeriod({ ...editingPeriod, name: e.target.value })}
                      required
                    />
                  </div>

                  <div className="form-grid-2-admin">
                    <div className="form-group-admin">
                      <label>Von (Erster Tag) *</label>
                      <input 
                        type="date" 
                        value={editingPeriod.startDate}
                        onChange={(e) => setEditingPeriod({ ...editingPeriod, startDate: e.target.value })}
                        required
                      />
                    </div>
                    <div className="form-group-admin">
                      <label>Bis (Letzter Tag) *</label>
                      <input 
                        type="date" 
                        value={editingPeriod.endDate}
                        min={editingPeriod.startDate}
                        onChange={(e) => setEditingPeriod({ ...editingPeriod, endDate: e.target.value })}
                        required
                      />
                    </div>
                  </div>

                  <div className="form-grid-2-admin">
                    <div className="form-group-admin">
                      <label>Preis Einzelzimmer pro Nacht *</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          placeholder="z. B. 140"
                          value={editingPeriod.priceEZ}
                          onChange={(e) => setEditingPeriod({ ...editingPeriod, priceEZ: e.target.value })}
                          required
                        />
                        <span>€</span>
                      </div>
                    </div>
                    <div className="form-group-admin">
                      <label>Preis Doppelzimmer pro Nacht *</label>
                      <div className="input-euro">
                        <input 
                          type="number" 
                          placeholder="z. B. 200"
                          value={editingPeriod.priceDZ}
                          onChange={(e) => setEditingPeriod({ ...editingPeriod, priceDZ: e.target.value })}
                          required
                        />
                        <span>€</span>
                      </div>
                    </div>
                  </div>

                  <div className="form-group-admin">
                    <label>Notiz / Beschreibung (optional)</label>
                    <textarea 
                      rows="2"
                      placeholder="Zusätzliche interne Notizen..."
                      value={editingPeriod.note}
                      onChange={(e) => setEditingPeriod({ ...editingPeriod, note: e.target.value })}
                    />
                  </div>

                  <div className="form-group-admin mt-2">
                    <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer' }}>
                      <input 
                        type="checkbox"
                        checked={editingPeriod.active}
                        onChange={(e) => setEditingPeriod({ ...editingPeriod, active: e.target.checked })}
                        style={{ width: '18px', height: '18px', accentColor: '#0f2b5c' }}
                      />
                      <span>Dieser Zeitraum ist aktiv und wird bei Buchungen automatisch angewendet</span>
                    </label>
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn-admin-secondary" onClick={() => setShowEditPeriodModal(false)}>
                    Abbrechen
                  </button>
                  <button type="submit" className="btn-admin-primary">
                    <Check size={16} /> Änderungen speichern
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          MODAL: MANUELLE BUCHUNG ANLEGEN (ADMIN / HOTELIER)
         ========================================================================= */}
      <AnimatePresence>
        {showManualBookingModal && (
          <div className="admin-modal-backdrop" onClick={() => { setShowManualBookingModal(false); setCreatedManualBooking(null); }}>
            <motion.div 
              className="admin-modal-card modal-large"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <span className="modal-badge">{createdManualBooking ? createdManualBooking.invoiceNumber : 'Manuelle Reservierung'}</span>
                  <h3>{createdManualBooking ? 'Buchung & Rechnung erstellt' : 'Neue Buchung anlegen'}</h3>
                </div>
                <button className="modal-close" onClick={() => { setShowManualBookingModal(false); setCreatedManualBooking(null); }}>×</button>
              </div>

              {createdManualBooking ? (
                <div className="admin-form">
                  <div className="modal-body">
                    <div className="manual-created-success-box">
                      <div className="manual-created-banner">
                        <CheckCircle2 size={24} style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                          <h4>Buchung erfolgreich gespeichert!</h4>
                          <p>
                            Die Rechnung <strong>{createdManualBooking.invoiceNumber}</strong> wurde sofort erzeugt und kann jetzt heruntergeladen oder per E-Mail versendet werden.
                          </p>
                        </div>
                      </div>

                      <div className="manual-created-summary-grid">
                        <div className="exp-field-row">
                          <span className="exp-label">Buchungs-Nr.:</span>
                          <span className="exp-val font-mono"><strong>{createdManualBooking.bookingNumber}</strong></span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Rechnungs-Nr.:</span>
                          <span className="exp-val font-mono"><strong>{createdManualBooking.invoiceNumber}</strong></span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Gast:</span>
                          <span className="exp-val">
                            <strong>{createdManualBooking.guest?.firstName} {createdManualBooking.guest?.lastName}</strong>
                            {createdManualBooking.guest?.company ? ` (${createdManualBooking.guest.company})` : ''}
                          </span>
                        </div>
                        {(createdManualBooking.guest?.street || createdManualBooking.guest?.city) && (
                          <div className="exp-field-row">
                            <span className="exp-label">Rechnungsanschrift:</span>
                            <span className="exp-val">
                              {createdManualBooking.guest?.street ? `${createdManualBooking.guest.street}, ` : ''}
                              {createdManualBooking.guest?.zip || ''} {createdManualBooking.guest?.city || ''}
                              {createdManualBooking.guest?.country && createdManualBooking.guest.country.trim().toLowerCase() !== 'deutschland'
                                ? `, ${createdManualBooking.guest.country.trim()}`
                                : ''}
                            </span>
                          </div>
                        )}
                        <div className="exp-field-row">
                          <span className="exp-label">Zeitraum:</span>
                          <span className="exp-val">
                            {new Date(createdManualBooking.checkin).toLocaleDateString('de-DE')} – {new Date(createdManualBooking.checkout).toLocaleDateString('de-DE')} ({createdManualBooking.nights} {createdManualBooking.nights === 1 ? 'Nacht' : 'Nächte'})
                          </span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Zugewiesenes Zimmer:</span>
                          <span className="exp-val">
                            {(createdManualBooking.rooms || []).map(r => r.roomNumber ? `Zimmer ${r.roomNumber}` : r.name).join(', ')}
                          </span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Gesamtbetrag (brutto):</span>
                          <span className="exp-val exp-price-highlight">{Number(createdManualBooking.totalPrice || 0).toFixed(2)} €</span>
                        </div>
                        {Number(createdManualBooking.cityTaxGross || 0) > 0 && (
                          <div className="exp-field-row">
                            <span className="exp-label">Davon Beherbergungssteuer ({createdManualBooking.cityTaxRate || 4} %):</span>
                            <span className="exp-val text-muted">{Number(createdManualBooking.cityTaxGross).toFixed(2)} €</span>
                          </div>
                        )}
                      </div>

                      <div className="manual-created-actions-row">
                        <button
                          type="button"
                          className="btn-admin-primary"
                          onClick={() => downloadInvoicePDF(createdManualBooking)}
                        >
                          <Download size={16} /> PDF-Rechnung herunterladen
                        </button>

                        {createdManualBooking.guest?.email && (
                          <button
                            type="button"
                            className="btn-admin-secondary"
                            onClick={() => handleResendInvoice(createdManualBooking)}
                            disabled={isResendingInvoice}
                          >
                            {isResendingInvoice ? <RefreshCw size={15} className="spin-icon" /> : <Mail size={15} />}
                            Rechnung per E-Mail senden
                          </button>
                        )}

                        <button
                          type="button"
                          className="btn-admin-secondary"
                          onClick={() => {
                            const target = createdManualBooking;
                            setShowManualBookingModal(false);
                            setCreatedManualBooking(null);
                            handleOpenEditBooking(target);
                          }}
                        >
                          <Edit3 size={15} /> Daten bearbeiten
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn-admin-secondary"
                      onClick={() => {
                        const targetBooking = createdManualBooking;
                        setShowManualBookingModal(false);
                        setCreatedManualBooking(null);
                        handleSelectBookingFromCalendar(targetBooking);
                      }}
                    >
                      <Eye size={15} /> In Buchungsliste öffnen
                    </button>
                    <button
                      type="button"
                      className="btn-admin-primary"
                      onClick={() => { setShowManualBookingModal(false); setCreatedManualBooking(null); }}
                    >
                      <Check size={16} /> Fertig
                    </button>
                  </div>
                </div>
              ) : (
              <form onSubmit={handleSaveManualBooking} className="admin-form">
                <div className="modal-body">
                  {/* Reisedaten & Zimmer */}
                  <div className="manual-booking-section">
                    <h4>1. Reisedaten & Zimmer</h4>
                    <div className="form-grid-2-admin">
                      <div className="form-group-admin">
                        <label>Anreise-Datum *</label>
                        <input 
                          type="date" 
                          value={manualBooking.checkin} 
                          onChange={(e) => {
                            const newIn = e.target.value;
                            setManualBooking(prev => ({ ...prev, checkin: newIn }));
                            updateManualSuggestedPrice(newIn, manualBooking.checkout, manualBooking.countEZ, manualBooking.countDZ);
                          }}
                          required 
                        />
                      </div>
                      <div className="form-group-admin">
                        <label>Abreise-Datum *</label>
                        <input 
                          type="date" 
                          value={manualBooking.checkout} 
                          min={manualBooking.checkin}
                          onChange={(e) => {
                            const newOut = e.target.value;
                            setManualBooking(prev => ({ ...prev, checkout: newOut }));
                            updateManualSuggestedPrice(manualBooking.checkin, newOut, manualBooking.countEZ, manualBooking.countDZ);
                          }}
                          required 
                        />
                      </div>
                    </div>

                    {manualModalAvailability && (
                      <div className="availability-hint-banner">
                        <ShieldCheck size={16} />
                        <span>
                          Freie Zimmer für diesen Zeitraum: 
                          <strong> {manualModalAvailability.einzelzimmer} Einzelzimmer</strong>, 
                          <strong> {manualModalAvailability.doppelzimmer} Doppelzimmer</strong>
                        </span>
                      </div>
                    )}

                    <div className="form-group-admin mt-3">
                      <label style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <DoorOpen size={16} /> Zimmernummer gezielt zuweisen (Zimmer 1–15)
                      </label>
                      <select
                        value={manualBooking.roomNumber}
                        onChange={(e) => {
                          const chosenNum = e.target.value;
                          if (!chosenNum) {
                            setManualBooking(prev => ({ ...prev, roomNumber: '' }));
                          } else {
                            const def = ROOM_DEFINITIONS.find(r => r.number === Number(chosenNum));
                            const newEZ = def?.typeId === 'einzelzimmer' ? 1 : 0;
                            const newDZ = def?.typeId === 'doppelzimmer' ? 1 : 0;
                            setManualBooking(prev => ({
                              ...prev,
                              roomNumber: chosenNum,
                              countEZ: newEZ,
                              countDZ: newDZ,
                              guestsCount: Math.max(1, newEZ * 1 + newDZ * 2)
                            }));
                            updateManualSuggestedPrice(manualBooking.checkin, manualBooking.checkout, newEZ, newDZ);
                          }
                        }}
                      >
                        <option value="">Automatische Zuweisung nach Zimmerkontingent</option>
                        {ROOM_DEFINITIONS.map(def => {
                          const isOccupied = manualOccupiedRooms.includes(def.number);
                          return (
                            <option key={def.number} value={def.number} disabled={isOccupied}>
                              Zimmer {def.number} · {def.typeLabel} {def.accessible ? '♿' : ''} {isOccupied ? '— [Belegt]' : '— [Frei]'}
                            </option>
                          );
                        })}
                      </select>
                      <small className="form-help-text">
                        {manualBooking.roomNumber ? (
                          <span style={{ color: '#059669', fontWeight: 600 }}>
                            Feste Zuweisung aktiv: Zimmer {manualBooking.roomNumber} ({ROOM_DEFINITIONS.find(r => r.number === Number(manualBooking.roomNumber))?.typeLabel})
                          </span>
                        ) : (
                          <span>Standardmäßig wählt das System beim Eintragen automatisch ein freies Zimmer.</span>
                        )}
                      </small>
                    </div>

                    <div className="form-grid-2-admin mt-3">
                      <div className="form-group-admin">
                        <label>Anzahl Einzelzimmer</label>
                        <input 
                          type="number" 
                          min="0" 
                          max="20"
                          value={manualBooking.countEZ} 
                          disabled={Boolean(manualBooking.roomNumber)}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 0;
                            setManualBooking(prev => ({
                              ...prev,
                              countEZ: val,
                              guestsCount: Math.max(1, val * 1 + (Number(prev.countDZ) || 0) * 2)
                            }));
                            updateManualSuggestedPrice(manualBooking.checkin, manualBooking.checkout, val, manualBooking.countDZ);
                          }}
                        />
                      </div>
                      <div className="form-group-admin">
                        <label>Anzahl Doppelzimmer</label>
                        <input 
                          type="number" 
                          min="0" 
                          max="20"
                          value={manualBooking.countDZ} 
                          disabled={Boolean(manualBooking.roomNumber)}
                          onChange={(e) => {
                            const val = parseInt(e.target.value, 10) || 0;
                            setManualBooking(prev => ({
                              ...prev,
                              countDZ: val,
                              guestsCount: Math.max(1, (Number(prev.countEZ) || 0) * 1 + val * 2)
                            }));
                            updateManualSuggestedPrice(manualBooking.checkin, manualBooking.checkout, manualBooking.countEZ, val);
                          }}
                        />
                      </div>
                    </div>

                    <div className="form-group-admin mt-3">
                      <label>Anzahl Personen / Gäste gesamt (für Rechnung)</label>
                      <input
                        type="number"
                        min="1"
                        max="40"
                        value={manualBooking.guestsCount}
                        onChange={(e) => setManualBooking(prev => ({ ...prev, guestsCount: Math.max(1, parseInt(e.target.value, 10) || 1) }))}
                      />
                      <small className="form-help-text">
                        Standard: 1 pro Einzelzimmer, 2 pro Doppelzimmer (z. B. auf 1 setzen bei Einzelnutzung eines Doppelzimmers).
                      </small>
                    </div>
                  </div>

                  {/* Gastdaten */}
                  <div className="manual-booking-section mt-3">
                    <h4>2. Gastdaten & Rechnungsanschrift</h4>
                    <div className="form-grid-2-admin">
                      <div className="form-group-admin">
                        <label>Vorname *</label>
                        <input 
                          type="text" 
                          placeholder="z. B. Max"
                          value={manualBooking.firstName}
                          onChange={(e) => setManualBooking({ ...manualBooking, firstName: e.target.value })}
                          required
                        />
                      </div>
                      <div className="form-group-admin">
                        <label>Nachname *</label>
                        <input 
                          type="text" 
                          placeholder="z. B. Mustermann"
                          value={manualBooking.lastName}
                          onChange={(e) => setManualBooking({ ...manualBooking, lastName: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    <div className="form-grid-2-admin">
                      <div className="form-group-admin">
                        <label>Telefonnummer</label>
                        <input 
                          type="text" 
                          placeholder="z. B. 0176 12345678"
                          value={manualBooking.phone}
                          onChange={(e) => setManualBooking({ ...manualBooking, phone: e.target.value })}
                        />
                      </div>
                      <div className="form-group-admin">
                        <label>E-Mail-Adresse (für Rechnung)</label>
                        <input 
                          type="email" 
                          placeholder="gast@beispiel.de"
                          value={manualBooking.email}
                          onChange={(e) => setManualBooking({ ...manualBooking, email: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="manual-subsection-divider">
                      <span className="manual-subsection-title">Rechnungsanschrift</span>
                      <div className="form-grid-2-admin">
                        <div className="form-group-admin">
                          <label>Firma / Organisation (optional)</label>
                          <input 
                            type="text" 
                            placeholder="z. B. STRABAG AG"
                            value={manualBooking.company}
                            onChange={(e) => setManualBooking({ ...manualBooking, company: e.target.value })}
                          />
                        </div>
                        <div className="form-group-admin">
                          <label>Adresszusatz / Abteilung (optional)</label>
                          <input 
                            type="text" 
                            placeholder="z. B. Direktion Brückenbau"
                            value={manualBooking.addressExtra}
                            onChange={(e) => setManualBooking({ ...manualBooking, addressExtra: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="form-group-admin">
                        <label>Straße & Hausnummer</label>
                        <input 
                          type="text" 
                          placeholder="z. B. Musterstraße 12a"
                          value={manualBooking.street}
                          onChange={(e) => setManualBooking({ ...manualBooking, street: e.target.value })}
                        />
                      </div>

                      <div className="form-grid-2-admin">
                        <div className="form-group-admin">
                          <label>PLZ</label>
                          <input 
                            type="text" 
                            placeholder="z. B. 31535"
                            value={manualBooking.zip}
                            onChange={(e) => setManualBooking({ ...manualBooking, zip: e.target.value })}
                          />
                        </div>
                        <div className="form-group-admin">
                          <label>Stadt / Ort</label>
                          <input 
                            type="text" 
                            placeholder="z. B. Neustadt am Rübenberge"
                            value={manualBooking.city}
                            onChange={(e) => setManualBooking({ ...manualBooking, city: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="form-group-admin">
                        <label>Land (Standard: Deutschland)</label>
                        <input 
                          type="text" 
                          placeholder="Deutschland"
                          value={manualBooking.country}
                          onChange={(e) => setManualBooking({ ...manualBooking, country: e.target.value })}
                        />
                      </div>
                    </div>

                    <div className="manual-subsection-divider">
                      <span className="manual-subsection-title">Rechnungs-Referenz (optional)</span>
                      <div className="form-grid-2-admin">
                        <div className="form-group-admin">
                          <label>Bezeichnung</label>
                          <select
                            value={manualBooking.referenceLabel}
                            onChange={(e) => setManualBooking({ ...manualBooking, referenceLabel: e.target.value })}
                          >
                            <option value="Ihre Referenz">Ihre Referenz</option>
                            <option value="Ihre Bestellnummer">Ihre Bestellnummer</option>
                            <option value="Kostenstelle / Projekt">Kostenstelle / Projekt</option>
                          </select>
                        </div>
                        <div className="form-group-admin">
                          <label>Referenz- / Bestellnummer</label>
                          <input 
                            type="text" 
                            placeholder="z. B. PO-2026-4812"
                            value={manualBooking.referenceValue}
                            onChange={(e) => setManualBooking({ ...manualBooking, referenceValue: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Zahlung & Preis */}
                  <div className="manual-booking-section mt-3">
                    <h4>3. Abrechnung & Zahlungsstatus</h4>
                    
                    <div className="form-group-admin">
                      <label>Zahlungsstatus</label>
                      <div className="payment-toggle-group">
                        <label className={`payment-toggle-btn ${manualBooking.paymentStatus === 'paid' ? 'active-green' : ''}`}>
                          <input 
                            type="radio" 
                            name="paymentStatus" 
                            checked={manualBooking.paymentStatus === 'paid'}
                            onChange={() => setManualBooking(prev => ({ 
                              ...prev, 
                              paymentStatus: 'paid',
                              paymentMethod: prev.paymentMethod && prev.paymentMethod !== 'pending' ? prev.paymentMethod : 'bar'
                            }))}
                          />
                          <span>✓ Bereits bezahlt</span>
                        </label>

                        <label className={`payment-toggle-btn ${manualBooking.paymentStatus === 'pending' ? 'active-amber' : ''}`}>
                          <input 
                            type="radio" 
                            name="paymentStatus" 
                            checked={manualBooking.paymentStatus === 'pending'}
                            onChange={() => setManualBooking(prev => ({ 
                              ...prev, 
                              paymentStatus: 'pending',
                              paymentMethod: 'pending'
                            }))}
                          />
                          <span>⏳ Nicht bezahlt (Offen)</span>
                        </label>
                      </div>
                    </div>

                    <div className="form-grid-2-admin mt-2">
                      <div className="form-group-admin">
                        <label>Zahlungsart</label>
                        {manualBooking.paymentStatus === 'pending' ? (
                          <div className="payment-method-locked-hint">
                            <span className="badge-locked">
                              ⏳ Keine Auswahl möglich (Zahlung noch offen)
                            </span>
                            <small className="form-help-muted">
                              Wird erst erfasst, sobald der Gast vor Ort oder per Überweisung bezahlt.
                            </small>
                          </div>
                        ) : (
                          <select 
                            value={manualBooking.paymentMethod}
                            onChange={(e) => setManualBooking({ ...manualBooking, paymentMethod: e.target.value })}
                          >
                            <option value="bar">Barzahlung vor Ort</option>
                            <option value="ec">EC-Karte / Terminal vor Ort</option>
                            <option value="ueberweisung">Banküberweisung</option>
                            <option value="rechnung">Rechnung auf Ziel</option>
                            <option value="online">Online bezahlt</option>
                          </select>
                        )}
                      </div>

                      <div className="form-group-admin">
                        <label>Gesamtpreis in € (frei anpassbar)</label>
                        <div className="input-euro">
                          <input 
                            type="number" 
                            step="0.01"
                            value={manualBooking.customPrice}
                            onChange={(e) => setManualBooking({ ...manualBooking, customPrice: e.target.value })}
                            required
                          />
                          <span>€</span>
                        </div>
                        {(() => {
                          const useTax = manualBooking.includeCityTax !== false;
                          const previewSplit = splitTotalWithCityTax(
                            Number(manualBooking.customPrice || 0),
                            useTax ? (settings.cityTaxRate ?? 4) : 0,
                            settings.taxRate ?? 7
                          );
                          const nightsCount = (manualBooking.checkin && manualBooking.checkout && manualBooking.checkout > manualBooking.checkin)
                            ? Math.max(1, Math.ceil((new Date(manualBooking.checkout) - new Date(manualBooking.checkin)) / 86400000))
                            : 1;
                          return (
                            <div style={{ marginTop: '0.45rem', fontSize: '0.78rem', color: '#475569' }}>
                              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 500, marginBottom: '0.25rem' }}>
                                <input
                                  type="checkbox"
                                  checked={useTax}
                                  onChange={(e) => {
                                    const checked = e.target.checked;
                                    setManualBooking(prev => ({ ...prev, includeCityTax: checked }));
                                    updateManualSuggestedPrice(manualBooking.checkin, manualBooking.checkout, manualBooking.countEZ, manualBooking.countDZ, checked);
                                  }}
                                />
                                <span>Beherbergungssteuer ({settings.cityTaxRate ?? 4} % auf Netto) ausweisen</span>
                              </label>
                              {Number(manualBooking.customPrice || 0) > 0 && (
                                <small className="form-help-muted" style={{ display: 'block', color: '#0f2b5c' }}>
                                  {(Number(manualBooking.customPrice || 0) / nightsCount).toFixed(2)} € / Nacht ({nightsCount} {nightsCount === 1 ? 'Nacht' : 'Nächte'})
                                  {useTax ? ` · Zimmeranteil: ${previewSplit.lodgingGross.toFixed(2)} € · Beherbergungssteuer: ${previewSplit.cityTaxGross.toFixed(2)} €` : ''}
                                </small>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="form-group-admin mt-2">
                      <label>Interne Notiz / Bemerkung</label>
                      <textarea 
                        rows="2"
                        placeholder="z. B. Spätanreise nach 21 Uhr, Stammkunde, Parkplatz gewünscht..."
                        value={manualBooking.notes}
                        onChange={(e) => setManualBooking({ ...manualBooking, notes: e.target.value })}
                      ></textarea>
                    </div>
                  </div>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn-admin-secondary" onClick={() => { setShowManualBookingModal(false); setCreatedManualBooking(null); }}>
                    Abbrechen
                  </button>
                  <button type="submit" className="btn-admin-primary">
                    <Check size={16} /> Speichern & Rechnung erstellen
                  </button>
                </div>
              </form>
              )}
            </motion.div>
          </div>
        )}

        {/* MODAL: BUCHUNG & RECHNUNG NACHTRÄGLICH BEARBEITEN */}
        {editingBooking && (
          <div className="admin-modal-backdrop" onClick={() => { setEditingBooking(null); setEditedSavedBooking(null); }}>
            <motion.div
              className="admin-modal-card modal-large"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="modal-header">
                <div>
                  <span className="modal-badge">
                    {editedSavedBooking
                      ? (editedSavedBooking.invoiceNumber || editedSavedBooking.bookingNumber)
                      : `${editingBooking.bookingNumber}${editingBooking.invoiceNumber ? ` · ${editingBooking.invoiceNumber}` : ''}`}
                  </span>
                  <h3>{editedSavedBooking ? 'Buchung & PDF aktualisiert' : 'Buchung & Rechnung bearbeiten'}</h3>
                </div>
                <button className="modal-close" onClick={() => { setEditingBooking(null); setEditedSavedBooking(null); }}>×</button>
              </div>

              {editedSavedBooking ? (
                <div className="admin-form">
                  <div className="modal-body">
                    <div className="manual-created-success-box">
                      <div className="manual-created-banner">
                        <CheckCircle2 size={24} style={{ flexShrink: 0, marginTop: '2px' }} />
                        <div>
                          <h4>Änderungen erfolgreich gespeichert!</h4>
                          <p>
                            Alle Buchungsdaten wurden aktualisiert. Beim Herunterladen oder erneuten Versenden wird automatisch eine neue PDF-Rechnung (<strong>{editedSavedBooking.invoiceNumber || editedSavedBooking.bookingNumber}</strong>) mit dem aktuellen Stand erstellt.
                          </p>
                        </div>
                      </div>

                      <div className="manual-created-summary-grid">
                        <div className="exp-field-row">
                          <span className="exp-label">Buchungs-Nr.:</span>
                          <span className="exp-val font-mono"><strong>{editedSavedBooking.bookingNumber}</strong></span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Rechnungs-Nr.:</span>
                          <span className="exp-val font-mono"><strong>{editedSavedBooking.invoiceNumber || '-'}</strong></span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Gast / Firma:</span>
                          <span className="exp-val">
                            <strong>{editedSavedBooking.guest?.firstName} {editedSavedBooking.guest?.lastName}</strong>
                            {editedSavedBooking.guest?.company ? ` (${editedSavedBooking.guest.company})` : ''}
                          </span>
                        </div>
                        {(editedSavedBooking.guest?.street || editedSavedBooking.guest?.city) && (
                          <div className="exp-field-row">
                            <span className="exp-label">Rechnungsanschrift:</span>
                            <span className="exp-val">
                              {editedSavedBooking.guest?.street ? `${editedSavedBooking.guest.street}, ` : ''}
                              {editedSavedBooking.guest?.zip || ''} {editedSavedBooking.guest?.city || ''}
                              {editedSavedBooking.guest?.country && editedSavedBooking.guest.country.trim().toLowerCase() !== 'deutschland'
                                ? `, ${editedSavedBooking.guest.country.trim()}`
                                : ''}
                            </span>
                          </div>
                        )}
                        <div className="exp-field-row">
                          <span className="exp-label">Zeitraum:</span>
                          <span className="exp-val">
                            {new Date(editedSavedBooking.checkin).toLocaleDateString('de-DE')} – {new Date(editedSavedBooking.checkout).toLocaleDateString('de-DE')} ({editedSavedBooking.nights} {editedSavedBooking.nights === 1 ? 'Nacht' : 'Nächte'})
                          </span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Zimmer:</span>
                          <span className="exp-val">
                            {(editedSavedBooking.rooms || []).map(r => `${r.roomNumber ? `Zimmer ${r.roomNumber} (${r.name})` : r.name} · ${r.guests || 1} P.`).join(', ')}
                          </span>
                        </div>
                        <div className="exp-field-row">
                          <span className="exp-label">Gesamtbetrag (brutto):</span>
                          <span className="exp-val exp-price-highlight">{Number(editedSavedBooking.totalPrice || 0).toFixed(2)} €</span>
                        </div>
                        {Number(editedSavedBooking.cityTaxGross || 0) > 0 && (
                          <div className="exp-field-row">
                            <span className="exp-label">Davon Beherbergungssteuer ({editedSavedBooking.cityTaxRate || 4} %):</span>
                            <span className="exp-val text-muted">{Number(editedSavedBooking.cityTaxGross).toFixed(2)} €</span>
                          </div>
                        )}
                      </div>

                      <div className="manual-created-actions-row">
                        <button
                          type="button"
                          className="btn-admin-primary"
                          onClick={() => downloadInvoicePDF(editedSavedBooking)}
                        >
                          <Download size={16} /> Aktualisierte PDF-Rechnung herunterladen
                        </button>

                        {editedSavedBooking.guest?.email && (
                          <button
                            type="button"
                            className="btn-admin-secondary"
                            onClick={() => handleResendInvoice(editedSavedBooking)}
                            disabled={isResendingInvoice}
                          >
                            {isResendingInvoice ? <RefreshCw size={15} className="spin-icon" /> : <Mail size={15} />}
                            Aktualisierte Rechnung per E-Mail senden
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn-admin-secondary"
                      onClick={() => handleOpenEditBooking(editedSavedBooking)}
                    >
                      <Edit3 size={15} /> Weiter bearbeiten
                    </button>
                    <button
                      type="button"
                      className="btn-admin-primary"
                      onClick={() => { setEditingBooking(null); setEditedSavedBooking(null); }}
                    >
                      <Check size={16} /> Fertig
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSaveEditedBooking} className="admin-form">
                  <div className="modal-body">
                    <div className="availability-hint-banner" style={{ marginBottom: '1rem', background: '#f8fafc', borderColor: '#cbd5e1', color: '#334155' }}>
                      <FileText size={16} style={{ flexShrink: 0 }} />
                      <span>
                        Rechnungs-Nr. <strong>{editingBooking.invoiceNumber || editingBooking.bookingNumber}</strong> bleibt erhalten. Nach dem Speichern erzeugt jeder PDF-Download automatisch die aktualisierte Rechnung.
                      </span>
                    </div>

                    {/* 1. Zeitraum & Zimmer */}
                    <div className="manual-booking-section">
                      <h4>1. Reisedaten & Zimmer</h4>
                      <div className="form-grid-2-admin">
                        <div className="form-group-admin">
                          <label>Anreise-Datum *</label>
                          <input
                            type="date"
                            value={editingBooking.checkin}
                            onChange={(e) => setEditingBooking(prev => ({ ...prev, checkin: e.target.value }))}
                            required
                          />
                        </div>
                        <div className="form-group-admin">
                          <label>Abreise-Datum *</label>
                          <input
                            type="date"
                            value={editingBooking.checkout}
                            min={editingBooking.checkin}
                            onChange={(e) => setEditingBooking(prev => ({ ...prev, checkout: e.target.value }))}
                            required
                          />
                        </div>
                      </div>

                      {editModalAvailability && (
                        <div className="availability-hint-banner">
                          <ShieldCheck size={16} />
                          <span>
                            Verfügbar in diesem Zeitraum (inkl. dieser Buchung):
                            <strong> {editModalAvailability.einzelzimmer} Einzelzimmer</strong>,
                            <strong> {editModalAvailability.doppelzimmer} Doppelzimmer</strong>
                          </span>
                        </div>
                      )}

                      <div className="edit-rooms-stack mt-3">
                        {editingBooking.rooms.map((slot, sIdx) => {
                          const occupiedOtherSlots = editingBooking.rooms
                            .filter((other, idx) => idx !== sIdx && other.roomNumber)
                            .map(other => Number(other.roomNumber));
                          const occupiedForSlot = new Set([...editOccupiedRooms, ...occupiedOtherSlots]);

                          return (
                            <div key={sIdx} className="edit-room-slot-card">
                              <div className="edit-room-slot-header">
                                <span>
                                  <DoorOpen size={14} style={{ verticalAlign: 'middle', marginRight: '5px' }} />
                                  Zimmer-Position {sIdx + 1}
                                </span>
                                {editingBooking.rooms.length > 1 && (
                                  <button
                                    type="button"
                                    className="btn-edit-remove-room"
                                    onClick={() => setEditingBooking(prev => ({
                                      ...prev,
                                      rooms: prev.rooms.filter((_, idx) => idx !== sIdx)
                                    }))}
                                  >
                                    Entfernen
                                  </button>
                                )}
                              </div>

                              <div className="edit-room-slot-grid">
                                <div className="form-group-admin">
                                  <label>Kategorie</label>
                                  <select
                                    value={slot.typeId}
                                    onChange={(e) => {
                                      const newType = e.target.value;
                                      setEditingBooking(prev => ({
                                        ...prev,
                                        rooms: prev.rooms.map((item, idx) => {
                                          if (idx !== sIdx) return item;
                                          const curDef = item.roomNumber
                                            ? ROOM_DEFINITIONS.find(r => r.number === Number(item.roomNumber))
                                            : null;
                                          const keepRoom = curDef && curDef.typeId === newType ? item.roomNumber : '';
                                          return {
                                            ...item,
                                            typeId: newType,
                                            roomNumber: keepRoom,
                                            accessible: keepRoom === '2',
                                            guests: newType === 'einzelzimmer' ? 1 : Math.max(1, Number(item.guests) || 2)
                                          };
                                        })
                                      }));
                                    }}
                                  >
                                    <option value="einzelzimmer">Einzelzimmer</option>
                                    <option value="doppelzimmer">Doppelzimmer</option>
                                  </select>
                                </div>

                                <div className="form-group-admin">
                                  <label>Zimmernummer (1–15)</label>
                                  <select
                                    value={slot.roomNumber}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const rnDef = val ? ROOM_DEFINITIONS.find(r => r.number === Number(val)) : null;
                                      setEditingBooking(prev => ({
                                        ...prev,
                                        rooms: prev.rooms.map((item, idx) => {
                                          if (idx !== sIdx) return item;
                                          return {
                                            ...item,
                                            roomNumber: val,
                                            typeId: rnDef ? rnDef.typeId : item.typeId,
                                            accessible: rnDef ? Boolean(rnDef.accessible) : false,
                                            guests: rnDef?.typeId === 'einzelzimmer' ? 1 : item.guests
                                          };
                                        })
                                      }));
                                    }}
                                  >
                                    <option value="">Automatisch zuweisen</option>
                                    {ROOM_DEFINITIONS.map(def => {
                                      const isTaken = occupiedForSlot.has(def.number) && Number(slot.roomNumber) !== def.number;
                                      return (
                                        <option key={def.number} value={String(def.number)} disabled={isTaken}>
                                          Zimmer {def.number} · {def.typeLabel} {def.accessible ? '♿' : ''} {isTaken ? '— [Belegt]' : '— [Frei]'}
                                        </option>
                                      );
                                    })}
                                  </select>
                                </div>

                                <div className="form-group-admin">
                                  <label>Gäste</label>
                                  <input
                                    type="number"
                                    min="1"
                                    max="4"
                                    value={slot.guests}
                                    onChange={(e) => {
                                      const gVal = Math.max(1, parseInt(e.target.value, 10) || 1);
                                      setEditingBooking(prev => ({
                                        ...prev,
                                        rooms: prev.rooms.map((item, idx) => idx === sIdx ? { ...item, guests: gVal } : item)
                                      }));
                                    }}
                                  />
                                </div>
                              </div>
                            </div>
                          );
                        })}

                        <button
                          type="button"
                          className="btn-admin-secondary mt-2"
                          style={{ alignSelf: 'flex-start' }}
                          onClick={() => setEditingBooking(prev => ({
                            ...prev,
                            rooms: [...prev.rooms, { typeId: 'einzelzimmer', roomNumber: '', accessible: false, guests: 1 }]
                          }))}
                        >
                          <Plus size={14} /> Weiteres Zimmer hinzufügen
                        </button>
                      </div>
                    </div>

                    {/* 2. Gast- & Rechnungsanschrift */}
                    <div className="manual-booking-section mt-3">
                      <h4>2. Gastdaten & Rechnungsanschrift</h4>
                      <div className="form-grid-2-admin">
                        <div className="form-group-admin">
                          <label>Vorname *</label>
                          <input
                            type="text"
                            value={editingBooking.firstName}
                            onChange={(e) => setEditingBooking({ ...editingBooking, firstName: e.target.value })}
                            required
                          />
                        </div>
                        <div className="form-group-admin">
                          <label>Nachname *</label>
                          <input
                            type="text"
                            value={editingBooking.lastName}
                            onChange={(e) => setEditingBooking({ ...editingBooking, lastName: e.target.value })}
                            required
                          />
                        </div>
                      </div>

                      <div className="form-grid-2-admin">
                        <div className="form-group-admin">
                          <label>Telefonnummer</label>
                          <input
                            type="text"
                            value={editingBooking.phone}
                            onChange={(e) => setEditingBooking({ ...editingBooking, phone: e.target.value })}
                          />
                        </div>
                        <div className="form-group-admin">
                          <label>E-Mail-Adresse (für Rechnung)</label>
                          <input
                            type="email"
                            value={editingBooking.email}
                            onChange={(e) => setEditingBooking({ ...editingBooking, email: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="manual-subsection-divider">
                        <span className="manual-subsection-title">Rechnungsanschrift</span>
                        <div className="form-grid-2-admin">
                          <div className="form-group-admin">
                            <label>Firma / Organisation (optional)</label>
                            <input
                              type="text"
                              placeholder="z. B. STRABAG AG"
                              value={editingBooking.company}
                              onChange={(e) => setEditingBooking({ ...editingBooking, company: e.target.value })}
                            />
                          </div>
                          <div className="form-group-admin">
                            <label>Adresszusatz / Abteilung (optional)</label>
                            <input
                              type="text"
                              placeholder="z. B. Direktion Brückenbau"
                              value={editingBooking.addressExtra}
                              onChange={(e) => setEditingBooking({ ...editingBooking, addressExtra: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="form-group-admin">
                          <label>Straße & Hausnummer</label>
                          <input
                            type="text"
                            placeholder="z. B. Musterstraße 12a"
                            value={editingBooking.street}
                            onChange={(e) => setEditingBooking({ ...editingBooking, street: e.target.value })}
                          />
                        </div>

                        <div className="form-grid-2-admin">
                          <div className="form-group-admin">
                            <label>PLZ</label>
                            <input
                              type="text"
                              placeholder="z. B. 31535"
                              value={editingBooking.zip}
                              onChange={(e) => setEditingBooking({ ...editingBooking, zip: e.target.value })}
                            />
                          </div>
                          <div className="form-group-admin">
                            <label>Stadt / Ort</label>
                            <input
                              type="text"
                              placeholder="z. B. Neustadt am Rübenberge"
                              value={editingBooking.city}
                              onChange={(e) => setEditingBooking({ ...editingBooking, city: e.target.value })}
                            />
                          </div>
                        </div>

                        <div className="form-group-admin">
                          <label>Land (Standard: Deutschland)</label>
                          <input
                            type="text"
                            placeholder="Deutschland"
                            value={editingBooking.country}
                            onChange={(e) => setEditingBooking({ ...editingBooking, country: e.target.value })}
                          />
                        </div>
                      </div>

                      <div className="manual-subsection-divider">
                        <span className="manual-subsection-title">Rechnungs-Referenz (optional)</span>
                        <div className="form-grid-2-admin">
                          <div className="form-group-admin">
                            <label>Bezeichnung</label>
                            <select
                              value={editingBooking.referenceLabel}
                              onChange={(e) => setEditingBooking({ ...editingBooking, referenceLabel: e.target.value })}
                            >
                              <option value="Ihre Referenz">Ihre Referenz</option>
                              <option value="Ihre Bestellnummer">Ihre Bestellnummer</option>
                              <option value="Kostenstelle / Projekt">Kostenstelle / Projekt</option>
                            </select>
                          </div>
                          <div className="form-group-admin">
                            <label>Referenz- / Bestellnummer</label>
                            <input
                              type="text"
                              placeholder="z. B. PO-2026-4812"
                              value={editingBooking.referenceValue}
                              onChange={(e) => setEditingBooking({ ...editingBooking, referenceValue: e.target.value })}
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 3. Abrechnung & Zahlungsstatus */}
                    <div className="manual-booking-section mt-3">
                      <h4>3. Abrechnung & Zahlungsstatus</h4>

                      <div className="form-group-admin">
                        <label>Zahlungsstatus</label>
                        <div className="payment-toggle-group">
                          <label className={`payment-toggle-btn ${editingBooking.paymentStatus === 'paid' ? 'active-green' : ''}`}>
                            <input
                              type="radio"
                              name="editPaymentStatus"
                              checked={editingBooking.paymentStatus === 'paid'}
                              onChange={() => setEditingBooking(prev => ({
                                ...prev,
                                paymentStatus: 'paid',
                                paymentMethod: prev.paymentMethod === 'pending' ? 'bar' : prev.paymentMethod
                              }))}
                            />
                            <CheckCircle2 size={16} /> Bezahlt
                          </label>
                          <label className={`payment-toggle-btn ${editingBooking.paymentStatus === 'pending' ? 'active-amber' : ''}`}>
                            <input
                              type="radio"
                              name="editPaymentStatus"
                              checked={editingBooking.paymentStatus === 'pending'}
                              onChange={() => setEditingBooking(prev => ({ ...prev, paymentStatus: 'pending' }))}
                            />
                            <Clock size={16} /> Zahlung offen (Rechnung / vor Ort)
                          </label>
                        </div>
                      </div>

                      <div className="form-grid-2-admin mt-2">
                        <div className="form-group-admin">
                          <label>Zahlungsart</label>
                          {editingBooking.paymentStatus === 'pending' ? (
                            <div className="payment-method-locked-hint">
                              <span className="badge-locked">⏳ Zahlung noch offen</span>
                              <small className="form-help-muted">
                                Auf der Rechnung erscheint „Zahlung offen“.
                              </small>
                            </div>
                          ) : (
                            <select
                              value={editingBooking.paymentMethod}
                              onChange={(e) => setEditingBooking({ ...editingBooking, paymentMethod: e.target.value })}
                            >
                              <option value="bar">Barzahlung vor Ort</option>
                              <option value="ec">EC-Karte / Terminal vor Ort</option>
                              <option value="ueberweisung">Banküberweisung</option>
                              <option value="rechnung">Rechnung auf Ziel</option>
                              <option value="online">Online bezahlt</option>
                            </select>
                          )}
                        </div>

                        <div className="form-group-admin">
                          <label>Gesamtbetrag in € (brutto)</label>
                          <div className="input-euro">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={editingBooking.totalPrice}
                              onChange={(e) => setEditingBooking({ ...editingBooking, totalPrice: e.target.value })}
                              required
                            />
                            <span>€</span>
                          </div>
                          {(() => {
                            const useTax = Boolean(editingBooking.includeCityTax);
                            const taxRatePct = editingBooking.cityTaxRate || settings.cityTaxRate || 4;
                            const previewSplit = splitTotalWithCityTax(
                              Number(editingBooking.totalPrice || 0),
                              useTax ? taxRatePct : 0,
                              settings.taxRate ?? 7
                            );
                            const suggestedStd = calculateStandardTotalForSlots(
                              editingBooking.checkin,
                              editingBooking.checkout,
                              editingBooking.rooms,
                              useTax,
                              taxRatePct
                            );
                            const differsFromStd = Math.abs(Number(editingBooking.totalPrice || 0) - suggestedStd) > 0.01;
                            const nightsCount = (editingBooking.checkin && editingBooking.checkout && editingBooking.checkout > editingBooking.checkin)
                              ? Math.max(1, Math.ceil((new Date(editingBooking.checkout) - new Date(editingBooking.checkin)) / 86400000))
                              : 1;

                            return (
                              <div style={{ marginTop: '0.45rem', fontSize: '0.78rem', color: '#475569' }}>
                                <label style={{ display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer', fontWeight: 500, marginBottom: '0.3rem' }}>
                                  <input
                                    type="checkbox"
                                    checked={useTax}
                                    onChange={(e) => setEditingBooking(prev => ({ ...prev, includeCityTax: e.target.checked }))}
                                  />
                                  <span>Beherbergungssteuer ({taxRatePct} % auf Netto) ausweisen</span>
                                </label>
                                {Number(editingBooking.totalPrice || 0) > 0 && (
                                  <small className="form-help-muted" style={{ display: 'block', color: '#0f2b5c', marginBottom: differsFromStd ? '0.4rem' : 0 }}>
                                    {(Number(editingBooking.totalPrice || 0) / nightsCount).toFixed(2)} € / Nacht ({nightsCount} {nightsCount === 1 ? 'Nacht' : 'Nächte'})
                                    {useTax ? ` · Zimmeranteil: ${previewSplit.lodgingGross.toFixed(2)} € · Beherbergungssteuer: ${previewSplit.cityTaxGross.toFixed(2)} €` : ''}
                                  </small>
                                )}
                                {differsFromStd && (
                                  <button
                                    type="button"
                                    className="btn-edit-recalc"
                                    onClick={() => setEditingBooking(prev => ({ ...prev, totalPrice: suggestedStd.toFixed(2) }))}
                                  >
                                    <RefreshCw size={12} /> Regulären Systemtarif übernehmen ({suggestedStd.toFixed(2)} €)
                                  </button>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>

                      <div className="form-group-admin mt-2">
                        <label>Interne Notiz / Bemerkung</label>
                        <textarea
                          rows="2"
                          value={editingBooking.notes}
                          onChange={(e) => setEditingBooking({ ...editingBooking, notes: e.target.value })}
                        ></textarea>
                      </div>
                    </div>
                  </div>

                  <div className="modal-footer">
                    <button
                      type="button"
                      className="btn-admin-secondary"
                      onClick={() => { setEditingBooking(null); setEditedSavedBooking(null); }}
                    >
                      Abbrechen
                    </button>
                    <button type="submit" className="btn-admin-primary">
                      <Check size={16} /> Änderungen speichern
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
