/**
 * Central Reactive Store for Hostel Neustadt
 * Handles:
 * - Cross-device synchronization via /api/store (Local JSON server & Cloudflare KV)
 * - Room inventory & real-time overbooking protection
 * - Dynamic tiered pricing (1-3 days, 4-6 days, 7+ days) & Sonderkonditionen / Messezeiten
 * - Strictly sequential invoice numbering per year (RE-YYYY-0001)
 * - Booking creation, cancellation & DIN 5008 invoice generation
 */

const STORAGE_KEYS = {
  INVENTORY: 'hostel_inventory_v2',
  PRICING: 'hostel_pricing_v2',
  CUSTOM_PERIODS: 'hostel_custom_periods_v2',
  BOOKINGS: 'hostel_bookings_v2',
  SETTINGS: 'hostel_settings_v2',
  HOLDS: 'hostel_holds_v2',
  ROOM_BLOCKS: 'hostel_room_blocks_v1'
};

export const ROOM_DEFINITIONS = [
  { number: 1, typeId: 'einzelzimmer', name: 'Zimmer 1', typeLabel: 'Einzelzimmer', accessible: false },
  { number: 2, typeId: 'einzelzimmer', name: 'Zimmer 2', typeLabel: 'Einzelzimmer (Barrierefrei ♿)', accessible: true },
  { number: 3, typeId: 'doppelzimmer', name: 'Zimmer 3', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 4, typeId: 'doppelzimmer', name: 'Zimmer 4', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 5, typeId: 'doppelzimmer', name: 'Zimmer 5', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 6, typeId: 'doppelzimmer', name: 'Zimmer 6', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 7, typeId: 'doppelzimmer', name: 'Zimmer 7', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 8, typeId: 'doppelzimmer', name: 'Zimmer 8', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 9, typeId: 'doppelzimmer', name: 'Zimmer 9', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 10, typeId: 'doppelzimmer', name: 'Zimmer 10', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 11, typeId: 'doppelzimmer', name: 'Zimmer 11', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 12, typeId: 'doppelzimmer', name: 'Zimmer 12', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 13, typeId: 'doppelzimmer', name: 'Zimmer 13', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 14, typeId: 'doppelzimmer', name: 'Zimmer 14', typeLabel: 'Doppelzimmer', accessible: false },
  { number: 15, typeId: 'einzelzimmer', name: 'Zimmer 15', typeLabel: 'Einzelzimmer', accessible: false }
];

const DEFAULT_INVENTORY = {
  einzelzimmer: 3, // Zimmer 1, Zimmer 2 (Barrierefrei), Zimmer 15
  doppelzimmer: 12 // Zimmer 3 bis 14
};

const DEFAULT_PRICING = {
  einzelzimmer: {
    tier1_3: 70,   // 1-3 Tage
    tier4_6: 65,   // 4-6 Tage
    tier7plus: 60  // ab 7 Tage
  },
  doppelzimmer: {
    tier1_3: 100,  // 1-3 Tage
    tier4_6: 90,   // 4-6 Tage
    tier7plus: 80  // ab 7 Tage
  }
};

const DEFAULT_CUSTOM_PERIODS = [
  {
    id: 'period-eurotier-2026',
    name: 'EuroTier & EnergyDecentral 2026',
    startDate: '2026-11-10',
    endDate: '2026-11-14',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Weltleitmesse für Tierhaltung & dezentrale Energie (10.–13.11., Abreise 14.11.)'
  },
  {
    id: 'period-passion-pferd-2026',
    name: 'Passion Pferd 2026 (inkl. Legal Tech Summit)',
    startDate: '2026-12-03',
    endDate: '2026-12-07',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Europas größte Messe für Reiten, Jagen, Angeln (03.–06.12., Abreise 07.12.)'
  },
  {
    id: 'period-abf-procare-2027',
    name: 'ABF & Pro Care 2027',
    startDate: '2027-02-10',
    endDate: '2027-02-15',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Norddeutschlands größte Freizeit- & Pflegemesse (10.–14.02., Abreise 15.02.)'
  },
  {
    id: 'period-didacta-2027',
    name: 'didacta Hannover 2027',
    startDate: '2027-02-23',
    endDate: '2027-02-28',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Europäische Leitmesse für Bildung & Erziehung (23.–27.02., Abreise 28.02.)'
  },
  {
    id: 'period-tire-technology-2027',
    name: 'Tire Technology Expo 2027',
    startDate: '2027-03-02',
    endDate: '2027-03-05',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Internationale Fachmesse für Reifentechnologie (02.–04.03., Abreise 05.03.)'
  },
  {
    id: 'period-dsei-germany-2027',
    name: 'DSEI Germany 2027',
    startDate: '2027-03-09',
    endDate: '2027-03-13',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Sicherheits- & Verteidigungsmesse (09.–12.03., Abreise 13.03.)'
  },
  {
    id: 'period-hannover-messe-2027',
    name: 'HANNOVER MESSE 2027',
    startDate: '2027-04-05',
    endDate: '2027-04-09',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Weltleitmesse der Industrie (05.–08.04., Abreise 09.04.)'
  },
  {
    id: 'period-ligna-2027',
    name: 'LIGNA Hannover 2027',
    startDate: '2027-05-10',
    endDate: '2027-05-15',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Weltleitmesse für Forst- & Holzindustrie (10.–14.05., Abreise 15.05.)'
  },
  {
    id: 'period-itma-2027',
    name: 'ITMA 2027',
    startDate: '2027-09-16',
    endDate: '2027-09-23',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Weltleitmesse für Textiltechnologie (16.–22.09., Abreise 23.09.)'
  },
  {
    id: 'period-agritechnica-2027',
    name: 'AGRITECHNICA Hannover 2027',
    startDate: '2027-11-10',
    endDate: '2027-11-21',
    priceEZ: 140,
    priceDZ: 200,
    active: true,
    note: 'Weltleitmesse für Landtechnik (inkl. Aufbau ab 10.11., Messe 14.–20.11., Abreise 21.11.)'
  },
  {
    id: 'period-hannover-messe-2026',
    name: 'Hannover Messe 2026',
    startDate: '2026-04-20',
    endDate: '2026-04-24',
    priceEZ: 125,
    priceDZ: 165,
    active: false,
    note: 'Vergangener Messezeitraum 2026'
  },
  {
    id: 'period-iaa-2026',
    name: 'IAA Transportation 2026',
    startDate: '2026-09-15',
    endDate: '2026-09-20',
    priceEZ: 110,
    priceDZ: 145,
    active: false,
    note: 'Vergangener Messezeitraum 2026'
  }
];

const DEFAULT_SETTINGS = {
  hostEmail: 'vermietung@bh-am-ruebenberge.de',
  hotelName: 'Hostel Neustadt',
  companyName: 'Eigentümergemeinschaft GbR Ahmed Bagari und Corinna Pasqualini',
  hotelAddress: 'Bertha-Sicius-Str. 6 a und b, 31535 Neustadt am Rübenberge',
  hotelPhone: '+49 172 8572368',
  hotelEmail: 'vermietung@bh-am-ruebenberge.de',
  iban: 'DE98 2506 9262 0011 3700 00',
  ustId: 'DE463070397',
  taxId: 'DE463070397',
  taxRate: 7,
  cityTaxRate: 4, // 4% Beherbergungssteuer Stadt Neustadt a. Rbge. auf Nettoentgelt
  currency: 'EUR'
};

export const roundCents = (val) => Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;

/**
 * Berechnet aus dem Zimmer-Bruttobetrag (inkl. 7 % USt.) die kommunale Beherbergungssteuer
 * (4 % auf das Netto-Übernachtungsentgelt; da der Betrieb Steuerschuldner ist, fällt darauf
 * ebenfalls 7 % USt. an) sowie alle Netto-/Brutto-Summen auf den Cent genau.
 */
export function calculateBookingTotals(lodgingGrossInput, cityTaxRate = 4, vatRate = 7) {
  const lodgingGross = roundCents(lodgingGrossInput);
  const vatFactor = 1 + vatRate / 100;
  const lodgingNet = roundCents(lodgingGross / vatFactor);
  const effectiveCityTaxRate = Number(cityTaxRate) > 0 ? Number(cityTaxRate) : 0;
  const cityTaxNet = effectiveCityTaxRate > 0 ? roundCents(lodgingNet * (effectiveCityTaxRate / 100)) : 0;
  const cityTaxGross = effectiveCityTaxRate > 0 ? roundCents(cityTaxNet * vatFactor) : 0;
  const totalPrice = roundCents(lodgingGross + cityTaxGross);
  const netTotal = roundCents(totalPrice / vatFactor);
  const taxAmount = roundCents(totalPrice - netTotal);

  return {
    lodgingGross,
    lodgingNet,
    cityTaxRate: effectiveCityTaxRate,
    cityTaxNet,
    cityTaxGross,
    netTotal,
    taxAmount,
    totalPrice
  };
}

/**
 * Rückrechnung aus einem manuell festgelegten Gesamtpreis (brutto inkl. Beherbergungssteuer),
 * sodass Zimmeranteil + Beherbergungssteuer exakt den eingegebenen Endbetrag ergeben.
 */
