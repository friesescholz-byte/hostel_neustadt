import { jsPDF } from 'jspdf';
import { HOSTEL_LOGO_BASE64 } from '../assets/logoBase64.js';

const formatEuro = (val) => {
  return Number(val || 0).toLocaleString('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }) + ' €';
};

/**
 * Generates an official, formal German Business Invoice (DIN 5008 standard)
 * Clean black & white/dark-slate typography, delicate hairline rules, official fiscal formatting.
 */
export async function generateInvoicePDF(booking) {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const roundCents = (val) => Math.round((Number(val || 0) + Number.EPSILON) * 100) / 100;

  const guest = booking.guest || {};
  const payment = booking.payment || {};
  const rooms = booking.rooms || [];
  const taxRate = 7; // 7% Hotel USt (§ 12 Abs. 2 Nr. 11 UStG)

  const cityTaxGross = roundCents(booking.cityTaxGross || 0);
  const hasCityTax = cityTaxGross > 0;
  const cityTaxRate = Number(booking.cityTaxRate || 4);

  const grossTotal = roundCents(booking.totalPrice || 0);
  const netTotal = roundCents(grossTotal / (1 + taxRate / 100));
  const taxAmount = roundCents(grossTotal - netTotal);

  const lodgingGross = booking.lodgingTotal !== undefined
    ? roundCents(booking.lodgingTotal)
    : roundCents(grossTotal - cityTaxGross);
  const lodgingNet = booking.lodgingNet !== undefined
    ? roundCents(booking.lodgingNet)
    : roundCents(lodgingGross / (1 + taxRate / 100));
  const lodgingTax = roundCents(lodgingGross - lodgingNet);
  const cityTaxNet = booking.cityTaxNet !== undefined
    ? roundCents(booking.cityTaxNet)
    : roundCents(cityTaxGross / (1 + taxRate / 100));

  const invoiceDate = booking.createdAt 
    ? new Date(booking.createdAt).toLocaleDateString('de-DE') 
    : new Date().toLocaleDateString('de-DE');

  const checkinFmt = booking.checkin ? new Date(booking.checkin).toLocaleDateString('de-DE') : '-';
  const checkoutFmt = booking.checkout ? new Date(booking.checkout).toLocaleDateString('de-DE') : '-';

  // Formal colors (Strictly black & dark neutral slate)
  const COLOR_BLACK = [20, 20, 20];
  const COLOR_DARK = [40, 45, 55];
  const COLOR_MUTED = [105, 115, 130];
  const COLOR_LINE = [200, 205, 215];

  const drawFooter = () => {
    const footY = 266;
    doc.setDrawColor(...COLOR_LINE);
    doc.setLineWidth(0.25);
    doc.line(20, footY - 4, 190, footY - 4);

    doc.setFontSize(7);
    doc.setTextColor(...COLOR_MUTED);

    // Col 1: Anschrift
    doc.setFont('helvetica', 'bold');
    doc.text('Hostel Neustadt', 20, footY);
    doc.setFont('helvetica', 'normal');
    doc.text('Bertha-Sicius-Str. 6 a und b', 20, footY + 3.5);
    doc.text('31535 Neustadt am Rübenberge', 20, footY + 7);
    doc.text('vermietung@bh-am-ruebenberge.de', 20, footY + 10.5);

    // Col 2: Bankverbindung
    doc.setFont('helvetica', 'bold');
    doc.text('Bankverbindung', 82, footY);
    doc.setFont('helvetica', 'normal');
    doc.text('Empfänger: GbR Bagari & Pasqualini', 82, footY + 3.5);
    doc.text('IBAN: DE98 2506 9262 0011 3700 00', 82, footY + 7);
    doc.text('BIC: GENODEF1NST', 82, footY + 10.5);
    doc.text('Verwendungszweck: ' + (booking.invoiceNumber || booking.bookingNumber), 82, footY + 14);

    // Col 3: Steuer & Register
    doc.setFont('helvetica', 'bold');
    doc.text('Unternehmensdaten', 146, footY);
    doc.setFont('helvetica', 'normal');
    doc.text('Eigentümergemeinschaft GbR', 146, footY + 3.5);
    doc.text('Ahmed Bagari & Corinna Pasqualini', 146, footY + 7);
    doc.text('USt-IdNr.: DE463070397', 146, footY + 10.5);
  };

  // --- 1. Header (Logo on left, Company details on right) ---
  let logoDrawn = false;
  if (HOSTEL_LOGO_BASE64) {
    try {
      // 28mm width, 24.5mm height (proportional to 420x366)
      doc.addImage(HOSTEL_LOGO_BASE64, 'PNG', 20, 12, 28, 24.5);
      logoDrawn = true;
    } catch (e) {
      console.error('Embedded logo error:', e);
    }
  }

  if (!logoDrawn) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(...COLOR_BLACK);
    doc.text('HOSTEL NEUSTADT', 20, 24);
  }

  // Company details (Right aligned)
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Hostel Neustadt', 190, 17, { align: 'right' });
  doc.text('Bertha-Sicius-Str. 6 a und b', 190, 21.5, { align: 'right' });
  doc.text('31535 Neustadt am Rübenberge', 190, 26, { align: 'right' });
  doc.text('Telefon & WhatsApp: +49 172 8572368', 190, 30.5, { align: 'right' });
  doc.text('E-Mail: vermietung@bh-am-ruebenberge.de', 190, 35, { align: 'right' });
  doc.text('Web: www.bh-am-ruebenberge.de', 190, 39.5, { align: 'right' });

  // Thin header rule
  doc.setDrawColor(...COLOR_LINE);
  doc.setLineWidth(0.25);
  doc.line(20, 44, 190, 44);

  // --- 2. DIN 5008 Address Window (Left Column) ---
  doc.setFontSize(7);
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Hostel Neustadt · Bertha-Sicius-Str. 6 a und b · 31535 Neustadt am Rübenberge', 20, 50);

  // Recipient Address
  let yPos = 57;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...COLOR_BLACK);

  const drawAddressLine = (text, bold = false) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    const lines = doc.splitTextToSize(clean, 96);
    doc.text(lines, 20, yPos);
    yPos += lines.length * 4.6;
  };

  if (guest.company) {
    drawAddressLine(guest.company, true);
  }

  if (guest.addressExtra) {
    drawAddressLine(guest.addressExtra, false);
  }

  const guestFullName = `${guest.firstName || ''} ${guest.lastName || ''}`.trim();
  if (guestFullName) {
    drawAddressLine(guestFullName, false);
  }

  if (guest.street) {
    drawAddressLine(guest.street, false);
  }

  if (guest.zip || guest.city) {
    drawAddressLine(`${guest.zip || ''} ${guest.city || ''}`.trim(), false);
  }
  drawAddressLine((guest.country || '').trim() || 'Deutschland', false);

  // --- 3. Invoice Metadata (Right Column - Clean Key/Value) ---
  const metaLabelsX = 130;
  const metaValuesX = 190;
  let metaY = 54;

  doc.setFontSize(8.5);

  const drawMetaRow = (label, val, isBold = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(label, metaLabelsX, metaY);

    doc.setFont('helvetica', isBold ? 'bold' : 'normal');
    doc.setTextColor(...COLOR_BLACK);
    doc.text(val, metaValuesX, metaY, { align: 'right' });
    metaY += 5.2;
  };

  drawMetaRow('Rechnungs-Nr.:', booking.invoiceNumber || 'RE-2026-0001', true);
  drawMetaRow('Rechnungsdatum:', invoiceDate);
  drawMetaRow('Buchungs-Nr.:', booking.bookingNumber || 'HN-2026-0001');
  drawMetaRow('Leistungszeitraum:', `${checkinFmt} – ${checkoutFmt}`);
  drawMetaRow('Rechtsform:', 'GbR (HRB entfällt)');
  drawMetaRow('USt-IdNr.:', 'DE463070397');

  // --- 4. Subject / Title ---
  yPos = Math.max(98, yPos + 7);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.setTextColor(...COLOR_BLACK);
  const docTitle = booking.status === 'cancelled'
    ? `Stornierungsbeleg zu ${booking.invoiceNumber || 'HN'}`
    : `Rechnung ${booking.invoiceNumber || 'RE-2026-0001'}`;
  doc.text(docTitle, 20, yPos);

  const refValue = String(booking.referenceValue || '').trim();
  if (refValue) {
    const refLabel = String(booking.referenceLabel || 'Ihre Referenz').trim() || 'Ihre Referenz';
    yPos += 5.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(...COLOR_DARK);
    doc.text(`${refLabel}: ${refValue}`, 20, yPos);
    yPos += 6;
  } else {
    yPos += 6;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...COLOR_DARK);

  const salutation = guest.lastName 
    ? `Sehr geehrte(r) Frau/Herr ${guest.lastName},`
    : 'Sehr geehrte Damen und Herren,';

  doc.text(`${salutation}`, 20, yPos);
  yPos += 4.5;
  const introMsg = booking.status === 'cancelled'
    ? 'hiermit bestätigen wir Ihnen die Stornierung der gebuchten Beherbergungsleistung:'
    : 'wir bedanken uns für Ihre Buchung und stellen Ihnen die vereinbarten Leistungen wie folgt in Rechnung:';
  doc.text(introMsg, 20, yPos);

  const drawTableHeader = () => {
    doc.setDrawColor(...COLOR_BLACK);
    doc.setLineWidth(0.35);
    doc.line(20, yPos, 190, yPos);

    yPos += 4.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_BLACK);
    doc.text('Pos.', 22, yPos);
    doc.text('Leistungsbeschreibung / Zimmer', 34, yPos);
    doc.text('Nächte', 114, yPos, { align: 'center' });
    doc.text('Einzelpreis netto', 153, yPos, { align: 'right' });
    doc.text('Gesamtbetrag', 188, yPos, { align: 'right' });

    yPos += 2.5;
    doc.line(20, yPos, 190, yPos);
  };

  const ensureSpace = (neededHeight, withTableHeader = false) => {
    if (yPos + neededHeight > 256) {
      drawFooter();
      doc.addPage();
      yPos = 22;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...COLOR_MUTED);
      doc.text(`${docTitle} · Fortsetzung`, 20, yPos);
      yPos += 5;
      if (withTableHeader) {
        drawTableHeader();
      }
    }
  };

  // --- 5. Table Header ---
  yPos += 9;
  drawTableHeader();

  // --- 6. Table Line Items (Zimmer) ---
  rooms.forEach((r, idx) => {
    ensureSpace(16, true);
    yPos += 6;

    const roomTitle = r.typeId === 'einzelzimmer' ? 'Einzelzimmer' : 'Doppelzimmer';
    const qtyText = r.count > 1 ? `${r.count}x ` : '';
    const cleanTierName = r.tierName
      ? String(r.tierName).replace(/\s*\(Individuelles Angebot\)/i, '').trim()
      : '';
    const tierInfo = cleanTierName ? ` (${cleanTierName})` : '';
    const roomNumStr = r.roomNumber 
      ? ` · Zimmer ${r.roomNumber}${r.roomNumber === 2 ? ' (Barrierefrei)' : ''}` 
      : '';

    const itemInFmt = r.checkin ? new Date(r.checkin).toLocaleDateString('de-DE') : checkinFmt;
    const itemOutFmt = r.checkout ? new Date(r.checkout).toLocaleDateString('de-DE') : checkoutFmt;
    const itemNights = r.nights || booking.nights || 1;

    const itemGross = roundCents(r.totalPrice || 0);
    const itemNet = itemGross / (1 + taxRate / 100);
    const singlePriceNet = itemNet / (r.count || 1) / itemNights;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...COLOR_DARK);
    doc.text(String(idx + 1), 22, yPos);

    doc.setFont('helvetica', 'bold');
    doc.text(`${qtyText}${roomTitle}${roomNumStr}${tierInfo}`, 34, yPos);

    doc.setFont('helvetica', 'normal');
    doc.text(String(itemNights), 114, yPos, { align: 'center' });
    doc.text(formatEuro(singlePriceNet), 153, yPos, { align: 'right' });
    doc.text(formatEuro(itemGross), 188, yPos, { align: 'right' });

    yPos += 4.5;
    doc.setFontSize(7.5);
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`Aufenthalt: ${itemInFmt} bis ${itemOutFmt} (${itemNights} ${itemNights === 1 ? 'Nacht' : 'Nächte'}) · ${r.guests || 1} Gast/Gäste · inkl. 7% USt.`, 34, yPos);

    yPos += 3.5;
    doc.setDrawColor(...COLOR_LINE);
    doc.setLineWidth(0.2);
    doc.line(20, yPos, 190, yPos);
  });

  // --- 7. Totals Block ---
  ensureSpace(68, false);
  yPos += 7;
  const totLabelX = 90;
  const totValX = 188;

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Nettobetrag (ohne USt.):', totLabelX, yPos);
  doc.setTextColor(...COLOR_BLACK);
  doc.text(formatEuro(lodgingNet), totValX, yPos, { align: 'right' });

  yPos += 5;
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(...COLOR_MUTED);
  doc.text('Zuzüglich 7,0 % USt. (Beherbergung):', totLabelX, yPos);
  doc.setTextColor(...COLOR_BLACK);
  doc.text(formatEuro(lodgingTax), totValX, yPos, { align: 'right' });

  if (hasCityTax) {
    yPos += 5;
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(...COLOR_MUTED);
    doc.text(`Beherbergungssteuer Stadt Neustadt a. Rbge. (${cityTaxRate} %):`, totLabelX, yPos);
    doc.setTextColor(...COLOR_BLACK);
    doc.text(formatEuro(cityTaxGross), totValX, yPos, { align: 'right' });
  }

  yPos += 3;
  doc.setDrawColor(...COLOR_BLACK);
  doc.setLineWidth(0.35);
  doc.line(totLabelX, yPos, 190, yPos);

  yPos += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...COLOR_BLACK);
  doc.text('Rechnungsbetrag (brutto):', totLabelX, yPos);
  doc.text(formatEuro(grossTotal), totValX, yPos, { align: 'right' });

  // Double underline below final gross total
  yPos += 2;
  doc.line(totLabelX, yPos, 190, yPos);
  doc.line(totLabelX, yPos + 0.6, 190, yPos + 0.6);

  // --- 8. Formal Payment Acknowledgement / Notice ---
  yPos += 14;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...COLOR_BLACK);

  const isCancelled = booking.status === 'cancelled';
  const isPaid = (payment.status === 'paid' || booking.paymentStatus === 'paid') && !isCancelled;

  if (isCancelled) {
    doc.text('Buchungsstatus: Storniert', 20, yPos);
    yPos += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_DARK);
    doc.text('Diese Buchung wurde storniert. Es besteht kein Zahlungsanspruch.', 20, yPos);
  } else if (isPaid) {
    doc.text('Zahlungshinweis:', 20, yPos);
    yPos += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_DARK);

    const paidDate = payment.paidAt ? new Date(payment.paidAt).toLocaleDateString('de-DE') : invoiceDate;
    const methodLabel = payment.methodLabel || 'Online-Zahlung';
    const txInfo = payment.transactionId ? ` (Transaktion: ${payment.transactionId})` : '';

    const paidLines = doc.splitTextToSize(
      `Der Rechnungsbetrag in Höhe von ${formatEuro(grossTotal)} wurde am ${paidDate} vollständig per ${methodLabel}${txInfo} beglichen.`,
      170
    );
    doc.text(paidLines, 20, yPos);
    yPos += paidLines.length * 4;
    doc.text('Es ist kein weiterer Ausgleich erforderlich. Vielen Dank für Ihren Besuch!', 20, yPos);
  } else {
    // Unpaid / Pending
    doc.text('Zahlungshinweis & Fälligkeit:', 20, yPos);
    yPos += 4.5;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...COLOR_DARK);
    const pendingLines = doc.splitTextToSize(
      'Die Zahlung erfolgt grundsätzlich im Voraus per Überweisung. Bei kurzfristigen Buchungen ist ausnahmsweise die Überweisung innerhalb von 7 Tagen ab Rechnungsdatum möglich.',
      170
    );
    doc.text(pendingLines, 20, yPos);
    yPos += Math.max(0, (pendingLines.length - 1)) * 4;
  }

  // Fiscal note
  yPos += 8;
  doc.setFontSize(7.5);
  doc.setTextColor(...COLOR_MUTED);
  const fiscalText = hasCityTax
    ? 'Hinweis: Beherbergungsleistungen inkl. weiterberechneter Beherbergungssteuer der Stadt Neustadt a. Rbge. unterliegen gem. § 12 Abs. 2 Nr. 11 UStG dem ermäßigten Steuersatz von 7 %.'
    : 'Hinweis: Beherbergungsleistungen unterliegen dem ermäßigten Steuersatz gem. § 12 Abs. 2 Nr. 11 UStG.';
  const fiscalLines = doc.splitTextToSize(fiscalText, 170);
  doc.text(fiscalLines, 20, yPos);

  // --- 9. Official DIN 5008 Three-Column Footer ---
  drawFooter();

  return doc;
}

/**
 * Direct download helper for UI buttons
 */
export async function downloadInvoicePDF(booking) {
  try {
    const doc = await generateInvoicePDF(booking);
    const filename = `Rechnung_${booking.invoiceNumber || 'HN'}.pdf`;
    doc.save(filename);
  } catch (err) {
    console.error('PDF generation error:', err);
    alert('Fehler beim Erstellen der PDF-Rechnung: ' + err.message);
  }
}
