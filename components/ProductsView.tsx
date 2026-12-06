'use client';

import React, { useMemo, useState } from 'react';
import Image, { StaticImageData } from 'next/image';
import { Check, Minus, Plus, ShieldAlert, ShoppingBag, Trash2 } from 'lucide-react';
import { useWeather } from '@/components/WeatherContext';
import {
  formatPriceMnt,
  GEAR_PRODUCTS,
  GearProduct,
  getAqiMeta,
} from '@/lib/weather-data';

import airPurifierImg from '@/src/assets/images/air_purifier_hepa_1796526561946.jpg';
import n95MaskImg from '@/src/assets/images/n95_respirator_mask_1796526563406.jpg';
import aqiMonitorImg from '@/src/assets/images/portable_aqi_monitor_1796526564169.jpg';
import humidifierImg from '@/src/assets/images/smart_humidifier_mist_1796526563569.jpg';

const IMAGE_MAP: Partial<Record<GearProduct['imageKey'], StaticImageData>> = {
  purifier: airPurifierImg,
  mask: n95MaskImg,
  monitor: aqiMonitorImg,
  humidifier: humidifierImg,
};

type ProductCategory = 'all' | GearProduct['category'];

function TechnicalFallbackVisual({ imageKey, title }: { imageKey: GearProduct['imageKey']; title: string }) {
  return (
    <div
      className="w-full h-full flex flex-col items-center justify-center p-6 bg-gradient-to-br from-dark-surface-container to-dark-surface-container-high text-dark-on-surface"
      aria-label={title}
    >
      {imageKey === 'filter' ? (
        <svg viewBox="0 0 120 90" className="w-28 h-20" fill="none" aria-hidden="true">
          <rect x="34" y="12" width="52" height="66" rx="10" stroke="#38BDF8" strokeWidth="2.5" fill="#0D162B" />
          <line x1="42" y1="24" x2="78" y2="24" stroke="#64748B" strokeWidth="2" />
          <line x1="42" y1="34" x2="78" y2="34" stroke="#64748B" strokeWidth="2" />
          <line x1="42" y1="44" x2="78" y2="44" stroke="#64748B" strokeWidth="2" />
          <line x1="42" y1="54" x2="78" y2="54" stroke="#64748B" strokeWidth="2" />
          <line x1="42" y1="64" x2="78" y2="64" stroke="#64748B" strokeWidth="2" />
          <circle cx="60" cy="12" r="14" stroke="#2563EB" strokeWidth="2" fill="#142039" />
        </svg>
      ) : (
        <svg viewBox="0 0 120 90" className="w-28 h-20" fill="none" aria-hidden="true">
          <path
            d="M28 30 C42 20, 78 20, 92 30 L86 72 C70 78, 50 78, 34 72 Z"
            fill="#142039"
            stroke="#94A3B8"
            strokeWidth="2.5"
          />
          <path d="M40 46 H80 M44 56 H76" stroke="#38BDF8" strokeWidth="2" strokeLinecap="round" />
        </svg>
      )}
      <span className="mt-2 text-[11px] font-medium text-dark-on-surface-variant">
        {imageKey === 'filter' ? 'H13 + Нүүрсэн картридж' : 'Мерино + PM2.5 шүүлтүүр'}
      </span>
    </div>
  );
}

