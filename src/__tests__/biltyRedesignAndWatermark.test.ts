import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { formatBiltyWhatsAppSummary } from '../utils/pdfHelper';
import { sanitizeContactOrCnic } from '../utils/biltyHelpers';
import { BiltyView } from '../components/views/BiltyView';
import { FULL_OWNER_PERMISSIONS } from '../utils/authUtils';
import { PrintableBilty } from '../components/PrintableBilty';
import type { BiltyRecord } from '../types';

const readWorkspaceFile = (relPath: string): string => {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
};

describe('Warraich Goods Bilty PDF Edits, Watermark Sync & BiltyView Form Controls', () => {
  it('enforces Mini Mazda 6-column cargo table, conditional fees, frameless enlarged logo, pure language separation, and signature-free QR + Terms in PrintableBilty', () => {
    const printableSrc = readWorkspaceFile('src/components/PrintableBilty.tsx');

    // 1. Consignee CNIC replaces Receiving Point
    expect(printableSrc).toContain('Receiver CNIC :');
    expect(printableSrc).toContain('record.receiverCnic');
    expect(printableSrc).not.toContain('Receiving Point');
    expect(printableSrc).not.toContain('ریسیونگ پوائنٹ');

    // 2. Clean double border + gradient strip header enclosing directional 3-column layout, frameless centered official logo, NTN above company name + solid hairline + address, Proprietor + 2 stacked phones
    expect(printableSrc).toContain('header-three-column-grid');
    expect(printableSrc).toContain('header-identity-col');
    expect(printableSrc).toContain('header-logo-inside-frame');
    expect(printableSrc).toContain('header-proprietor-col');
    expect(printableSrc).toContain('biltyOfficialIconData');
    expect(printableSrc).toContain("border: 'none'");
    expect(printableSrc).toContain("backgroundColor: 'transparent'");
    expect(printableSrc).not.toContain("borderRadius: '50%'");
    expect(printableSrc).not.toContain('بسم اللہ');
    expect(printableSrc).toContain('ntn-corner-stamp');
    expect(printableSrc).toContain('این ٹی این نمبر:');
    expect(printableSrc).toContain("unicodeBidi: 'isolate'");
    expect(printableSrc).toContain('company-masthead-title');
    expect(printableSrc).not.toContain('company-name-hairline');
    expect(printableSrc).toContain('header-office-address');
    expect(printableSrc).toContain('proprietor-clean-line');
    expect(printableSrc).toContain('header-phone-stack');
    expect(printableSrc).toContain('header-phone-line-');
    expect(printableSrc).not.toContain('truck-art-ribbon');
    // NTN must appear before company masthead title, and address directly follows masthead without hairline divider
    expect(printableSrc.indexOf('ntn-corner-stamp')).toBeLessThan(printableSrc.indexOf('company-masthead-title'));
    expect(printableSrc.indexOf('company-masthead-title')).toBeLessThan(printableSrc.indexOf('header-office-address'));
    // Header frame uses clean warm ivory letterhead frame (no corner step-brackets or top-center diamond crest)
    expect(printableSrc).not.toContain('78 13');
    expect(printableSrc).not.toContain('20 20');

    // 3. Complete single-language footer sentence
    expect(printableSrc).toContain('This is a computer-generated Bilty, no signature required');
    expect(printableSrc).toContain('یہ کمپیوٹر سے تیار کردہ بلٹی ہے، دستخط کی ضرورت نہیں');

    // 4. Strict single-language mode without mixed tags or unnecessary dots + Proprietor & ® mark
    expect(printableSrc).toContain('WARRAICH GOODS TRANSPORT COMPANY');
    expect(printableSrc).toContain('PROPRIETOR:');
    expect(printableSrc).toContain('ZAHDAN NASAR WARRAICH');
    expect(printableSrc).toContain('پروپرائیٹر:');
    expect(printableSrc).toContain('زاہدان نصر وڑائچ');
    expect(printableSrc).toContain('®');
    expect(printableSrc).not.toContain('TRUSTED LOGISTICS & TRANSPORT SERVICE');
    expect(printableSrc).not.toContain('معتبر لاجسٹکس اور ٹرانسپورٹ سروس');
    expect(printableSrc).not.toContain('(REGD)');
    expect(printableSrc).not.toContain('Mo.');
    expect(printableSrc).not.toContain('D.L.');
    expect(printableSrc).not.toContain('Bilty No.');
    expect(printableSrc).not.toContain('Truck No.');
    expect(printableSrc).not.toContain('SERVICE.');

    // 5. Mini Mazda 6-column cargo & freight table with conditional Advance, Bilty Fee, and Mazdoori Fee rows
    expect(printableSrc).toContain('six-col-cargo-freight-table');
    expect(printableSrc).toContain('const hasAdvance = advanceAmt > 0');
    expect(printableSrc).toContain('const hasExtras = biltyFeeAmt > 0 || mazdooriFeeAmt > 0');
    expect(printableSrc).toContain('bilty-fee-row');
    expect(printableSrc).toContain('mazdoori-fee-row');
    expect(printableSrc).toContain('final-payable-strip');
    expect(printableSrc).toContain('Advance Paid');
    expect(printableSrc).toContain('Pending Amount');
    expect(printableSrc).toContain('پیشگی وصول');
    expect(printableSrc).toContain('کل قابل ادا');

    // 6. Full-width Remarks replacing Delivery At
    expect(printableSrc).toContain('Remarks :');
    expect(printableSrc).toContain('ریمارکس :');
    expect(printableSrc).not.toContain('Delivery At');
    expect(printableSrc).not.toContain('مقامِ ترسیل');

    // 7. Signature-Free Digital QR Verification Card side by side with Terms (zero manual signature boxes)
    expect(printableSrc).toContain('qr-verification-card');
    expect(printableSrc).toContain('Digital Bilty Verification');
    expect(printableSrc).toContain('ڈیجیٹل بلٹی تصدیق');
    expect(printableSrc).toContain('Computer-Verified Official Record');
    expect(printableSrc).toContain('کمپیوٹرائزڈ مصدقہ سرکاری ریکارڈ');
    expect(printableSrc).not.toContain('Driver Signature');
    expect(printableSrc).not.toContain('Sender Signature');
    expect(printableSrc).not.toContain('Receiver Signature');
    expect(printableSrc).not.toContain('دستخط ڈرائیور');
    expect(printableSrc).not.toContain('دستخط بھیجنے والا');
    expect(printableSrc).not.toContain('دستخط وصول کنندہ');
    expect(printableSrc).not.toContain('ZahdanSignatureSvg');
    expect(printableSrc).not.toContain('Zahdan Nasr');
    expect(printableSrc).not.toContain('For WARRAICH GOODS');

    // 8. Bold Akbar + Noto Nastaliq Urdu title, Cinzel + Libre Baskerville English title, Jameel Noori Nastaleeq body & bold Terms (zero Arabic fonts)
    expect(printableSrc).toContain('fontWeight: 700');
    expect(printableSrc).toContain('fontWeight: 900');
    expect(printableSrc).toContain('Cinzel');
    expect(printableSrc).toContain('Libre Baskerville');
    expect(printableSrc).toContain('IBM Plex Sans');
    expect(printableSrc).toContain('Akbar');
    expect(printableSrc).toContain('Noto Nastaliq Urdu');
    expect(printableSrc).toContain('Jameel Noori Nastaleeq');
    expect(printableSrc).toContain('PDMS Nastaleeq Nafees');
    expect(printableSrc).not.toContain('Noto Naskh Arabic');
    expect(printableSrc).not.toContain('Noto Sans Arabic');
    expect(printableSrc).not.toContain('Terms & Conditions (Warraich');
    expect(printableSrc).not.toContain('شرائط و ضوابط (وڑائچ');

    // 9. Driver 4-box row placed after Row A (Truck No) and BEFORE Row C (From | To)
    const rowAPos = printableSrc.indexOf('Row A: Bilty No | Truck No | Date');
    const rowBPos = printableSrc.indexOf('Row B: Driver Details 4 Boxes');
    const rowCPos = printableSrc.indexOf('Row C: From | To');
    expect(rowAPos).toBeGreaterThan(-1);
    expect(rowBPos).toBeGreaterThan(rowAPos);
    expect(rowCPos).toBeGreaterThan(rowBPos);

    // 10. Unified Single A4 Palette (Warm Ivory, Navy Blue, Maroon, Gold), Truck-Art Gradient Strips, and Scoped Transparent Cargo Watermark
    expect(printableSrc).toContain('UNIFIED_BILTY_PALETTE');
    expect(printableSrc).not.toContain('BILTY_COLOR_THEMES');
    expect(printableSrc).toContain("paperBg: '#fff9f0'");
    expect(printableSrc).toContain("primaryColor: '#1a477a'");
    expect(printableSrc).toContain("maroonAccent: '#881337'");
    expect(printableSrc).toContain("goldAccent: '#d97706'");
    expect(printableSrc).toContain('bilty-colored-canvas');
    expect(printableSrc).toContain('headerStripGrad');
    expect(printableSrc).toContain('remarksGrad');
    expect(printableSrc).toContain('bilty-double-inner-frame');
    expect(printableSrc).toContain('pakistani-header-frame');
    expect(printableSrc).toContain('cargo-box-watermark');
    expect(printableSrc).toContain('opacity: 0.09');
    expect(printableSrc).not.toContain('printable-bilty-watermark');
    expect(printableSrc).not.toContain('نگ / بوریاں');
    expect(printableSrc).not.toContain('Pkgs / Bags');
    expect(printableSrc).toContain('freight-top-line');
    expect(printableSrc).toContain("isEn ? 'Freight' : 'کرایہ'");
    expect(printableSrc).toContain("fontSize: isEn ? '16px' : '18.5px'");
    expect(printableSrc).toContain('qr-purpose-caption');
    expect(printableSrc).toContain('Scan to verify Bilty');
    expect(printableSrc).toContain('تصدیقِ بلٹی کیلئے اسکین کریں');
    expect(printableSrc).toContain('print-color-adjust: exact !important');
  });

  it('renders PrintableBilty in both Urdu and English with conditional Bilty/Mazdoori fees, 6-column table, QR card, and zero signatures', () => {
    const recordWithFees: BiltyRecord = {
      id: 3001,
      biltyNo: 'WG-4001',
      date: '12 Dec, 2026',
      vehicleNo: 'FSC-4455',
      driverName: 'Sajid Ali',
      mobileNo: '0300-1234567',
      driverCnic: '33301-1234567-1',
      driverLicense: 'FSD-9988',
      sendingCity: 'Samundri',
      receivingCity: 'Lahore',
      senderName: 'Madina Flour Mills',
      senderMobile: '0300-7778899',
      senderCnic: '33301-7654321-3',
      receiverName: 'Lahore Depot',
      receiverMobile: '0321-4445566',
      receiverCnic: '35202-1122334-5',
      qty: '100 Bags',
      itemDescription: 'Fine Wheat Flour Bags',
      weight: '5000',
      total: 40000,
      advance: 10000,
      biltyFee: 500,
      mazdooriFee: 1500,
      payable: 32000,
      remarks: 'Deliver before noon',
      language: 'en'
    };

    const enHtml = renderToStaticMarkup(
      React.createElement(PrintableBilty, {
        record: recordWithFees,
        qrDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        language: 'en'
      })
    );

    expect(enHtml).toContain('data-testid="six-col-cargo-freight-table"');
    expect(enHtml).toContain('data-testid="bilty-fee-row"');
    expect(enHtml).toContain('data-testid="mazdoori-fee-row"');
    expect(enHtml).toContain('data-testid="final-payable-strip"');
    expect(enHtml).toContain('data-testid="qr-verification-card"');
    expect(enHtml).toContain('data-testid="cargo-goods-description-text"');
    expect(enHtml).toContain('padding:14px 12px');
    expect(enHtml).toContain('justify-content:flex-start;align-items:center;text-align:center');
    expect(enHtml).not.toContain('data-testid="company-name-hairline"');
    expect(enHtml).not.toContain('data-testid="truck-art-ribbon"');
    const enQrSection = enHtml.slice(enHtml.indexOf('data-testid="qr-verification-card"'));
    expect(enQrSection).toContain('Scan to verify Bilty');
    expect(enQrSection).not.toContain('WG-4001');
    expect(enHtml).toContain('Rs 500');
    expect(enHtml).toContain('Rs 1,500');
    expect(enHtml).toContain('Rs 32,000');
    expect(enHtml).toContain('35202-1122334-5');
    expect(enHtml).toContain('This is a computer-generated Bilty, no signature required');
    expect(enHtml).not.toContain('Driver Signature');
    expect(enHtml).not.toContain('Sender Signature');
    expect(enHtml).not.toContain('Receiver Signature');

    const urNoExtraHtml = renderToStaticMarkup(
      React.createElement(PrintableBilty, {
        record: {
          ...recordWithFees,
          language: 'ur',
          advance: 0,
          biltyFee: 0,
          mazdooriFee: 0,
          payable: 40000
        },
        qrDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
        language: 'ur'
      })
    );

    expect(urNoExtraHtml).toContain('data-testid="six-col-cargo-freight-table"');
    expect(urNoExtraHtml).toContain('data-testid="qr-verification-card"');
    const urQrSection = urNoExtraHtml.slice(urNoExtraHtml.indexOf('data-testid="qr-verification-card"'));
    expect(urQrSection).toContain('تصدیقِ بلٹی کیلئے اسکین کریں');
    expect(urQrSection).not.toContain('WG-4001');
    expect(urNoExtraHtml).not.toContain('data-testid="bilty-fee-row"');
    expect(urNoExtraHtml).not.toContain('data-testid="mazdoori-fee-row"');
    expect(urNoExtraHtml).toContain('یہ کمپیوٹر سے تیار کردہ بلٹی ہے، دستخط کی ضرورت نہیں');
    expect(urNoExtraHtml).not.toContain('دستخط ڈرائیور');
    expect(urNoExtraHtml).not.toContain('دستخط بھیجنے والا');
    expect(urNoExtraHtml).not.toContain('دستخط وصول کنندہ');
  });

  it('supports custom empty fallback in sanitizeContactOrCnic for pure Urdu output', () => {
    expect(sanitizeContactOrCnic('', '—')).toBe('—');
    expect(sanitizeContactOrCnic('0000', '—')).toBe('—');
    expect(sanitizeContactOrCnic('33301-1234567-1', '—')).toBe('33301-1234567-1');
  });

  it('renders conditional Advance/Pending in WhatsApp summary only when advance > 0 and keeps single-language output', () => {
    const baseRecord: BiltyRecord = {
      id: 2001,
      biltyNo: 'WG-1201',
      date: '16 Nov, 2026',
      vehicleNo: 'LHR-9090',
      driverName: 'Tariq Mahmood',
      mobileNo: '0300-1234567',
      driverCnic: '33301-1234567-1',
      driverLicense: 'FSD-4455',
      sendingCity: 'Samundri',
      receivingCity: 'Karachi',
      senderName: 'Al-Madina Mills',
      senderMobile: '0300-1112233',
      receiverName: 'Karachi Traders',
      receiverMobile: '0321-4445566',
      senderCnic: '33301-7654321-3',
      receiverCnic: '42101-1122334-5',
      qty: '120 Bags',
      itemDescription: 'Cotton Bales',
      weight: '6000',
      total: 45000,
      advance: 15000,
      payable: 30000,
      language: 'en'
    };

    const enWithAdvance = formatBiltyWhatsAppSummary(baseRecord);
    expect(enWithAdvance).toContain('WARRAICH GOODS TRANSPORT COMPANY®');
    expect(enWithAdvance).toContain('Proprietor:* Zahdan Nasar Warraich');
    expect(enWithAdvance).toContain('Okara Bypass, Near 466 Chock, Samundri');
    expect(enWithAdvance).toContain('Total Freight:* Rs 45,000');
    expect(enWithAdvance).toContain('Advance Paid:* Rs 15,000');
    expect(enWithAdvance).toContain('Pending Amount:* Rs 30,000');
    expect(enWithAdvance).toContain('This is a computer-generated Bilty, no signature required');

    const enZeroAdvance = formatBiltyWhatsAppSummary({
      ...baseRecord,
      advance: 0,
      payable: 45000
    });
    expect(enZeroAdvance).toContain('Total Freight:* Rs 45,000');
    expect(enZeroAdvance).not.toContain('Advance Paid');
    expect(enZeroAdvance).not.toContain('Pending Amount');

    const urWithAdvance = formatBiltyWhatsAppSummary({
      ...baseRecord,
      language: 'ur'
    });
    expect(urWithAdvance).toContain('وڑائچ گڈز ٹرانسپورٹ کمپنی®');
    expect(urWithAdvance).toContain('پروپرائیٹر:* زاہدان نصر وڑائچ');
    expect(urWithAdvance).toContain('اوکاڑہ بائی پاس، نزد 466 چوک، سمندری');
    expect(urWithAdvance).toContain('روپے 45,000');
    expect(urWithAdvance).toContain('پیشگی وصول:* روپے 15,000');
    expect(urWithAdvance).toContain('بقایا رقم:* روپے 30,000');
    expect(urWithAdvance).toContain('یہ کمپیوٹر سے تیار کردہ بلٹی ہے، دستخط کی ضرورت نہیں');

    const enWithExtras = formatBiltyWhatsAppSummary({
      ...baseRecord,
      biltyFee: 500,
      mazdooriFee: 1500,
      payable: 32000,
      remarks: 'Fragile Glassware'
    });
    expect(enWithExtras).toContain('Bilty Fee:* Rs 500');
    expect(enWithExtras).toContain('Mazdoori Fee:* Rs 1,500');
    expect(enWithExtras).toContain('Pending Amount:* Rs 32,000');
    expect(enWithExtras).toContain('Remarks:* Fragile Glassware');

    const urWithExtras = formatBiltyWhatsAppSummary({
      ...baseRecord,
      biltyFee: 500,
      mazdooriFee: 1500,
      payable: 32000,
      remarks: 'احتیاط سے رکھیں',
      language: 'ur'
    });
    expect(urWithExtras).toContain('بلٹی فیس:* روپے 500');
    expect(urWithExtras).toContain('مزدوری:* روپے 1,500');
    expect(urWithExtras).toContain('بقایا رقم:* روپے 32,000');
    expect(urWithExtras).toContain('ریمارکس:* احتیاط سے رکھیں');
  });

  it('uses single Samundri office, Language-only setup modal, Receiver CNIC, optional Advance, Mini Mazda fees/pickers, and Remarks in BiltyView without multi-color selector', () => {
    const biltyViewSrc = readWorkspaceFile('src/components/views/BiltyView.tsx');
    const helpersSrc = readWorkspaceFile('src/utils/biltyHelpers.ts');

    expect(helpersSrc).toContain('Okara Bypass, Near 466 Chock, Samundri');
    expect(helpersSrc).not.toContain('Kamalia');
    expect(biltyViewSrc).not.toContain('Kamalia');
    expect(biltyViewSrc).not.toContain('کمالیہ');
    expect(biltyViewSrc).toContain('بلٹی کی زبان منتخب کریں');
    expect(biltyViewSrc).not.toContain('Select Branch & Language');

    expect(biltyViewSrc).toContain('preloadBiltyPdfAssets');
    expect(biltyViewSrc).toContain('cardDataUrl={preloadedAssets.card}');
    expect(biltyViewSrc).toContain('logoDataUrl={preloadedAssets.logo}');
    expect(biltyViewSrc).toContain('Receiver CNIC');
    expect(biltyViewSrc).toContain('Driver CNIC');
    expect(biltyViewSrc).toContain('Driver License No');
    expect(biltyViewSrc).toContain('Advance on Receipt (Optional)');
    expect(biltyViewSrc).toContain('Remarks (Optional)');
    expect(biltyViewSrc).not.toContain('Delivery At (Optional)');
    expect(biltyViewSrc).toContain('BiltyContactPickerButtons');
    expect(biltyViewSrc).toContain('computeBiltyFreightSummary');
    expect(biltyViewSrc).toContain('Bilty Fee');
    expect(biltyViewSrc).toContain('Mazdoori');

    // Bilty archive list/KPIs remain free of financial settlement clutter
    expect(biltyViewSrc).not.toContain('paymentFilter');
    expect(biltyViewSrc).not.toContain('Balance Due');
    expect(biltyViewSrc).not.toContain('To-Pay');
    expect(biltyViewSrc).not.toContain('ٹو پے (بقایا)');

    // Multi-color Pink/Yellow/Green selector removed for single unified A4 Bilty design
    expect(biltyViewSrc).not.toContain('bilty-color-selector');
    expect(biltyViewSrc).not.toContain('گلابی کاپی');
    expect(biltyViewSrc).not.toContain('پیلی کاپی');
    expect(biltyViewSrc).not.toContain('سبز کاپی');
  });

  it('opens View Bilty directly with Search Bar and all-language bilties (no language modal or scrap headers) and opens Language modal only for Create Bilty', () => {
    const sampleUr: BiltyRecord = {
      id: 101,
      biltyNo: 'WG-1001',
      branch: 'samundri',
      language: 'ur',
      vehicleNo: 'LHR-1111',
      date: '26 Nov, 2026',
      driverName: 'Akram',
      mobileNo: '0300-1111111',
      sendingCity: 'Samundri',
      receivingCity: 'Karachi',
      senderName: 'Al-Rehman Traders',
      senderMobile: '0300-2222222',
      receiverName: 'Karachi Depot',
      receiverMobile: '0321-3333333',
      senderCnic: '33100-1234567-1',
      qty: '10',
      itemDescription: 'Flour Bags',
      weight: '500',
      total: 25000,
      advance: 0,
      payable: 25000,
    };
    const sampleEn: BiltyRecord = {
      ...sampleUr,
      id: 102,
      biltyNo: 'WG-1002',
      language: 'en',
      vehicleNo: 'KHI-2222',
    };

    const viewAllHtml = renderToStaticMarkup(
      React.createElement(BiltyView, {
        lang: 'en',
        initialSubTab: 'all',
        branchPermissions: FULL_OWNER_PERMISSIONS,
        isVerifiedOwner: true,
        bilties: [sampleUr, sampleEn],
        onAddBilty: () => {},
        onNavigate: () => {},
      })
    );

    // View Bilty: NO language modal on opening, NO scrap headers/KPIs, shows search bar and BOTH Urdu & English bilties
    expect(viewAllHtml).not.toContain('Select Language for Bilty');
    expect(viewAllHtml).not.toContain('Bilty Generator');
    expect(viewAllHtml).not.toContain('Total Bilties');
    expect(viewAllHtml).toContain('Search Bilty #, vehicle plate, driver, party, city...');
    expect(viewAllHtml).toContain('WG-1001');
    expect(viewAllHtml).toContain('WG-1002');
    expect(viewAllHtml).toContain('اردو');
    expect(viewAllHtml).toContain('English');

    const createHtml = renderToStaticMarkup(
      React.createElement(BiltyView, {
        lang: 'en',
        initialSubTab: 'create',
        branchPermissions: FULL_OWNER_PERMISSIONS,
        isVerifiedOwner: true,
        bilties: [sampleUr, sampleEn],
        drivers: [{
          id: 1,
          name: 'Ustad Tariq',
          phone: '0300-5556677',
          cnic: '33301-1112223-1',
          license: 'FSD-7788',
          lictype: 'HTV',
          licenseExpiry: '2029-01-01'
        }],
        onAddBilty: () => {},
        onNavigate: () => {},
      })
    );

    // Create Bilty: opens Language Selection modal showing Branch Address & Helpline, and renders Mini Mazda inputs + pickers + CNIC/License
    expect(createHtml).toContain('Select Language for Bilty');
    expect(createHtml).toContain('Okara Bypass, Near 466 Chock, Samundri');
    expect(createHtml).toContain('0300-5370443');
    expect(createHtml).not.toContain('Bilty Generator');
    expect(createHtml).not.toContain('Office:');
    expect(createHtml).toContain('Vehicle No');
    expect(createHtml).toContain('Ustad Tariq');
    expect(createHtml).toContain('بلٹی فیس');
    expect(createHtml).toContain('مزدوری');
    expect(createHtml).toContain('خود مزدا');
    expect(createHtml).toContain('<textarea');
    expect(createHtml).toContain('خصوصی ہدایت یا نوٹ');
  });
});

