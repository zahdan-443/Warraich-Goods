import React from 'react';
import {
  Phone,
  Mail,
  MapPin,
  Building2,
  Truck,
  ShieldCheck,
  Clock,
  MessageSquare,
  Globe,
  ExternalLink,
  Award,
  Home,
  Factory,
  RotateCcw,
  FileCheck2,
  Scale,
  Umbrella,
  Headphones,
} from 'lucide-react';
import { Language } from '../../types';
import { PublicImage } from '../../assets/dashboardIcons';
import { openExternalUrl, openWhatsAppMessage } from '../../utils/externalLinks';

interface AboutUsViewProps {
  lang: Language;
}

const SAMUNDRI_ADDRESS_EN = 'Okara - Faisalabad Rd, near 466 Chowk, Ashrafabad, Samundri';
const SAMUNDRI_ADDRESS_UR = 'اوکاڑہ - فیصل آباد روڈ، نزد 466 چوک، اشرف آباد، سمندری';
const SINGLE_CONTACT_PHONE = '0300-5370443';

export const AboutUsView: React.FC<AboutUsViewProps> = ({ lang }) => {
  const isUr = lang === 'ur';

  const metrics = [
    {
      value: '2008',
      label: isUr ? 'قیام (سمندری)' : 'Established in Samundri',
    },
    {
      value: '1 – 28t+',
      label: isUr ? 'گاڑیوں کی گنجائش' : 'Fleet Capacity Range',
    },
    {
      value: '24/7',
      label: isUr ? 'ڈسپیچ سپورٹ' : 'Dispatch Support',
    },
    {
      value: '100%',
      label: isUr ? 'بلٹی و کانٹا تصدیق' : 'Bilty & Scale Verified',
    },
  ];

  const services = [
    {
      icon: Truck,
      tone: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300',
      title: isUr ? 'فل ٹرک لوڈ (FTL) ملک گیر سروس' : 'Full Truck Load (FTL) Nationwide',
      desc: isUr
        ? 'پاکستان کے تمام بڑے تجارتی مراکز تک محفوظ، تیز اور براہِ راست کارگو ترسیل۔'
        : 'Dedicated direct freight carriage across Pakistan connecting major markets and dry ports.',
    },
    {
      icon: Home,
      tone: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300',
      title: isUr ? 'گھر اور آفس شفٹنگ' : 'Home & Office Shifting',
      desc: isUr
        ? 'گھریلو سامان اور دفتری سازوسامان کی محفوظ پیکنگ اور ڈور ٹو ڈور منتقلی۔'
        : 'Careful door-to-door household and office relocation with protective tarpaulin cover.',
    },
    {
      icon: Factory,
      tone: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300',
      title: isUr ? 'صنعتی، زرعی اور ہول سیل مال' : 'Industrial, Agri & Wholesale Cargo',
      desc: isUr
        ? 'فیکٹری خام مال، غلہ منڈی اجناس، کھاد اور کمرشل گوداموں کی منظم ترسیل۔'
        : 'Reliable scheduling for factory machinery, textile bales, grain mandi produce, and wholesale goods.',
    },
    {
      icon: RotateCcw,
      tone: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300',
      title: isUr ? 'واپسی لوڈ / بیک ہال آپٹیمائزیشن' : 'Backhaul & Return Load Dispatch',
      desc: isUr
        ? 'واپسی کے خالی چکروں پر کم لاگت کارگو بکنگ تاکہ کرایہ اور وقت دونوں بچیں۔'
        : 'Smart return-route matching reducing empty miles and offering competitive freight rates.',
    },
  ];

  const fleet = [
    {
      name: isUr ? 'سوزوکی / شہزور' : 'Shehzore / Light Pickup',
      tons: '1 – 3.5 Tons',
      bestFor: isUr ? 'شہری ڈلیوری اور ہلکی شفٹنگ' : 'City distribution & local shifting',
    },
    {
      name: isUr ? 'مزدا 6 ویلر' : 'Mazda 6-Wheeler',
      tons: '4 – 10 Tons',
      bestFor: isUr ? 'منڈی مال اور انٹرسٹی کارگو' : 'Intercity wholesale & mandi loads',
    },
    {
      name: isUr ? 'ایکسٹینڈڈ چیسز ٹرک' : 'Extended Chassis Trucks',
      tons: '8 – 16 Tons',
      bestFor: isUr ? 'طویل و صنعتی کارگو کنسائنمنٹس' : 'Bulky factory & textile shipments',
    },
    {
      name: isUr ? 'بیڈفورڈ و ہیوی ہالرز' : 'Bedford & Heavy Haulers',
      tons: '15 – 28+ Tons',
      bestFor: isUr ? 'طویل فاصلے کی بھاری مال برداری' : 'Long-haul heavy commercial freight',
    },
  ];

  const guarantees = [
    {
      icon: FileCheck2,
      title: isUr ? 'آفیشل بلٹی دستاویزات' : 'Official Written Bilty',
      desc: isUr ? 'ہر لوڈ کا مکمل ریکارڈ اور شفاف رسید۔' : 'Complete documented consignment tracking.',
    },
    {
      icon: Scale,
      title: isUr ? 'کانٹا وزن کی تصدیق' : 'Weighbridge Verification',
      desc: isUr ? 'بکنگ اور ترسیل پر درست وزن کا اطمینان۔' : 'Verified scale tickets for zero discrepancies.',
    },
    {
      icon: Umbrella,
      title: isUr ? 'واٹر پروف ترپال حفاظت' : 'Tarpaulin Cargo Shield',
      desc: isUr ? 'بارش، دھوپ اور گرد و غبار سے مکمل تحفظ۔' : 'Weatherproof covering across every highway.',
    },
    {
      icon: Headphones,
      title: isUr ? 'براہِ راست ڈسپیچ رابطہ' : 'Direct Dispatch Desk',
      desc: isUr ? 'بغیر کسی درمیانی ایجنٹ کے فوری رابطہ۔' : '24/7 direct communication with management.',
    },
  ];

  return (
    <div
      dir={isUr ? 'rtl' : 'ltr'}
      className={`min-h-[calc(100dvh-64px)] bg-[#fdfbf7] dark:bg-[#121316] pb-12 ${isUr ? 'text-right' : 'text-left'}`}
    >
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 space-y-6">
        {/* Heritage Hero Banner inspired by warraichgoods.eu.cc */}
        <section className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#132442] via-[#1b3460] to-[#0f1c33] text-white p-5 sm:p-8 shadow-xl border border-[#2a497f]/60">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white p-1.5 shadow-lg border-2 border-[#c89b3c] flex items-center justify-center shrink-0 overflow-hidden">
                <PublicImage
                  fileName="icon-512.png"
                  alt="Warraich Goods Transport Company Emblem"
                  width={80}
                  height={80}
                  className="w-full h-full object-contain"
                  fallbackIcon={
                    <PublicImage
                      fileName="logo.png"
                      alt="Warraich Goods Logo"
                      width={80}
                      height={80}
                      className="w-full h-full object-contain"
                    />
                  }
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <Award className="w-3.5 h-3.5 shrink-0" />
                  <span>{isUr ? 'قیام 2008 • سمندری، پنجاب' : 'Est. 2008 • Samundri, Punjab'}</span>
                </span>
                <h1 className={`text-xl sm:text-3xl font-bold tracking-tight text-white ${isUr ? 'font-nastaliq leading-normal' : 'font-serif'}`}>
                  {isUr ? 'وڑائچ گڈز ٹرانسپورٹ کمپنی' : 'Warraich Goods Transport Company'}
                </h1>
                <p className="text-xs sm:text-sm text-blue-100/90 max-w-2xl leading-relaxed">
                  {isUr
                    ? 'پاکستان بھر میں بااعتماد، بروقت اور شفاف کارگو و فلیٹ لاجسٹکس سروسز — 18 سال سے زائد تجربے کے ساتھ۔'
                    : 'Trusted nationwide freight haulage and fleet operations across Pakistan — delivering punctual cargo with transparent rates for over 18 years.'}
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-amber-200 font-medium">
                  <span>{isUr ? 'پروپرائیٹر: زاہدان نصر وڑائچ' : 'Proprietor: Zahdan Nasar Warraich'}</span>
                  <span className="text-white/40">•</span>
                  <span className="font-mono dir-ltr">NTN: 7779394-1</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => openWhatsAppMessage(
                  isUr
                    ? 'السلام علیکم! وڑائچ گڈز ٹرانسپورٹ انکوائری / بکنگ'
                    : 'Hello! Warraich Goods Transport inquiry / booking',
                  '923005370443'
                )}
                className="min-h-[44px] px-4 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all shadow-md cursor-pointer"
              >
                <MessageSquare className="w-4 h-4" />
                <span>{isUr ? 'واٹس ایپ بکنگ' : 'WhatsApp Dispatch'}</span>
              </button>
              <button
                type="button"
                onClick={() => openExternalUrl('https://warraichgoods.eu.cc/')}
                className="min-h-[44px] px-4 py-2.5 bg-white/10 hover:bg-white/20 border border-white/25 text-white rounded-xl text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
              >
                <Globe className="w-4 h-4" />
                <span>{isUr ? 'ویب سائٹ' : 'Website'}</span>
              </button>
            </div>
          </div>

          {/* 4-Metric Trust Strip */}
          <div className="mt-6 pt-5 border-t border-white/15 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-2xl bg-white/10 border border-white/10 px-3.5 py-3 text-center"
              >
                <div className="text-lg sm:text-xl font-bold text-amber-300 font-mono tabular-nums dir-ltr">
                  {m.value}
                </div>
                <div className="text-[11px] text-blue-100/90 mt-0.5 font-medium">
                  {m.label}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Freight Services */}
        <section className="space-y-3.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#8b9d77]/15 text-[#5a6d48] dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-serif font-bold text-base sm:text-lg text-[#1e3a68] dark:text-blue-200">
                {isUr ? 'ہماری اہم لاجسٹکس سروسز' : 'Core Freight & Logistics Services'}
              </h2>
              <p className="text-xs text-[#7a7a60] dark:text-slate-400">
                {isUr ? 'چھوٹے پک اپ سے لے کر ہیوی ٹرک لوڈ تک مکمل انتظام' : 'Tailored road transport solutions from city pickups to heavy commercial convoys'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {services.map((svc) => {
              const Icon = svc.icon;
              return (
                <div
                  key={svc.title}
                  className="bg-white dark:bg-[#1a1c22] p-5 rounded-2xl border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-2.5 hover:border-[#8b9d77]/60 transition-colors"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${svc.tone}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-serif font-bold text-sm sm:text-base text-[#1e3a68] dark:text-slate-100">
                    {svc.title}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#5a5a40] dark:text-slate-300 leading-relaxed">
                    {svc.desc}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Fleet Lineup */}
        <section className="bg-white dark:bg-[#1a1c22] p-5 sm:p-6 rounded-[24px] border border-[#ecece0] dark:border-[#2d313b] shadow-2xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2 border-b border-[#ecece0] dark:border-[#2d313b] pb-3">
            <div className="flex items-center gap-2.5">
              <Truck className="w-5 h-5 text-[#8b9d77] dark:text-emerald-400" />
              <h2 className="font-serif font-bold text-base sm:text-lg text-[#1e3a68] dark:text-blue-200">
                {isUr ? 'ہمارا فلیٹ اور گاڑیوں کی اقسام' : 'Available Fleet Lineup'}
              </h2>
            </div>
            <span className="text-xs font-medium text-[#7a7a60] dark:text-slate-400">
              {isUr ? '1 سے 28+ ٹن گنجائش' : '1 to 28+ Ton Capacity'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {fleet.map((vehicle) => (
              <div
                key={vehicle.name}
                className="p-4 rounded-2xl bg-[#fdfbf7] dark:bg-[#14161b] border border-[#e7e5d8] dark:border-[#2d313b] space-y-1.5"
              >
                <div className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums dir-ltr">
                  {vehicle.tons}
                </div>
                <h3 className="font-bold text-sm text-[#1e3a68] dark:text-slate-100">
                  {vehicle.name}
                </h3>
                <p className="text-xs text-[#6a6a52] dark:text-slate-400 leading-[1.9]">
                  {vehicle.bestFor}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Operational Guarantees */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {guarantees.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.title}
                className="p-4 rounded-2xl bg-[#f7f5ed] dark:bg-[#171920] border border-[#e6e4d5] dark:border-[#2d313b] flex items-start gap-3"
              >
                <div className="w-9 h-9 rounded-xl bg-white dark:bg-[#222530] border border-[#ecece0] dark:border-[#2d313b] text-[#1e3a68] dark:text-blue-300 flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-bold text-xs sm:text-sm text-[#1e3a68] dark:text-slate-100">
                    {item.title}
                  </h3>
                  <p className="text-[11px] sm:text-xs text-[#6a6a52] dark:text-slate-400 mt-0.5 leading-[1.9]">
                    {item.desc}
                  </p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Contact Us Card (Updated Samundri address + Single 0300-5370443 phone) */}
        <section
          id="contact-us"
          className="bg-gradient-to-br from-white to-[#f6f4eb] dark:from-[#1a1c22] dark:to-[#15171d] p-5 sm:p-7 rounded-[28px] border border-[#e4e2d4] dark:border-[#2d313b] shadow-sm space-y-5"
        >
          <div className="flex items-center justify-between flex-wrap gap-3 border-b border-[#ecece0] dark:border-[#2d313b] pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-serif font-bold text-lg text-[#1e3a68] dark:text-blue-200">
                  {isUr ? 'ہم سے رابطہ کریں (Contact Us)' : 'Contact Us & Dispatch Office'}
                </h2>
                <p className="text-xs text-[#7a7a60] dark:text-slate-400">
                  {isUr
                    ? 'بکنگ، کرایہ انکوائری یا رہنمائی کے لیے براہِ راست رابطہ کریں'
                    : 'Reach out directly for load bookings, rate quotes, or fleet support'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
              <Clock className="w-4 h-4" />
              <span>{isUr ? '24/7 دستیاب' : 'Open 24/7 Dispatch'}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Single Phone / WhatsApp */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-[#14161b] rounded-2xl border border-[#ecece0] dark:border-[#2d313b]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 rounded-xl shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] text-[#7a7a60] dark:text-slate-400 block">
                    {isUr ? 'فون / واٹس ایپ:' : 'Phone / WhatsApp:'}
                  </span>
                  <a
                    href="tel:+923005370443"
                    className="font-bold text-[#1e3a68] dark:text-emerald-400 dir-ltr text-sm sm:text-base font-mono tabular-nums hover:underline no-underline"
                  >
                    {SINGLE_CONTACT_PHONE}
                  </a>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openWhatsAppMessage(
                  isUr
                    ? 'السلام علیکم! وڑائچ گڈز ٹرانسپورٹ انکوائری / بکنگ'
                    : 'Hello! Warraich Goods Transport inquiry / booking',
                  '923005370443'
                )}
                className="min-h-[44px] px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>{isUr ? 'واٹس ایپ کریں' : 'WhatsApp'}</span>
              </button>
            </div>

            {/* Email */}
            <a
              href="mailto:warraichgoods43@gmail.com"
              className="flex items-center gap-3 p-4 bg-white dark:bg-[#14161b] rounded-2xl border border-[#ecece0] dark:border-[#2d313b] hover:border-blue-300 dark:hover:border-blue-700 transition-colors no-underline"
            >
              <div className="p-2.5 bg-blue-100 dark:bg-blue-950/80 text-blue-800 dark:text-blue-300 rounded-xl shrink-0">
                <Mail className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-[#7a7a60] dark:text-slate-400 block">
                  {isUr ? 'ای میل ایڈریس:' : 'Email Address:'}
                </span>
                <span className="font-bold text-[#1e3a68] dark:text-blue-300 text-xs sm:text-sm dir-ltr break-all">
                  warraichgoods43@gmail.com
                </span>
              </div>
            </a>

            {/* Official Website */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white dark:bg-[#14161b] rounded-2xl border border-[#ecece0] dark:border-[#2d313b]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="p-2.5 bg-indigo-100 dark:bg-indigo-950/80 text-indigo-800 dark:text-indigo-300 rounded-xl shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <span className="text-[11px] text-[#7a7a60] dark:text-slate-400 block">
                    {isUr ? 'آفیشل ویب سائٹ:' : 'Official Website:'}
                  </span>
                  <span className="font-bold text-[#1e3a68] dark:text-indigo-300 text-xs sm:text-sm dir-ltr font-mono break-all">
                    https://warraichgoods.eu.cc
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => openExternalUrl('https://warraichgoods.eu.cc/')}
                className="min-h-[44px] px-3.5 py-2 bg-[#1e3a68] hover:bg-[#162a4d] text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span>{isUr ? 'ویب سائٹ کھولیں' : 'Visit Site'}</span>
              </button>
            </div>

            {/* Head Office Address */}
            <div className="flex items-start gap-3 p-4 bg-white dark:bg-[#14161b] rounded-2xl border border-[#ecece0] dark:border-[#2d313b]">
              <div className="p-2.5 bg-amber-100 dark:bg-amber-950/80 text-amber-800 dark:text-amber-300 rounded-xl shrink-0 mt-0.5">
                <MapPin className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] text-[#7a7a60] dark:text-slate-400 block">
                  {isUr ? 'ہیڈ آفس پتہ:' : 'Head Office Address:'}
                </span>
                <span className="font-bold text-[#4a4a35] dark:text-slate-100 text-xs sm:text-sm leading-relaxed break-words">
                  {isUr ? SAMUNDRI_ADDRESS_UR : SAMUNDRI_ADDRESS_EN}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Mandatory Play Store / Palm Store Non-Government Disclosure */}
        <section className="p-4 sm:p-5 bg-amber-500/10 dark:bg-amber-950/40 rounded-2xl border border-amber-500/30 dark:border-amber-700/50 text-amber-950 dark:text-amber-100 text-xs space-y-1.5">
          <div className="font-bold flex items-center gap-2 text-amber-900 dark:text-amber-300 text-xs sm:text-sm">
            <ShieldCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
            <span>{isUr ? 'سرکاری عدم الحاق کا اعلان' : 'Non-Government Entity Declaration'}</span>
          </div>
          <p className="text-[11.5px] sm:text-xs leading-relaxed text-amber-900/90 dark:text-amber-200/90">
            {isUr
              ? 'ڈرائیور دوست وڑائچ گڈز ٹرانسپورٹ کمپنی کا ایک آزاد نجی لاجسٹکس و فلیٹ سسٹم ہے اور یہ ایپ کسی سرکاری ادارے، ایکسائز، پنجاب پولیس یا سیف سٹی اتھارٹی کی نمائندگی نہیں کرتی اور نہ ہی ان سے الحاق شدہ ہے۔'
              : 'Driver Dost is an independent private fleet logistics application developed by Warraich Goods Transport Company. It does not represent, nor is it affiliated with, any government entity.'}
          </p>
        </section>
      </div>
    </div>
  );
};
