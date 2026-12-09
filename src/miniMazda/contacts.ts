import { BiltyRecord, DriverEntry, OrderEntry, SavedContactItem } from './types';

interface NavigatorContactsApi {
  select: (
    properties: Array<'name' | 'tel'>,
    options?: { multiple?: boolean }
  ) => Promise<Array<{ name?: string[]; tel?: string[] }>>;
}

export function normalizePhoneDigits(phone: string): string {
  return (phone || '').replace(/\D/g, '');
}

export function isDeviceContactPickerSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as Navigator & { contacts?: NavigatorContactsApi };
  return Boolean(nav.contacts && typeof nav.contacts.select === 'function');
}

export async function pickFromDeviceContacts(): Promise<{
  supported: boolean;
  contact: { name: string; phone: string } | null;
}> {
  if (!isDeviceContactPickerSupported()) {
    return { supported: false, contact: null };
  }
  const nav = navigator as Navigator & { contacts?: NavigatorContactsApi };
  try {
    const picked = await nav.contacts!.select(['name', 'tel'], { multiple: false });
    if (!picked || picked.length === 0) {
      return { supported: true, contact: null };
    }
    const first = picked[0];
    const name = (first.name?.[0] || '').trim();
    const rawPhone = (first.tel?.[0] || '').trim();
    const digits = rawPhone.replace(/\D/g, '');
    let formattedPhone = rawPhone;
    if (digits.startsWith('92') && digits.length === 12) {
      formattedPhone = `0${digits.slice(2)}`;
    } else if (digits.startsWith('0092') && digits.length >= 14) {
      formattedPhone = `0${digits.slice(4)}`;
    }
    return {
      supported: true,
      contact: {
        name,
        phone: formattedPhone,
      },
    };
  } catch {
    return { supported: true, contact: null };
  }
}

/**
 * Builds a de-duplicated directory of saved phone numbers and names across
 * Driver Register, Order Register, and Saved Bilties so every form field
 * can auto-fill both name and mobile number without re-typing.
 */
export function buildSavedContactsDirectory(
  drivers: DriverEntry[],
  orders: OrderEntry[],
  bilties: BiltyRecord[]
): SavedContactItem[] {
  const byKey = new Map<string, SavedContactItem>();

  const addEntry = (
    rawPhone: string,
    rawName: string,
    sourceLabelEn: string,
    sourceLabelUr: string,
    subtitle?: string,
    extraName?: string
  ) => {
    const phone = (rawPhone || '').trim();
    const name = (rawName || '').trim();
    const cleanSubtitle = (subtitle || '').trim();
    if (!phone && !name) return;

    const digits = normalizePhoneDigits(phone);
    const key = digits
      ? `p_${digits.slice(-10)}`
      : `n_${name.toLowerCase()}_${sourceLabelEn}`;

    const existing = byKey.get(key);
    if (existing) {
      if (!existing.name && name) {
        existing.name = name;
      }
      if (!existing.phone && phone) {
        existing.phone = phone;
      }
      if (!existing.subtitle && cleanSubtitle) {
        existing.subtitle = cleanSubtitle;
      }
      if (!existing.extraName && extraName) {
        existing.extraName = extraName;
      }
      existing.searchText = [
        existing.name,
        existing.phone,
        existing.subtitle || '',
        existing.extraName || '',
      ]
        .join(' ')
        .toLowerCase();
      return;
    }

    byKey.set(key, {
      id: key,
      name,
      phone,
      sourceLabelEn,
      sourceLabelUr,
      subtitle: cleanSubtitle,
      extraName,
      searchText: [name, phone, cleanSubtitle, extraName || '']
        .join(' ')
        .toLowerCase(),
    });
  };

  for (const d of drivers) {
    if (d._deleted) continue;
    const subParts = [d.gariNumber, d.city, d.gariFeet].filter(Boolean);
    addEntry(
      d.mobileNumber,
      d.driverName,
      'Driver Register',
      'ڈرائیور رجسٹر',
      subParts.join(' · '),
      d.gariNumber
    );
  }

  for (const o of orders) {
    if (o._deleted) continue;
    const subParts = [o.goodsType, o.pickupLocation, o.dropoffLocation].filter(Boolean);
    addEntry(
      o.customerMobile,
      o.customerName,
      'Order Register',
      'آرڈر رجسٹر',
      subParts.join(' → ')
    );
  }

  for (const b of bilties) {
    if (b._deleted) continue;
    if (b.driverPhone || b.driverName) {
      addEntry(
        b.driverPhone,
        b.driverName,
        'Bilty Driver',
        'بلٹی ڈرائیور',
        [b.gariNumber, b.fromCity, b.toCity].filter(Boolean).join(' · '),
        b.gariNumber
      );
    }
    if (b.senderPhone || b.senderName) {
      addEntry(
        b.senderPhone,
        b.senderName,
        'Sender (Bilty)',
        'بھیجنے والا (بلٹی)',
        b.fromCity
      );
    }
    if (b.receiverPhone || b.receiverName) {
      addEntry(
        b.receiverPhone,
        b.receiverName,
        'Receiver (Bilty)',
        'وصول کنندہ (بلٹی)',
        b.toCity
      );
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.name && !b.name) return -1;
    if (!a.name && b.name) return 1;
    if (a.phone && !b.phone) return -1;
    if (!a.phone && b.phone) return 1;
    return (a.name || a.phone).localeCompare(b.name || b.phone);
  });
}