export function splitTotalWithCityTax(finalTotalInput, cityTaxRate = 4, vatRate = 7) {
  const totalPrice = roundCents(finalTotalInput);
  const vatFactor = 1 + vatRate / 100;
  const effectiveCityTaxRate = Number(cityTaxRate) > 0 ? Number(cityTaxRate) : 0;

  if (effectiveCityTaxRate <= 0) {
    const netTotal = roundCents(totalPrice / vatFactor);
    return {
      lodgingGross: totalPrice,
      lodgingNet: netTotal,
      cityTaxRate: 0,
      cityTaxNet: 0,
      cityTaxGross: 0,
      netTotal,
      taxAmount: roundCents(totalPrice - netTotal),
      totalPrice
    };
  }

  const taxFactor = 1 + effectiveCityTaxRate / 100;
  const lodgingGross = roundCents(totalPrice / taxFactor);
  const cityTaxGross = roundCents(totalPrice - lodgingGross);
  const lodgingNet = roundCents(lodgingGross / vatFactor);
  const cityTaxNet = roundCents(cityTaxGross / vatFactor);
  const netTotal = roundCents(totalPrice / vatFactor);
  const taxAmount = roundCents(totalPrice - netTotal);

  return {
    lodgingGross,
    lodgingNet,
    cityTaxRate: effectiveCityTaxRate,
    cityTaxNet,
    cityTaxGross,
    netTotal,
    taxAmount,
    totalPrice
  };
}

const DEFAULT_BOOKINGS = [
  {
    id: 'b-1001',
    bookingNumber: 'HN-2026-0001',
    invoiceNumber: 'RE-2026-0001',
    createdAt: '2026-05-18T10:15:00Z',
    status: 'confirmed',
    checkin: '2026-06-12',
    checkout: '2026-06-16',
    nights: 4,
    roomNumbers: [1, 15],
    roomNumber: 1,
    rooms: [
      {
        typeId: 'einzelzimmer',
        name: 'Einzelzimmer',
        roomNumber: 1,
        count: 1,
        guests: 1,
        pricePerNight: 65,
        totalPrice: 260
      },
      {
        typeId: 'einzelzimmer',
        name: 'Einzelzimmer',
        roomNumber: 15,
        count: 1,
        guests: 1,
        pricePerNight: 65,
        totalPrice: 260
      }
    ],
    totalPrice: 520,
    guest: {
      firstName: 'Michael',
      lastName: 'Schmidt',
      email: 'm.schmidt@bau-hannover.de',
      phone: '+49 171 2345678',
      company: 'Schmidt Bau GmbH',
      street: 'Industrieweg 4',
      zip: '30159',
      city: 'Hannover',
      notes: 'Monteurteam, späte Anreise ca. 19:30 Uhr'
    },
    payment: {
      method: 'mollie_creditcard',
      methodLabel: 'Kreditkarte',
      status: 'paid',
      transactionId: 'tr_72kX9fP2L1',
      paidAt: '2026-05-18T10:16:30Z',
      amount: 520
    }
  },
  {
    id: 'b-1002',
    bookingNumber: 'HN-2026-0002',
    invoiceNumber: 'RE-2026-0002',
    createdAt: '2026-05-19T14:30:00Z',
    status: 'confirmed',
    checkin: '2026-06-20',
    checkout: '2026-06-22',
    nights: 2,
    roomNumbers: [3],
    roomNumber: 3,
    rooms: [
      {
        typeId: 'doppelzimmer',
        name: 'Doppelzimmer',
        roomNumber: 3,
        count: 1,
        guests: 2,
        pricePerNight: 100,
        totalPrice: 200
      }
    ],
    totalPrice: 200,
    guest: {
      firstName: 'Dr. Sarah',
      lastName: 'Kaufmann',
      email: 'sarah.kaufmann@web.de',
      phone: '+49 160 9876543',
      company: '',
      street: 'Gartenallee 12',
      zip: '28209',
      city: 'Bremen',
      notes: 'Ruhiges Zimmer gewünscht'
    },
    payment: {
      method: 'mollie_paypal',
      methodLabel: 'PayPal',
      status: 'paid',
      transactionId: 'tr_89qL4vN8W0',
      paidAt: '2026-05-19T14:32:10Z',
      amount: 200
    }
  }
];

function readStorage(key, defaultValue) {
  try {
    if (typeof localStorage === 'undefined') return defaultValue;
    const raw = localStorage.getItem(key);
    if (!raw) return defaultValue;
    return JSON.parse(raw);
  } catch (err) {
    return defaultValue;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(key, JSON.stringify(value));
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { key, value } }));
    }
  } catch (err) {
    console.error('Storage write error:', err);
  }
}

let syncTimeout = null;