export function ProductsView() {
  const {
    activeCity,
    effectiveSnapshot,
    cart,
    addToCart,
    updateCartQty,
    clearCart,
  } = useWeather();

  const [category, setCategory] = useState<ProductCategory>('all');
  const [orderPlaced, setOrderPlaced] = useState(false);

  const aqiMeta = getAqiMeta(effectiveSnapshot.aqi);

  const filteredProducts = useMemo(() => {
    if (category === 'all') return GEAR_PRODUCTS;
    return GEAR_PRODUCTS.filter((p) => p.category === category);
  }, [category]);

  const totalMnt = useMemo(
    () => cart.reduce((sum, item) => sum + item.product.priceMnt * item.quantity, 0),
    [cart]
  );

  const handleCheckout = () => {
    if (cart.length === 0) return;
    setOrderPlaced(true);
    clearCart();
    setTimeout(() => setOrderPlaced(false), 4500);
  };

  return (
    <div className="p-4 sm:p-8 flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-headline text-[24px] leading-[30px] font-semibold text-light-on-surface dark:text-dark-on-surface">
            Агаарын чанарын хамгаалалтын хэрэгсэл
          </h2>
          <p className="text-[14px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-0.5">
            {activeCity.name} орчмын одоогийн AQI {effectiveSnapshot.aqi} ({aqiMeta.level}) түвшинд тохирсон сонголт
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 rounded-[14px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant">
          {[
            { id: 'all' as ProductCategory, label: 'Бүгд' },
            { id: 'purifier' as ProductCategory, label: 'Цэвэршүүлэгч' },
            { id: 'mask' as ProductCategory, label: 'Амны хаалт' },
            { id: 'monitor' as ProductCategory, label: 'Мэдрэгч' },
            { id: 'humidifier' as ProductCategory, label: 'Чийгшүүлэгч' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-3 py-1.5 rounded-[10px] text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                category === tab.id
                  ? 'bg-primary text-on-primary'
                  : 'text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-light-on-surface dark:hover:text-dark-on-surface'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contextual AQI Advisory Strip */}
      <section className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <ShieldAlert className={`w-5 h-5 shrink-0 ${aqiMeta.textClass}`} />
          <p className="text-[14px] text-light-on-surface dark:text-dark-on-surface">
            {effectiveSnapshot.aqi >= 100
              ? `${activeCity.name} бүсэд PM2.5 ${effectiveSnapshot.pm25} мкг/м³ байгаа тул гадаа KN95 маск, дотор орчинд H13 HEPA цэвэршүүлэгч ашиглахыг зөвлөж байна.`
              : `${activeCity.name} орчимд агаар хэвийн байна. Тасалгааны чийгшил болон шөнийн утааны хяналтад мэдрэгч тохиромжтой.`}
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Product Catalog Grid */}
        <div className="xl:col-span-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredProducts.map((product) => {
            const imgSrc = IMAGE_MAP[product.imageKey];
            const inCartQty =
              cart.find((c) => c.product.id === product.id)?.quantity ?? 0;

            return (
              <article
                key={product.id}
                className="rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden flex flex-col justify-between"
              >
                <div className="relative aspect-[4/3] bg-dark-surface-container-low overflow-hidden">
                  {imgSrc ? (
                    <Image
                      src={imgSrc}
                      alt={product.name}
                      fill
                      sizes="(max-width: 768px) 100vw, 400px"
                      referrerPolicy="no-referrer"
                      className="object-cover"
                    />
                  ) : (
                    <TechnicalFallbackVisual
                      imageKey={product.imageKey}
                      title={product.name}
                    />
                  )}
                </div>

                <div className="p-5 flex flex-col justify-between gap-4 flex-1">
                  <div>
                    <p className="text-[12px] font-medium text-light-on-surface-variant dark:text-dark-on-surface-variant">
                      {product.categoryLabel} · Үнэлгээ {product.rating}/5
                    </p>
                    <h3 className="font-headline text-[17px] leading-[23px] font-semibold text-light-on-surface dark:text-dark-on-surface mt-1">
                      {product.name}
                    </h3>
                    <p className="text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-1">
                      {product.description}
                    </p>
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant mt-2.5 tabular-nums">
                      {product.specs.join(' · ')}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-3 border-t border-light-outline-variant/60 dark:border-dark-outline-variant/60">
                    <span className="font-headline text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                      {formatPriceMnt(product.priceMnt)}
                    </span>

                    <button
                      type="button"
                      onClick={() => addToCart(product.id)}
                      className="px-4 py-2 rounded-[10px] bg-primary text-on-primary text-[13px] font-semibold hover:bg-primary/90 transition-colors whitespace-nowrap shrink-0"
                    >
                      {inCartQty > 0 ? `Сагсанд (${inCartQty})` : 'Сагсанд нэмэх'}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Interactive Cart Sidebar */}
        <aside className="xl:col-span-4 rounded-[18px] bg-light-surface dark:bg-dark-surface-container border border-light-outline-variant dark:border-dark-outline-variant p-5 flex flex-col gap-4 sticky top-6">
          <div className="flex items-center justify-between">
            <h3 className="font-title text-[16px] leading-[22px] font-semibold text-light-on-surface dark:text-dark-on-surface flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-primary dark:text-rainy-accent" />
              Таны сагс
            </h3>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant hover:text-danger flex items-center gap-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Хоослох
              </button>
            )}
          </div>

          {orderPlaced && (
            <div className="p-3.5 rounded-[12px] bg-success/15 border border-success/40 text-success text-[13px] flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              Захиалга амжилттай бүртгэгдлээ. Улаанбаатар хотод 24 цагийн дотор хүргэнэ.
            </div>
          )}

          {cart.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Сагс хоосон байна. Бараанаас сонгон нэмнэ үү.
            </div>
          ) : (
            <div className="flex flex-col gap-3 divide-y divide-light-outline-variant/60 dark:divide-dark-outline-variant/60">
              {cart.map((item) => (
                <div key={item.product.id} className="pt-3 first:pt-0 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-light-on-surface dark:text-dark-on-surface truncate">
                      {item.product.name}
                    </p>
                    <p className="text-[12px] text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums">
                      {formatPriceMnt(item.product.priceMnt)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.product.id, -1)}
                      aria-label="Тоо багасгах"
                      className="w-7 h-7 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface dark:text-dark-on-surface"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center text-[13px] font-semibold tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.product.id, 1)}
                      aria-label="Тоо нэмэгдүүлэх"
                      className="w-7 h-7 rounded-lg bg-light-surface-container dark:bg-dark-surface-container-high flex items-center justify-center text-light-on-surface dark:text-dark-on-surface"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="pt-3 border-t border-light-outline-variant dark:border-dark-outline-variant flex flex-col gap-3">
            <div className="flex items-center justify-between text-[14px]">
              <span className="text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Нийт дүн
              </span>
              <span className="font-headline text-[18px] font-semibold text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {formatPriceMnt(totalMnt)}
              </span>
            </div>

            <button
              type="button"
              disabled={cart.length === 0}
              onClick={handleCheckout}
              className="w-full py-2.5 px-4 rounded-[12px] bg-primary text-on-primary text-[14px] font-semibold disabled:opacity-45 disabled:cursor-not-allowed hover:bg-primary/90 transition-colors"
            >
              Захиалга баталгаажуулах
            </button>
          </div>
        </aside>
      </div>
    </div>
  );
}