export const bookingStore = {
  // ---- Server & Cross-Device KV Sync ----
  async syncFromServer() {
    try {
      const res = await fetch('/api/store', { cache: 'no-cache' });
      if (!res.ok) return;
      const data = await res.json();
      if (data && typeof data === 'object') {
        if (data.inventory) writeStorage(STORAGE_KEYS.INVENTORY, data.inventory);
        if (data.pricing) writeStorage(STORAGE_KEYS.PRICING, data.pricing);
        if (data.customPeriods && Array.isArray(data.customPeriods)) {
          const merged = [...data.customPeriods];
          for (const def of DEFAULT_CUSTOM_PERIODS) {
            if (!merged.some(p => p.id === def.id)) {
              merged.push(def);
            }
          }
          writeStorage(STORAGE_KEYS.CUSTOM_PERIODS, merged);
        }
        if (data.bookings) writeStorage(STORAGE_KEYS.BOOKINGS, data.bookings);
        if (data.holds) writeStorage(STORAGE_KEYS.HOLDS, data.holds);
        if (data.settings) writeStorage(STORAGE_KEYS.SETTINGS, { ...DEFAULT_SETTINGS, ...data.settings });
        if (Array.isArray(data.roomBlocks)) writeStorage(STORAGE_KEYS.ROOM_BLOCKS, data.roomBlocks);
        
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { synced: true } }));
        }
      }
    } catch (err) {
      // Offline or network unavailable; keep working with localStorage seamlessly
    }
  },

  async pushToServerImmediate() {
    if (syncTimeout) clearTimeout(syncTimeout);
    try {
      const payload = {
        inventory: this.getInventory(),
        pricing: this.getPricing(),
        customPeriods: this.getCustomPeriods(),
        bookings: this.getBookings(),
        holds: this.getHolds(),
        settings: this.getSettings(),
        roomBlocks: this.getRoomBlocks()
      };
      await fetch('/api/store', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true
      });
    } catch (err) {
      // Offline or network unavailable
    }
  },

  async pushToServer() {
    return this.pushToServerImmediate();
  },

  // ---- Inventory ----
  getInventory() {
    const inv = readStorage(STORAGE_KEYS.INVENTORY, DEFAULT_INVENTORY);
    if (inv && inv.einzelzimmer === 10 && inv.doppelzimmer === 8) {
      writeStorage(STORAGE_KEYS.INVENTORY, DEFAULT_INVENTORY);
      return DEFAULT_INVENTORY;
    }
    return inv;
  },

  setInventory(inventory) {
    writeStorage(STORAGE_KEYS.INVENTORY, inventory);
    this.pushToServer();
  },

  // ---- Temporary Room Blocks (Zimmersperrungen) ----
  getRoomBlocks() {
    const raw = readStorage(STORAGE_KEYS.ROOM_BLOCKS, []);
    return Array.isArray(raw) ? raw : [];
  },

  setRoomBlocks(blocks) {
    writeStorage(STORAGE_KEYS.ROOM_BLOCKS, blocks);
    this.pushToServer();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { key: STORAGE_KEYS.ROOM_BLOCKS, value: blocks } }));
    }
  },

  async addRoomBlock({ typeId = 'doppelzimmer', count = 1, roomNumbers = [], startDate, inclusiveEndDate, reason = '' }) {
    if (!startDate || !inclusiveEndDate) {
      throw new Error('Bitte Start- und Enddatum für die Sperrung angeben.');
    }
    if (inclusiveEndDate < startDate) {
      throw new Error('Das Enddatum darf nicht vor dem Startdatum liegen.');
    }

    // Compute exclusive endDate (+1 day) so inclusiveEndDate night is still blocked
    const [y, m, d] = inclusiveEndDate.split('-').map(Number);
    const nextDay = new Date(Date.UTC(y, m - 1, d + 1));
    const endDate = nextDay.toISOString().split('T')[0];

    const cleanRoomNums = Array.isArray(roomNumbers)
      ? roomNumbers.map(Number).filter(n => !isNaN(n) && n >= 1 && n <= 15)
      : [];

    const effectiveCount = cleanRoomNums.length > 0
      ? cleanRoomNums.length
      : Math.max(1, Number(count) || 1);

    const newBlock = {
      id: `blk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      typeId: typeId === 'einzelzimmer' ? 'einzelzimmer' : 'doppelzimmer',
      count: effectiveCount,
      roomNumbers: cleanRoomNums,
      startDate,
      inclusiveEndDate,
      endDate,
      reason: String(reason || '').trim(),
      createdAt: new Date().toISOString()
    };

    const blocks = [newBlock, ...this.getRoomBlocks()];
    writeStorage(STORAGE_KEYS.ROOM_BLOCKS, blocks);
    await this.pushToServerImmediate();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { key: STORAGE_KEYS.ROOM_BLOCKS, value: blocks } }));
    }
    return newBlock;
  },

  async deleteRoomBlock(blockId) {
    const blocks = this.getRoomBlocks().filter(b => b.id !== blockId);
    writeStorage(STORAGE_KEYS.ROOM_BLOCKS, blocks);
    await this.pushToServerImmediate();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { key: STORAGE_KEYS.ROOM_BLOCKS, value: blocks } }));
    }
    return blocks;
  },

  getRoomBlocksForDate(dateStr) {
    if (!dateStr) return [];
    return this.getRoomBlocks().filter(b => b.startDate <= dateStr && b.endDate > dateStr);
  },

  // ---- Room Numbers (1 to 15) & Allocation ----
  getRoomDefinitions() {
    return ROOM_DEFINITIONS;
  },

  /**
   * Returns list of room numbers currently occupied during a date range
   */
  getOccupiedRoomNumbers(checkin, checkout, excludeBookingId = null) {
    if (!checkin || !checkout) return [];
    const activeBookings = this.getBookings().filter(b => 
      b.status !== 'cancelled' && 
      b.id !== excludeBookingId &&
      b.bookingNumber !== excludeBookingId
    );

    const occupied = new Set();

    for (const b of activeBookings) {
      if (b.rooms && Array.isArray(b.rooms) && b.rooms.length > 0) {
        for (const r of b.rooms) {
          const rIn = r.checkin || b.checkin;
          const rOut = r.checkout || b.checkout;
          const overlaps = rIn < checkout && rOut > checkin;
          if (overlaps && r.roomNumber) {
            occupied.add(Number(r.roomNumber));
          }
        }
      } else if (b.roomNumber) {
        const overlaps = b.checkin < checkout && b.checkout > checkin;
        if (overlaps) {
          occupied.add(Number(b.roomNumber));
        }
      }
    }

    // Include specifically blocked room numbers
    for (const blk of this.getRoomBlocks()) {
      if (blk.startDate < checkout && blk.endDate > checkin && Array.isArray(blk.roomNumbers)) {
        for (const rn of blk.roomNumbers) {
          occupied.add(Number(rn));
        }
      }
    }

    return Array.from(occupied);
  },

  /**
   * Finds the best next available room number of a given type
   */
  findAvailableRoomNumber(typeId, checkin, checkout, requiresAccessible = false, excludeBookingId = null, alreadyAssigned = []) {
    const occupied = new Set([
      ...this.getOccupiedRoomNumbers(checkin, checkout, excludeBookingId),
      ...alreadyAssigned.map(Number)
    ]);

    // Zimmer 1: EZ, Zimmer 2: EZ (Barrierefrei), Zimmer 15: EZ
    // Zimmer 3 bis 14: DZ
    if (typeId === 'einzelzimmer') {
      if (requiresAccessible) {
        if (!occupied.has(2)) return 2;
        const ezFallbacks = [1, 15];
        for (const num of ezFallbacks) {
          if (!occupied.has(num)) return num;
        }
        return null;
      }
      // Standard EZ: Prefer 1 and 15 first, keeping 2 free for guests requiring accessibility
      const ezCandidates = [1, 15, 2];
      for (const num of ezCandidates) {
        if (!occupied.has(num)) return num;
      }
      return null;
    } else if (typeId === 'doppelzimmer') {
      const dzCandidates = [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
      for (const num of dzCandidates) {
        if (!occupied.has(num)) return num;
      }
      return null;
    }

    return null;
  },

  /**
   * Allows the admin to change or reassign the room number for an existing booking
   */
  updateBookingRoom(bookingId, slotOrRoomIndex = 0, newRoomNumber) {
    const num = Number(newRoomNumber);
    const bookings = this.getBookings();
    let updatedBooking = null;

    const updated = bookings.map(b => {
      if (b.id === bookingId || b.bookingNumber === bookingId) {
        // Flatten any grouped rooms (count > 1) so each room slot has its own independent roomNumber
        let flatRooms = [];
        const sourceRooms = (Array.isArray(b.rooms) && b.rooms.length > 0)
          ? b.rooms
          : (b.roomNumbers || [b.roomNumber || 1]).map(rn => ({
              roomNumber: rn,
              typeId: (rn === 1 || rn === 2 || rn === 15) ? 'einzelzimmer' : 'doppelzimmer',
              count: 1
            }));

        sourceRooms.forEach(r => {
          const count = Math.max(1, Number(r.count) || 1);
          for (let c = 0; c < count; c++) {
            const rNum = (c === 0 && r.roomNumber) ? r.roomNumber : (r.roomNumbers?.[c] || r.roomNumber || null);
            flatRooms.push({
              ...r,
              count: 1,
              roomNumber: rNum
            });
          }
        });

        const targetIdx = Math.max(0, Math.min(flatRooms.length - 1, Number(slotOrRoomIndex) || 0));
        if (flatRooms[targetIdx]) {
          const roomDef = ROOM_DEFINITIONS.find(def => def.number === num);
          const typeName = roomDef?.typeLabel || (roomDef?.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer');
          flatRooms[targetIdx] = {
            ...flatRooms[targetIdx],
            roomNumber: num,
            name: typeName,
            typeId: roomDef?.typeId || flatRooms[targetIdx].typeId,
            accessible: Boolean(roomDef?.accessible)
          };
        }

        const roomNumbers = flatRooms.map(r => r.roomNumber).filter(Boolean);
        updatedBooking = {
          ...b,
          rooms: flatRooms,
          roomNumbers,
          roomNumber: roomNumbers[0] || num
        };
        return updatedBooking;
      }
      return b;
    });

    this.setBookings(updated);
    return updatedBooking;
  },

  // ---- Base Pricing ----
  getPricing() {
    return readStorage(STORAGE_KEYS.PRICING, DEFAULT_PRICING);
  },

  setPricing(pricing) {
    writeStorage(STORAGE_KEYS.PRICING, pricing);
    this.pushToServer();
  },

  getCustomPeriods() {
    const periods = readStorage(STORAGE_KEYS.CUSTOM_PERIODS, DEFAULT_CUSTOM_PERIODS);
    if (Array.isArray(periods)) {
      let modified = false;
      const merged = [...periods];
      for (const def of DEFAULT_CUSTOM_PERIODS) {
        if (!merged.some(p => p.id === def.id)) {
          merged.push(def);
          modified = true;
        }
      }
      if (modified) {
        writeStorage(STORAGE_KEYS.CUSTOM_PERIODS, merged);
      }
      return merged;
    }
    return DEFAULT_CUSTOM_PERIODS;
  },

  setCustomPeriods(periods) {
    writeStorage(STORAGE_KEYS.CUSTOM_PERIODS, periods);
    this.pushToServer();
  },

  addCustomPeriod(period) {
    const periods = this.getCustomPeriods();
    const newPeriod = {
      ...period,
      id: period.id || `period-${Date.now()}`
    };
    this.setCustomPeriods([...periods, newPeriod]);
    return newPeriod;
  },

  async updateCustomPeriod(updatedPeriod) {
    const periods = this.getCustomPeriods().map(p => p.id === updatedPeriod.id ? { ...p, ...updatedPeriod } : p);
    writeStorage(STORAGE_KEYS.CUSTOM_PERIODS, periods);
    await this.pushToServerImmediate();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { key: STORAGE_KEYS.CUSTOM_PERIODS, value: periods } }));
    }
    return periods;
  },

  async deleteCustomPeriod(id) {
    const periods = this.getCustomPeriods().filter(p => p.id !== id);
    writeStorage(STORAGE_KEYS.CUSTOM_PERIODS, periods);
    await this.pushToServerImmediate();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { key: STORAGE_KEYS.CUSTOM_PERIODS, value: periods } }));
    }
    return periods;
  },

  // ---- Settings ----
  getSettings() {
    const stored = readStorage(STORAGE_KEYS.SETTINGS, DEFAULT_SETTINGS);
    return { ...DEFAULT_SETTINGS, ...(stored || {}) };
  },

  setSettings(settings) {
    writeStorage(STORAGE_KEYS.SETTINGS, settings);
    this.pushToServer();
  },

  // ---- Bookings ----
  getBookings() {
    const raw = readStorage(STORAGE_KEYS.BOOKINGS, DEFAULT_BOOKINGS);
    const now = Date.now();
    // Auto-clean expired 'open' / 'hold' bookings that were not finalized
    const active = (raw || []).filter(b => {
      if (b.status === 'open' && b.expiresAt && b.expiresAt <= now) {
        return false;
      }
      return true;
    });
    if (active.length !== (raw || []).length) {
      writeStorage(STORAGE_KEYS.BOOKINGS, active);
    }
    return active;
  },

  setBookings(bookings) {
    writeStorage(STORAGE_KEYS.BOOKINGS, bookings);
    this.pushToServer();
  },

  async deleteBooking(bookingId) {
    const bookings = readStorage(STORAGE_KEYS.BOOKINGS, DEFAULT_BOOKINGS);
    const target = bookings.find(b => b.id === bookingId || b.bookingNumber === bookingId);
    const targetToken = target?.holdToken;

    const updated = bookings.filter(b => b.id !== bookingId && b.bookingNumber !== bookingId);
    writeStorage(STORAGE_KEYS.BOOKINGS, updated);

    // Also remove from holds if it was a hold
    const holds = readStorage(STORAGE_KEYS.HOLDS, []);
    const updatedHolds = holds.filter(h => 
      h.id !== bookingId && 
      h.token !== bookingId && 
      (!targetToken || h.token !== targetToken)
    );
    writeStorage(STORAGE_KEYS.HOLDS, updatedHolds);

    await this.pushToServerImmediate();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { deleted: bookingId } }));
    }
    return true;
  },

  getBookingById(id) {
    return this.getBookings().find(b => b.id === id || b.bookingNumber === id);
  },

  // ---- Sequential Invoice Number Generator (Per Year: RE-YYYY-0001) ----
  getNextInvoiceNumber() {
    const year = new Date().getFullYear();
    const prefix = `RE-${year}-`;
    const bookings = this.getBookings();

    let maxSeq = 0;
    bookings.forEach(b => {
      if (b.invoiceNumber && b.invoiceNumber.startsWith(prefix)) {
        const numPart = b.invoiceNumber.substring(prefix.length);
        const parsed = parseInt(numPart, 10);
        if (!isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    });

    const nextSeq = maxSeq + 1;
    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  },

  // ---- Sequential Booking Number Generator (Per Year: HN-YYYY-0001) ----
  getNextBookingNumber() {
    const year = new Date().getFullYear();
    const prefix = `HN-${year}-`;
    const bookings = this.getBookings();

    let maxSeq = 0;
    bookings.forEach(b => {
      if (b.bookingNumber && b.bookingNumber.startsWith(prefix)) {
        const numPart = b.bookingNumber.substring(prefix.length);
        const parsed = parseInt(numPart, 10);
        if (!isNaN(parsed) && parsed > maxSeq) {
          maxSeq = parsed;
        }
      }
    });

    const nextSeq = maxSeq + 1;
    return `${prefix}${String(nextSeq).padStart(4, '0')}`;
  },

  // ---- Price Calculation Engine ----
  calculateRoomPrice(typeId, checkin, checkout) {
    if (!checkin || !checkout) {
      const pricing = this.getPricing();
      const p = pricing[typeId] || DEFAULT_PRICING[typeId] || { tier1_3: 70, tier4_6: 65, tier7plus: 60 };
      return {
        total: p.tier1_3,
        avgPerNight: p.tier1_3,
        nights: 1,
        tieredRate: p.tier1_3,
        tierName: '1–3 Nächte',
        hasCustomPeriod: false,
        breakdown: []
      };
    }

    const d1 = new Date(checkin);
    const d2 = new Date(checkout);
    const diffTime = d2 - d1;
    const nights = Math.max(1, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

    const pricing = this.getPricing();
    const customPeriods = this.getCustomPeriods().filter(p => p.active);
    const p = pricing[typeId] || DEFAULT_PRICING[typeId];

    let isLongTerm = nights >= 14;
    let requiresInquiry = isLongTerm;
    let tieredRate = p.tier1_3;
    let tierName = '1–3 Nächte';
    if (nights >= 14) {
      tieredRate = p.tier7plus;
      tierName = 'ab 14 Nächte (Individuelles Angebot)';
    } else if (nights >= 7) {
      tieredRate = p.tier7plus;
      tierName = 'ab 7 Nächte (Sparpreis)';
    } else if (nights >= 4) {
      tieredRate = p.tier4_6;
      tierName = '4–6 Nächte (Rabatt)';
    }

    let total = 0;
    let hasCustomPeriod = false;
    const breakdown = [];

    for (let i = 0; i < nights; i++) {
      const curDate = new Date(d1);
      curDate.setDate(curDate.getDate() + i);
      const dateStr = curDate.toISOString().split('T')[0];

      const matchingPeriod = customPeriods.find(cp => dateStr >= cp.startDate && dateStr < cp.endDate);

      let nightPrice = tieredRate;
      let periodNote = null;

      if (matchingPeriod) {
        hasCustomPeriod = true;
        periodNote = matchingPeriod.name;
        if (typeId === 'einzelzimmer' && matchingPeriod.priceEZ) {
          nightPrice = Number(matchingPeriod.priceEZ);
        } else if (typeId === 'doppelzimmer' && matchingPeriod.priceDZ) {
          nightPrice = Number(matchingPeriod.priceDZ);
        }
      }

      total += nightPrice;
      breakdown.push({
        date: dateStr,
        price: nightPrice,
        isCustomPeriod: !!matchingPeriod,
        periodName: periodNote
      });
    }

    const avgPerNight = Math.round(total / nights);

    return {
      total,
      avgPerNight,
      nights,
      tieredRate,
      tierName,
      hasCustomPeriod,
      isLongTerm,
      requiresInquiry,
      breakdown
    };
  },

  // ---- 10-Minute Cart Hold & Overbooking Protection ----
  getHolds() {
    const raw = readStorage(STORAGE_KEYS.HOLDS, []);
    const now = Date.now();
    // Auto-clean expired holds
    const active = (raw || []).filter(h => h && h.expiresAt && h.expiresAt > now);
    if (active.length !== (raw || []).length) {
      writeStorage(STORAGE_KEYS.HOLDS, active);
    }
    return active;
  },

  setHolds(holds) {
    const now = Date.now();
    const active = (holds || []).filter(h => h && h.expiresAt && h.expiresAt > now);
    writeStorage(STORAGE_KEYS.HOLDS, active);
    this.pushToServer();
  },

  async releaseCartHold(holdToken, holdId = null) {
    if (!holdToken && !holdId) return;
    // 1. Filter holds array
    const holds = readStorage(STORAGE_KEYS.HOLDS, []);
    const filteredHolds = holds.filter(h => {
      if (holdId && h.id === holdId) return false;
      if (holdToken && h.token === holdToken) return false;
      return true;
    });
    writeStorage(STORAGE_KEYS.HOLDS, filteredHolds);

    // 2. Remove open booking from bookings list if customer goes back or cancels
    const bookings = readStorage(STORAGE_KEYS.BOOKINGS, DEFAULT_BOOKINGS);
    const filteredBookings = bookings.filter(b => {
      if (b.status === 'open') {
        if (holdId && b.id === holdId) return false;
        if (holdToken && b.holdToken === holdToken) return false;
      }
      return true;
    });
    writeStorage(STORAGE_KEYS.BOOKINGS, filteredBookings);

    await this.pushToServerImmediate();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hostel_store_change', { detail: { released: true } }));
    }
  },

  async acquireCartHold({ cart, checkin, checkout, token, guestData = null, existingHoldId = null }) {
    if (!cart || cart.length === 0) {
      return { success: false, reason: 'empty_cart' };
    }

    // 1. Fetch latest server/KV data to catch concurrent bookings/holds
    await this.syncFromServer();

    // 2. Validate availability for every cart item against bookings and OTHER users' holds
    for (const item of cart) {
      const itemIn = item.checkin || checkin;
      const itemOut = item.checkout || checkout;
      const available = this.getAvailableRooms(itemIn, itemOut, { excludeHoldToken: token });

      const neededCount = cart.filter(c => 
        c.typeId === item.typeId && 
        (c.checkin || checkin) < itemOut && 
        (c.checkout || checkout) > itemIn
      ).length;

      const free = item.typeId === 'einzelzimmer' ? available.einzelzimmer : available.doppelzimmer;
      if (neededCount > free) {
        return {
          success: false,
          reason: 'insufficient_rooms',
          typeId: item.typeId,
          typeName: item.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer',
          needed: neededCount,
          available: free,
          dates: `${itemIn} bis ${itemOut}`
        };
      }
    }

    // 3. Create or refresh the 10-minute hold
    const holdId = existingHoldId || `hold_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes from now

    // Prepare room items with price breakdown
    let grandTotal = 0;
    const roomItems = cart.map(item => {
      const itemIn = item.checkin || checkin;
      const itemOut = item.checkout || checkout;
      const calc = this.calculateRoomPrice(item.typeId, itemIn, itemOut);
      const itemPrice = item.totalPrice || calc.total;
      grandTotal += itemPrice;

      return {
        typeId: item.typeId,
        name: item.name || (item.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer'),
        checkin: itemIn,
        checkout: itemOut,
        nights: item.nights || calc.nights,
        guests: item.guests || 1,
        count: 1,
        pricePerNight: item.pricePerNight || calc.avgPerNight,
        totalPrice: itemPrice,
        tierName: item.tierName || calc.tierName,
        hasCustomPeriod: item.hasCustomPeriod ?? calc.hasCustomPeriod,
        periodName: item.periodName || (calc.hasCustomPeriod ? calc.breakdown?.find(b => b.isCustomPeriod)?.periodName : null)
      };
    });

    const allIns = roomItems.map(r => r.checkin).sort();
    const allOuts = roomItems.map(r => r.checkout).sort();
    const overallCheckin = allIns[0] || checkin;
    const overallCheckout = allOuts[allOuts.length - 1] || checkout;
    const totalNights = roomItems.reduce((sum, r) => sum + r.nights, 0);

    const mainGuest = (Array.isArray(guestData) ? guestData[0] : guestData) || {};
    const guestInfo = {
      firstName: mainGuest.firstName || 'Gast',
      lastName: mainGuest.lastName || '(im Buchungsprozess)',
      email: mainGuest.email || '',
      phone: mainGuest.phone || '',
      company: mainGuest.company || '',
      addressExtra: mainGuest.addressExtra || '',
      street: mainGuest.street || '',
      zip: mainGuest.zip || '',
      city: mainGuest.city || '',
      notes: mainGuest.notes || ''
    };

    // Open booking entry that appears in the admin dashboard immediately
    const openBooking = {
      id: holdId,
      holdToken: token,
      isHold: true,
      bookingNumber: `HOLD-${holdId.substring(holdId.length - 6).toUpperCase()}`,
      invoiceNumber: 'Zahlung ausstehend',
      createdAt: new Date().toISOString(),
      expiresAt,
      status: 'open', // 'open' | 'confirmed' | 'cancelled'
      paymentStatus: 'pending',
      checkin: overallCheckin,
      checkout: overallCheckout,
      nights: totalNights,
      rooms: roomItems,
      totalPrice: grandTotal,
      referenceLabel: (mainGuest.referenceLabel || '').trim() || 'Ihre Referenz',
      referenceValue: (mainGuest.referenceValue || '').trim(),
      guest: guestInfo,
      payment: {
        method: 'online',
        methodLabel: 'Online-Zahlung ausstehend',
        status: 'pending',
        amount: grandTotal
      }
    };

    // Update raw holds array
    const currentHolds = this.getHolds().filter(h => h.token !== token && h.id !== holdId);
    const newHold = {
      id: holdId,
      token,
      createdAt: Date.now(),
      expiresAt,
      rooms: roomItems.map(r => ({
        typeId: r.typeId,
        checkin: r.checkin,
        checkout: r.checkout,
        count: 1
      }))
    };
    this.setHolds([...currentHolds, newHold]);

    // Upsert into bookings list so it shows up in Admin dashboard as an open booking
    const currentBookings = this.getBookings().filter(b => b.id !== holdId && b.holdToken !== token);
    this.setBookings([openBooking, ...currentBookings]);

    return {
      success: true,
      holdId,
      expiresAt,
      openBooking
    };
  },

  updateHoldGuest(token, guestData) {
    if (!token || !guestData) return;
    const bookings = this.getBookings();
    let updatedAny = false;
    const main = (Array.isArray(guestData) ? guestData[0] : guestData) || {};
    const updated = bookings.map(b => {
      if (b.holdToken === token && b.status === 'open') {
        updatedAny = true;
        return {
          ...b,
          referenceLabel: (main.referenceLabel || b.referenceLabel || 'Ihre Referenz').trim(),
          referenceValue: (main.referenceValue ?? b.referenceValue ?? '').trim(),
          guest: {
            ...b.guest,
            firstName: main.firstName || b.guest?.firstName || 'Gast',
            lastName: main.lastName || b.guest?.lastName || '(im Buchungsprozess)',
            email: main.email || b.guest?.email || '',
            phone: main.phone || b.guest?.phone || '',
            company: main.company || b.guest?.company || '',
            addressExtra: (main.addressExtra ?? b.guest?.addressExtra ?? '').trim(),
            street: main.street || b.guest?.street || '',
            zip: main.zip || b.guest?.zip || '',
            city: main.city || b.guest?.city || '',
            notes: main.notes || b.guest?.notes || ''
          }
        };
      }
      return b;
    });
    if (updatedAny) {
      this.setBookings(updated);
    }
  },

  // ---- Availability Engine (Bookings + Active Temporary Holds) ----
  getAvailableRooms(checkin, checkout, options = {}) {
    const excludeBookingId = typeof options === 'string' ? options : options?.excludeBookingId;
    const excludeHoldToken = typeof options === 'object' ? options?.excludeHoldToken : null;

    const inventory = this.getInventory();
    const result = {
      einzelzimmer: inventory.einzelzimmer ?? 3,
      doppelzimmer: inventory.doppelzimmer ?? 12,
      isFullyBooked: false
    };

    if (!checkin || !checkout) {
      return result;
    }

    // Only count confirmed bookings here (active holds are deducted below to prevent double-counting)
    const confirmedBookings = this.getBookings().filter(b => 
      b.status === 'confirmed' && 
      b.id !== excludeBookingId && 
      (!excludeHoldToken || b.holdToken !== excludeHoldToken)
    );

    let bookedEZ = 0;
    let bookedDZ = 0;

    for (const b of confirmedBookings) {
      if (b.rooms && Array.isArray(b.rooms) && b.rooms.length > 0) {
        for (const roomItem of b.rooms) {
          const itemCheckin = roomItem.checkin || b.checkin;
          const itemCheckout = roomItem.checkout || b.checkout;
          const overlaps = itemCheckin < checkout && itemCheckout > checkin;
          if (overlaps) {
            if (roomItem.typeId === 'einzelzimmer') {
              bookedEZ += (roomItem.count || 1);
            } else if (roomItem.typeId === 'doppelzimmer') {
              bookedDZ += (roomItem.count || 1);
            }
          }
        }
      } else {
        const overlaps = b.checkin < checkout && b.checkout > checkin;
        if (overlaps) {
          bookedEZ += 1;
        }
      }
    }

    // Deduct rooms from active 10-minute holds belonging to other visitors
    const activeHolds = this.getHolds();
    for (const hold of activeHolds) {
      if (excludeHoldToken && hold.token === excludeHoldToken) {
        continue; // User's own hold is not counted against themselves
      }
      if (hold.rooms && Array.isArray(hold.rooms)) {
        for (const r of hold.rooms) {
          const rIn = r.checkin || hold.checkin;
          const rOut = r.checkout || hold.checkout;
          const overlaps = rIn < checkout && rOut > checkin;
          if (overlaps) {
            if (r.typeId === 'einzelzimmer') bookedEZ += (r.count || 1);
            if (r.typeId === 'doppelzimmer') bookedDZ += (r.count || 1);
          }
        }
      }
    }

    // Deduct temporary room blocks (Zimmersperrungen)
    const roomBlocks = this.getRoomBlocks();
    for (const blk of roomBlocks) {
      if (blk.startDate < checkout && blk.endDate > checkin) {
        const qty = (Array.isArray(blk.roomNumbers) && blk.roomNumbers.length > 0)
          ? blk.roomNumbers.length
          : Math.max(1, Number(blk.count) || 1);
        if (blk.typeId === 'einzelzimmer') bookedEZ += qty;
        if (blk.typeId === 'doppelzimmer') bookedDZ += qty;
      }
    }

    result.einzelzimmer = Math.max(0, (inventory.einzelzimmer ?? 3) - bookedEZ);
    result.doppelzimmer = Math.max(0, (inventory.doppelzimmer ?? 12) - bookedDZ);
    result.isFullyBooked = (result.einzelzimmer === 0 && result.doppelzimmer === 0);

    return result;
  },

  // ---- Create & Process New Booking ----
  createBooking({ checkin, checkout, nights, cart, guestData, paymentMethod = 'mollie_card', holdToken = null, holdId = null }) {
    if (!cart || cart.length === 0) {
      throw new Error('Der Warenkorb ist leer.');
    }

    // 1. Double check availability for each item's date range (excluding own hold)
    for (const item of cart) {
      const itemIn = item.checkin || checkin;
      const itemOut = item.checkout || checkout;
      const available = this.getAvailableRooms(itemIn, itemOut, { excludeHoldToken: holdToken });
      
      const neededCount = cart.filter(c => 
        c.typeId === item.typeId && 
        (c.checkin || checkin) < itemOut && 
        (c.checkout || checkout) > itemIn
      ).length;

      if (item.typeId === 'einzelzimmer' && neededCount > available.einzelzimmer) {
        throw new Error(`Für den Zeitraum ${itemIn} bis ${itemOut} sind nur ${available.einzelzimmer} Einzelzimmer verfügbar.`);
      }
      if (item.typeId === 'doppelzimmer' && neededCount > available.doppelzimmer) {
        throw new Error(`Für den Zeitraum ${itemIn} bis ${itemOut} sind nur ${available.doppelzimmer} Doppelzimmer verfügbar.`);
      }
    }

    // 2. Prepare detailed room items with individual date ranges & assigned room numbers
    let grandTotal = 0;
    const assignedSoFar = [];
    const roomItems = cart.map(item => {
      const itemIn = item.checkin || checkin;
      const itemOut = item.checkout || checkout;
      const calc = this.calculateRoomPrice(item.typeId, itemIn, itemOut);
      const itemPrice = item.totalPrice || calc.total;
      grandTotal += itemPrice;

      const requiresAccessible = Boolean(item.requiresAccessible || item.accessible);
      let assignedRoom = item.roomNumber ? Number(item.roomNumber) : null;
      if (!assignedRoom) {
        assignedRoom = this.findAvailableRoomNumber(
          item.typeId, 
          itemIn, 
          itemOut, 
          requiresAccessible,
          null,
          assignedSoFar
        );
      }
      if (assignedRoom) assignedSoFar.push(assignedRoom);

      const typeLabel = assignedRoom === 2 
        ? 'Einzelzimmer (Barrierefrei ♿)' 
        : (item.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer');

      return {
        typeId: item.typeId,
        name: item.name || typeLabel,
        roomNumber: assignedRoom || null,
        accessible: assignedRoom === 2,
        checkin: itemIn,
        checkout: itemOut,
        nights: item.nights || calc.nights,
        guests: item.guests || 1,
        count: 1,
        pricePerNight: item.pricePerNight || calc.avgPerNight,
        totalPrice: itemPrice,
        tierName: item.tierName || calc.tierName,
        hasCustomPeriod: item.hasCustomPeriod ?? calc.hasCustomPeriod,
        periodName: item.periodName || (calc.hasCustomPeriod ? calc.breakdown?.find(b => b.isCustomPeriod)?.periodName : null)
      };
    });

    // 3. Compute overall stay date range across all cart items
    const allIns = roomItems.map(r => r.checkin).sort();
    const allOuts = roomItems.map(r => r.checkout).sort();
    const overallCheckin = allIns[0] || checkin;
    const overallCheckout = allOuts[allOuts.length - 1] || checkout;
    const totalNights = roomItems.reduce((sum, r) => sum + r.nights, 0);

    // Strictly sequential invoice and booking numbers per year
    const bookingNumber = this.getNextBookingNumber();
    const invoiceNumber = this.getNextInvoiceNumber();
    const transactionId = `tr_mollie_${Date.now().toString(36)}`;
    const nowIso = new Date().toISOString();

    const mainGuest = guestData[0] || {};

    const methodLabels = {
      mollie_card: 'Kreditkarte',
      mollie_paypal: 'PayPal',
      mollie_klarna: 'Klarna / Sofortüberweisung',
      mollie_giropay: 'Giropay',
      mollie_applepay: 'Apple Pay'
    };

    const settings = this.getSettings();
    const totals = calculateBookingTotals(grandTotal, settings.cityTaxRate ?? 4, settings.taxRate ?? 7);

    const newBooking = {
      id: `b-${Date.now()}`,
      bookingNumber,
      invoiceNumber,
      createdAt: nowIso,
      status: 'confirmed',
      checkin: overallCheckin,
      checkout: overallCheckout,
      nights: totalNights,
      rooms: roomItems,
      roomNumbers: roomItems.map(r => r.roomNumber).filter(Boolean),
      roomNumber: roomItems[0]?.roomNumber || null,
      lodgingTotal: totals.lodgingGross,
      lodgingNet: totals.lodgingNet,
      cityTaxRate: totals.cityTaxRate,
      cityTaxNet: totals.cityTaxNet,
      cityTaxGross: totals.cityTaxGross,
      totalPrice: totals.totalPrice,
      referenceLabel: (mainGuest.referenceLabel || '').trim() || 'Ihre Referenz',
      referenceValue: (mainGuest.referenceValue || '').trim(),
      guest: {
        firstName: mainGuest.firstName || '',
        lastName: mainGuest.lastName || '',
        email: mainGuest.email || '',
        phone: mainGuest.phone || '',
        company: mainGuest.company || '',
        addressExtra: (mainGuest.addressExtra || '').trim(),
        street: mainGuest.street || '',
        zip: mainGuest.zip || '',
        city: mainGuest.city || '',
        notes: mainGuest.notes || '',
        additionalGuests: guestData.slice(1).map(g => `${g.firstName || ''} ${g.lastName || ''}`.trim()).filter(Boolean),
        allGuests: guestData.filter(g => (g.firstName || g.lastName || g.isMain)).map((g, idx) => ({
          isMain: idx === 0,
          firstName: g.firstName || '',
          lastName: g.lastName || '',
          fullName: `${g.firstName || ''} ${g.lastName || ''}`.trim()
        }))
      },
      payment: {
        method: paymentMethod,
        methodLabel: methodLabels[paymentMethod] || 'Mollie Online-Zahlung',
        status: 'paid',
        transactionId,
        paidAt: nowIso,
        amount: totals.totalPrice
      }
    };

    // Filter out any temporary open hold booking for this session so it cleanly converts
    const currentBookings = this.getBookings().filter(b => {
      if (holdId && b.id === holdId) return false;
      if (holdToken && b.holdToken === holdToken) return false;
      return true;
    });
    this.setBookings([newBooking, ...currentBookings]);

    // Release any temporary hold for this checkout session
    if (holdToken || holdId) {
      this.releaseCartHold(holdToken, holdId);
    }

    return newBooking;
  },

  // ---- Create Manual Booking (from Admin Hub or Weekly Calendar) ----
  createManualBooking({
    checkin,
    checkout,
    rooms, // [{ typeId: 'einzelzimmer', count: 1, guests: 1 }, { typeId: 'doppelzimmer', count: 1, guests: 2 }]
    guest, // { firstName, lastName, email, phone, company, street, zip, city, notes }
    paymentStatus = 'paid', // 'paid' | 'pending'
    paymentMethod = 'bar', // 'bar' | 'ec' | 'ueberweisung' | 'rechnung' | 'online'
    customPrice = null,
    includeCityTax = true,
    referenceLabel = 'Ihre Referenz',
    referenceValue = ''
  }) {
    if (!checkin || !checkout) {
      throw new Error('Bitte wählen Sie Anreise- und Abreisedatum aus.');
    }
    if (checkout <= checkin) {
      throw new Error('Das Abreisedatum muss nach dem Anreisedatum liegen.');
    }
    const d1 = new Date(checkin);
    const d2 = new Date(checkout);
    const nights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)));

    // Check availability
    const available = this.getAvailableRooms(checkin, checkout);
    const totalEZ = (rooms || []).filter(r => r.typeId === 'einzelzimmer').reduce((sum, r) => sum + (r.count || 1), 0);
    const totalDZ = (rooms || []).filter(r => r.typeId === 'doppelzimmer').reduce((sum, r) => sum + (r.count || 1), 0);

    if (totalEZ > available.einzelzimmer) {
      throw new Error(`Für den gewählten Zeitraum sind nur noch ${available.einzelzimmer} Einzelzimmer verfügbar.`);
    }
    if (totalDZ > available.doppelzimmer) {
      throw new Error(`Für den gewählten Zeitraum sind nur noch ${available.doppelzimmer} Doppelzimmer verfügbar.`);
    }

    const occupiedNumbers = this.getOccupiedRoomNumbers(checkin, checkout);
    for (const r of (rooms || [])) {
      if (r.roomNumber && occupiedNumbers.includes(Number(r.roomNumber))) {
        throw new Error(`Zimmer ${r.roomNumber} ist im gewählten Zeitraum bereits belegt.`);
      }
    }

    const roomItems = [];
    let calculatedTotal = 0;
    const assignedSoFar = [];

    for (const r of (rooms || [])) {
      const count = r.count || 1;
      for (let i = 0; i < count; i++) {
        const calc = this.calculateRoomPrice(r.typeId, checkin, checkout);
        calculatedTotal += calc.total;

        let assignedRoom = r.roomNumber ? Number(r.roomNumber) : null;
        if (!assignedRoom) {
          assignedRoom = this.findAvailableRoomNumber(
            r.typeId,
            checkin,
            checkout,
            Boolean(r.requiresAccessible || r.accessible),
            null,
            assignedSoFar
          );
        }
        if (assignedRoom) assignedSoFar.push(assignedRoom);

        const typeLabel = assignedRoom === 2 
          ? 'Einzelzimmer (Barrierefrei ♿)' 
          : (r.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer');

        roomItems.push({
          typeId: r.typeId,
          name: r.name || typeLabel,
          roomNumber: assignedRoom || null,
          accessible: assignedRoom === 2,
          checkin,
          checkout,
          nights,
          guests: r.guests || (r.typeId === 'doppelzimmer' ? 2 : 1),
          count: 1,
          pricePerNight: calc.avgPerNight,
          totalPrice: calc.total,
          tierName: calc.tierName,
          hasCustomPeriod: calc.hasCustomPeriod,
          periodName: calc.hasCustomPeriod ? calc.breakdown?.find(b => b.isCustomPeriod)?.periodName : null
        });
      }
    }

    const settings = this.getSettings();
    const effectiveCityTaxRate = includeCityTax ? (settings.cityTaxRate ?? 4) : 0;
    const vatRate = settings.taxRate ?? 7;

    const hasCustomPrice = customPrice !== null && customPrice !== undefined && customPrice !== '' && !isNaN(customPrice) && Number(customPrice) >= 0;
    const totals = hasCustomPrice
      ? splitTotalWithCityTax(Number(customPrice), effectiveCityTaxRate, vatRate)
      : calculateBookingTotals(calculatedTotal, effectiveCityTaxRate, vatRate);

    // Falls der manuelle Zimmerpreis vom Standardtarif abweicht, Positionspreise sauber anpassen,
    // damit Einzelpositionen + Beherbergungssteuer auf der Rechnung exakt den Gesamtbetrag ergeben.
    if (roomItems.length > 0 && roundCents(totals.lodgingGross) !== roundCents(calculatedTotal)) {
      if (calculatedTotal > 0) {
        let allocated = 0;
        roomItems.forEach((item, idx) => {
          if (idx === roomItems.length - 1) {
            item.totalPrice = roundCents(totals.lodgingGross - allocated);
          } else {
            const share = roundCents((item.totalPrice / calculatedTotal) * totals.lodgingGross);
            item.totalPrice = share;
            allocated = roundCents(allocated + share);
          }
          item.pricePerNight = roundCents(item.totalPrice / (item.nights || 1));
        });
      } else {
        const perRoom = roundCents(totals.lodgingGross / roomItems.length);
        let allocated = 0;
        roomItems.forEach((item, idx) => {
          if (idx === roomItems.length - 1) {
            item.totalPrice = roundCents(totals.lodgingGross - allocated);
          } else {
            item.totalPrice = perRoom;
            allocated = roundCents(allocated + perRoom);
          }
          item.pricePerNight = roundCents(item.totalPrice / (item.nights || 1));
        });
      }
    }

    const finalTotal = totals.totalPrice;

    const bookingNumber = this.getNextBookingNumber();
    const invoiceNumber = this.getNextInvoiceNumber();
    const nowIso = new Date().toISOString();

    const isPaid = paymentStatus === 'paid';
    const methodLabels = {
      bar: 'Barzahlung vor Ort',
      ec: 'EC-Karte / Terminal vor Ort',
      ueberweisung: 'Banküberweisung',
      rechnung: 'Rechnung auf Ziel',
      online: 'Online bezahlt'
    };

    const newBooking = {
      id: `b-man-${Date.now()}`,
      bookingNumber,
      invoiceNumber,
      createdAt: nowIso,
      status: 'confirmed',
      checkin,
      checkout,
      nights,
      rooms: roomItems,
      roomNumbers: roomItems.map(r => r.roomNumber).filter(Boolean),
      roomNumber: roomItems[0]?.roomNumber || null,
      lodgingTotal: totals.lodgingGross,
      lodgingNet: totals.lodgingNet,
      cityTaxRate: totals.cityTaxRate,
      cityTaxNet: totals.cityTaxNet,
      cityTaxGross: totals.cityTaxGross,
      totalPrice: finalTotal,
      paymentStatus: isPaid ? 'paid' : 'pending',
      referenceLabel: (referenceLabel || '').trim() || 'Ihre Referenz',
      referenceValue: (referenceValue || '').trim(),
      guest: {
        firstName: (guest.firstName || '').trim(),
        lastName: (guest.lastName || '').trim(),
        email: (guest.email || '').trim(),
        phone: (guest.phone || '').trim(),
        company: (guest.company || '').trim(),
        addressExtra: (guest.addressExtra || '').trim(),
        street: (guest.street || '').trim(),
        zip: (guest.zip || '').trim(),
        city: (guest.city || '').trim(),
        country: (guest.country || '').trim(),
        notes: (guest.notes || '').trim(),
        additionalGuests: []
      },
      payment: {
        method: isPaid ? paymentMethod : 'pending',
        methodLabel: isPaid ? (methodLabels[paymentMethod] || 'Vor Ort / Manuell') : 'Zahlung offen (bei Anreise)',
        status: isPaid ? 'paid' : 'pending',
        transactionId: isPaid ? `man_${Date.now().toString(36)}` : null,
        paidAt: isPaid ? nowIso : null,
        amount: finalTotal
      }
    };

    const currentBookings = this.getBookings();
    this.setBookings([newBooking, ...currentBookings]);

    return newBooking;
  },

  // ---- Create Long-Term Stay Inquiry (Stays >= 14 Nights) ----
  createInquiry({
    checkin,
    checkout,
    nights,
    rooms, // e.g. [{ typeId: 'einzelzimmer', count: 1, guests: 1 }, { typeId: 'doppelzimmer', count: 0, guests: 0 }]
    guest, // { firstName, lastName, email, phone, company, street, zip, city, notes }
    projectNotes = ''
  }) {
    if (!checkin || !checkout) {
      throw new Error('Bitte wählen Sie Anreise- und Abreisedatum aus.');
    }
    const d1 = new Date(checkin);
    const d2 = new Date(checkout);
    const calculatedNights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)));
    const finalNights = nights || calculatedNights;

    // Generate Sequential Inquiry Reference: ANF-YYYY-XXXX
    const year = new Date().getFullYear();
    const prefix = `ANF-${year}-`;
    const bookings = this.getBookings();
    let maxSeq = 0;
    bookings.forEach(b => {
      if (b.bookingNumber && b.bookingNumber.startsWith(prefix)) {
        const numPart = b.bookingNumber.substring(prefix.length);
        const parsed = parseInt(numPart, 10);
        if (!isNaN(parsed) && parsed > maxSeq) maxSeq = parsed;
      }
    });
    const inquiryNumber = `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
    const nowIso = new Date().toISOString();

    const roomItems = (rooms || []).map(r => ({
      typeId: r.typeId,
      name: r.name || (r.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer'),
      count: Number(r.count) || 1,
      guests: Number(r.guests) || 1,
      pricePerNight: 0,
      totalPrice: 0
    }));

    const newInquiry = {
      id: `inq-${Date.now()}`,
      bookingNumber: inquiryNumber,
      invoiceNumber: 'Angebot auf Anfrage',
      createdAt: nowIso,
      status: 'inquiry', // 'inquiry' | 'confirmed' | 'open' | 'cancelled'
      isInquiry: true,
      paymentStatus: 'pending',
      checkin,
      checkout,
      nights: finalNights,
      rooms: roomItems,
      totalPrice: 0,
      guest: {
        firstName: guest?.firstName || '',
        lastName: guest?.lastName || '',
        email: guest?.email || '',
        phone: guest?.phone || '',
        company: guest?.company || '',
        street: guest?.street || '',
        zip: guest?.zip || '',
        city: guest?.city || '',
        notes: [projectNotes, guest?.notes].filter(Boolean).join('\n')
      },
      payment: {
        method: 'inquiry',
        methodLabel: 'Individuelle Anfrage (Sonderkonditionen)',
        status: 'pending',
        amount: 0
      }
    };

    const currentBookings = this.getBookings();
    this.setBookings([newInquiry, ...currentBookings]);

    return newInquiry;
  },

  // ---- Mark Booking as Paid (Admin Desk / Check-in) ----
  markBookingAsPaid(bookingId, paymentMethod = 'bar') {
    const methodLabels = {
      bar: 'Barzahlung vor Ort',
      ec: 'EC-Karte / Terminal vor Ort',
      ueberweisung: 'Banküberweisung',
      rechnung: 'Rechnung auf Ziel',
      online: 'Online bezahlt'
    };
    const bookings = this.getBookings();
    const updated = bookings.map(b => {
      if (b.id === bookingId) {
        return {
          ...b,
          paymentStatus: 'paid',
          payment: {
            ...b.payment,
            status: 'paid',
            method: paymentMethod,
            methodLabel: methodLabels[paymentMethod] || 'Barzahlung vor Ort',
            paidAt: new Date().toISOString(),
            transactionId: b.payment?.transactionId || `man_${Date.now().toString(36)}`
          }
        };
      }
      return b;
    });
    this.setBookings(updated);
  },

  // ---- Cancel Booking (Instantly Frees Up Inventory & Tracks Refund) ----
  cancelBooking(bookingId, refundDetails = null) {
    const bookings = this.getBookings();
    let cancelledBooking = null;
    const updated = bookings.map(b => {
      if (b.id === bookingId || b.bookingNumber === bookingId) {
        cancelledBooking = {
          ...b,
          status: 'cancelled',
          cancelledAt: new Date().toISOString(),
          refund: refundDetails || b.refund || null
        };
        return cancelledBooking;
      }
      return b;
    });
    this.setBookings(updated);
    return cancelledBooking;
  },

  // ---- Generic Update Booking (Check-in, Check-out, Notes, Room Assignments) ----
  updateBooking(bookingId, patch) {
    const bookings = this.getBookings();
    let updatedBooking = null;
    const updated = bookings.map(b => {
      if (b.id === bookingId || b.bookingNumber === bookingId) {
        updatedBooking = typeof patch === 'function' ? patch(b) : { ...b, ...patch };
        return updatedBooking;
      }
      return b;
    });
    this.setBookings(updated);
    return updatedBooking;
  },

  /**
   * Retroactively edits an existing booking (guest/billing address, dates, rooms,
   * total price, Beherbergungssteuer toggle, payment status/method) while strictly
   * preserving immutable identifiers (bookingNumber, invoiceNumber, createdAt).
   */
  updateBookingDetails(bookingId, {
    checkin,
    checkout,
    rooms,
    guest,
    paymentStatus = 'paid',
    paymentMethod = 'bar',
    totalPrice,
    includeCityTax = true,
    referenceLabel,
    referenceValue
  }) {
    const bookings = this.getBookings();
    const existing = bookings.find(b => b.id === bookingId || b.bookingNumber === bookingId);
    if (!existing) {
      throw new Error('Buchung wurde nicht gefunden.');
    }

    if (!checkin || !checkout) {
      throw new Error('Bitte wählen Sie Anreise- und Abreisedatum aus.');
    }
    if (checkout <= checkin) {
      throw new Error('Das Abreisedatum muss nach dem Anreisedatum liegen.');
    }

    const d1 = new Date(checkin);
    const d2 = new Date(checkout);
    const nights = Math.max(1, Math.ceil((d2 - d1) / (1000 * 60 * 60 * 24)));

    if (!Array.isArray(rooms) || rooms.length === 0) {
      throw new Error('Bitte wählen Sie mindestens 1 Zimmer aus.');
    }

    // Normalize each room slot so typeId always matches explicitly chosen roomNumber (1–15)
    const normalizedSlots = rooms.map(r => {
      const rn = r.roomNumber ? Number(r.roomNumber) : null;
      const roomDef = rn ? ROOM_DEFINITIONS.find(def => def.number === rn) : null;
      const effectiveTypeId = roomDef ? roomDef.typeId : (r.typeId === 'doppelzimmer' ? 'doppelzimmer' : 'einzelzimmer');
      const accessible = Boolean(roomDef?.accessible || rn === 2 || r.accessible);
      return {
        typeId: effectiveTypeId,
        roomNumber: rn,
        accessible,
        guests: Math.max(1, Number(r.guests) || (effectiveTypeId === 'doppelzimmer' ? 2 : 1))
      };
    });

    if (existing.status === 'confirmed') {
      const available = this.getAvailableRooms(checkin, checkout, { excludeBookingId: existing.id });
      const reqEZ = normalizedSlots.filter(s => s.typeId === 'einzelzimmer').length;
      const reqDZ = normalizedSlots.filter(s => s.typeId === 'doppelzimmer').length;

      if (reqEZ > available.einzelzimmer) {
        throw new Error(`Für den gewählten Zeitraum sind nur noch ${available.einzelzimmer} Einzelzimmer verfügbar.`);
      }
      if (reqDZ > available.doppelzimmer) {
        throw new Error(`Für den gewählten Zeitraum sind nur noch ${available.doppelzimmer} Doppelzimmer verfügbar.`);
      }

      const occupiedByOthers = new Set(this.getOccupiedRoomNumbers(checkin, checkout, existing.id));
      const seenNumbers = new Set();
      for (const s of normalizedSlots) {
        if (s.roomNumber) {
          if (occupiedByOthers.has(s.roomNumber)) {
            throw new Error(
              `Zimmer ${s.roomNumber} ist im Zeitraum ${new Date(checkin).toLocaleDateString('de-DE')} – ${new Date(checkout).toLocaleDateString('de-DE')} bereits belegt.`
            );
          }
          if (seenNumbers.has(s.roomNumber)) {
            throw new Error(`Zimmer ${s.roomNumber} wurde in dieser Buchung doppelt ausgewählt.`);
          }
          seenNumbers.add(s.roomNumber);
        }
      }
    }

    const assignedSoFar = normalizedSlots.map(s => s.roomNumber).filter(Boolean);
    const roomItems = [];
    let calculatedTotal = 0;

    for (const s of normalizedSlots) {
      const calc = this.calculateRoomPrice(s.typeId, checkin, checkout);
      calculatedTotal += calc.total;

      let assignedRoom = s.roomNumber;
      if (!assignedRoom && existing.status !== 'cancelled') {
        assignedRoom = this.findAvailableRoomNumber(
          s.typeId,
          checkin,
          checkout,
          s.accessible,
          existing.id,
          assignedSoFar
        );
        if (assignedRoom) assignedSoFar.push(assignedRoom);
      }

      const isAccessible = Boolean(assignedRoom === 2 || s.accessible);
      const typeLabel = isAccessible
        ? 'Einzelzimmer (Barrierefrei ♿)'
        : (s.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer');

      roomItems.push({
        typeId: s.typeId,
        name: typeLabel,
        roomNumber: assignedRoom || null,
        accessible: isAccessible,
        checkin,
        checkout,
        nights,
        guests: s.guests,
        count: 1,
        pricePerNight: calc.avgPerNight,
        totalPrice: calc.total,
        tierName: calc.tierName,
        hasCustomPeriod: calc.hasCustomPeriod,
        periodName: calc.hasCustomPeriod ? calc.breakdown?.find(b => b.isCustomPeriod)?.periodName : null
      });
    }

    const settings = this.getSettings();
    const vatRate = settings.taxRate ?? 7;
    const baseCityTaxRate = Number(existing.cityTaxRate || 0) > 0
      ? Number(existing.cityTaxRate)
      : (settings.cityTaxRate ?? 4);
    const effectiveCityTaxRate = includeCityTax ? baseCityTaxRate : 0;

    const hasExplicitTotal = totalPrice !== null && totalPrice !== undefined && totalPrice !== '' && !isNaN(totalPrice);
    const parsedTotal = hasExplicitTotal ? Number(totalPrice) : Number(existing.totalPrice || 0);
    if (isNaN(parsedTotal) || parsedTotal < 0) {
      throw new Error('Bitte geben Sie einen gültigen Gesamtbetrag ein.');
    }

    const totals = splitTotalWithCityTax(parsedTotal, effectiveCityTaxRate, vatRate);

    if (roomItems.length > 0 && roundCents(totals.lodgingGross) !== roundCents(calculatedTotal)) {
      if (calculatedTotal > 0) {
        let allocated = 0;
        roomItems.forEach((item, idx) => {
          if (idx === roomItems.length - 1) {
            item.totalPrice = roundCents(totals.lodgingGross - allocated);
          } else {
            const share = roundCents((item.totalPrice / calculatedTotal) * totals.lodgingGross);
            item.totalPrice = share;
            allocated = roundCents(allocated + share);
          }
          item.pricePerNight = roundCents(item.totalPrice / (item.nights || 1));
        });
      } else {
        const perRoom = roundCents(totals.lodgingGross / roomItems.length);
        let allocated = 0;
        roomItems.forEach((item, idx) => {
          if (idx === roomItems.length - 1) {
            item.totalPrice = roundCents(totals.lodgingGross - allocated);
          } else {
            item.totalPrice = perRoom;
            allocated = roundCents(allocated + perRoom);
          }
          item.pricePerNight = roundCents(item.totalPrice / (item.nights || 1));
        });
      }
    }

    const prevGuest = existing.guest || {};
    const firstName = (guest?.firstName ?? prevGuest.firstName ?? '').trim();
    const lastName = (guest?.lastName ?? prevGuest.lastName ?? '').trim();
    const fullName = `${firstName} ${lastName}`.trim();

    let updatedAllGuests = prevGuest.allGuests;
    if (Array.isArray(updatedAllGuests) && updatedAllGuests.length > 0) {
      let mainUpdated = false;
      updatedAllGuests = updatedAllGuests.map((g, i) => {
        if (g.isMain || (!mainUpdated && i === 0)) {
          mainUpdated = true;
          return { ...g, firstName, lastName, fullName, isMain: true };
        }
        return g;
      });
    }

    const updatedGuest = {
      ...prevGuest,
      firstName,
      lastName,
      email: (guest?.email ?? prevGuest.email ?? '').trim(),
      phone: (guest?.phone ?? prevGuest.phone ?? '').trim(),
      company: (guest?.company ?? prevGuest.company ?? '').trim(),
      addressExtra: (guest?.addressExtra ?? prevGuest.addressExtra ?? '').trim(),
      street: (guest?.street ?? prevGuest.street ?? '').trim(),
      zip: (guest?.zip ?? prevGuest.zip ?? '').trim(),
      city: (guest?.city ?? prevGuest.city ?? '').trim(),
      country: (guest?.country ?? prevGuest.country ?? '').trim(),
      notes: (guest?.notes ?? prevGuest.notes ?? '').trim(),
      ...(updatedAllGuests ? { allGuests: updatedAllGuests } : {})
    };

    const nowIso = new Date().toISOString();
    const isPaid = paymentStatus === 'paid';
    const methodLabels = {
      bar: 'Barzahlung vor Ort',
      ec: 'EC-Karte / Terminal vor Ort',
      ueberweisung: 'Banküberweisung',
      rechnung: 'Rechnung auf Ziel',
      online: 'Online bezahlt',
      mollie: 'Online bezahlt'
    };

    const prevPayment = existing.payment || {};
    let updatedPayment;
    if (isPaid) {
      const keepExistingOnline =
        (paymentMethod === 'online' || paymentMethod === 'mollie') &&
        (prevPayment.method === 'mollie' || prevPayment.method === 'online');

      updatedPayment = {
        ...prevPayment,
        method: keepExistingOnline ? prevPayment.method : paymentMethod,
        methodLabel: keepExistingOnline
          ? (prevPayment.methodLabel || 'Online bezahlt')
          : (methodLabels[paymentMethod] || 'Vor Ort / Manuell'),
        status: 'paid',
        transactionId: prevPayment.transactionId || `man_${Date.now().toString(36)}`,
        paidAt: prevPayment.paidAt || nowIso,
        amount: totals.totalPrice
      };
    } else {
      updatedPayment = {
        ...prevPayment,
        method: 'pending',
        methodLabel: 'Zahlung offen (bei Anreise)',
        status: 'pending',
        transactionId: prevPayment.status === 'pending' ? (prevPayment.transactionId || null) : null,
        paidAt: null,
        amount: totals.totalPrice
      };
    }

    const existingFlatRoomCount = (existing.rooms || []).reduce((sum, r) => sum + Math.max(1, Number(r.count) || 1), 0);
    const keepCustomGuestAssignments =
      Array.isArray(existing.customGuestAssignments) && existingFlatRoomCount === roomItems.length;

    const roomNumbers = roomItems.map(r => r.roomNumber).filter(Boolean);

    let updatedBooking = null;
    const updatedList = bookings.map(b => {
      if (b.id === existing.id) {
        updatedBooking = {
          ...b,
          checkin,
          checkout,
          nights,
          rooms: roomItems,
          roomNumbers,
          roomNumber: roomNumbers[0] || null,
          lodgingTotal: totals.lodgingGross,
          lodgingNet: totals.lodgingNet,
          cityTaxRate: totals.cityTaxRate,
          cityTaxNet: totals.cityTaxNet,
          cityTaxGross: totals.cityTaxGross,
          totalPrice: totals.totalPrice,
          paymentStatus: isPaid ? 'paid' : 'pending',
          referenceLabel: (referenceLabel ?? b.referenceLabel ?? 'Ihre Referenz').trim() || 'Ihre Referenz',
          referenceValue: (referenceValue ?? b.referenceValue ?? '').trim(),
          guest: updatedGuest,
          payment: updatedPayment,
          customGuestAssignments: keepCustomGuestAssignments ? existing.customGuestAssignments : undefined,
          updatedAt: nowIso
        };
        return updatedBooking;
      }
      return b;
    });

    this.setBookings(updatedList);
    return updatedBooking;
  }
};

// Auto-sync on client load & when tab gets focus
if (typeof window !== 'undefined') {
  bookingStore.syncFromServer();
  window.addEventListener('focus', () => bookingStore.syncFromServer());
  window.addEventListener('online', () => bookingStore.syncFromServer());
}
