import {
  Grid3X3,
  Home,
  MoreVertical,
  Package,
  User,
  X,
} from 'lucide-react';
import { useState } from 'react';
import type { NavigationSettings } from '../types/business';

export type CustomerMenuAction =
  | 'home'
  | 'shoes'
  | 'sandals'
  | 'panjabi'
  | 'three-piece'
  | 'all-products'
  | 'offers'
  | 'contact'
  | 'about';

export function ThreeDotNavMenu({
  navigationSettings,
  onSelectAction,
}: {
  navigationSettings: NavigationSettings;
  onSelectAction: (action: CustomerMenuAction) => void;
}) {
  const [open, setOpen] = useState(false);

  const allItems: Array<{ key: CustomerMenuAction; label: string; visible: boolean }> = [
    { key: 'home', label: 'Home', visible: navigationSettings.showHome },
    { key: 'shoes', label: 'Shoes', visible: navigationSettings.showShoes },
    { key: 'sandals', label: 'Sandals', visible: navigationSettings.showSandals },
    { key: 'panjabi', label: 'Panjabi', visible: navigationSettings.showPanjabi },
    { key: 'three-piece', label: 'Three Piece', visible: navigationSettings.showThreePiece },
    { key: 'all-products', label: 'All Products', visible: navigationSettings.showAllProducts },
    { key: 'offers', label: 'Offers', visible: navigationSettings.showOffers },
    { key: 'contact', label: 'Contact Us', visible: navigationSettings.showContact },
    { key: 'about', label: 'About Us', visible: navigationSettings.showAbout },
  ];
  const items = allItems.filter((it) => it.visible);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="মেনু"
        className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/25 bg-white/10 text-white hover:bg-white/20 transition"
      >
        {open ? <X className="h-4 w-4" /> : <MoreVertical className="h-4 w-4" />}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 top-11 z-50 w-52 overflow-hidden rounded-2xl border border-[#DCE5DF] bg-white py-1.5 shadow-2xl">
            {items.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onSelectAction(item.key);
                }}
                className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-semibold text-[#0F2F24] hover:bg-[#E7F4EC] transition"
              >
                <span>{item.label}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export function MobileBottomNavBar({
  activeTab,
  isLoggedIn,
  pendingOrdersCount,
  onHome,
  onCategories,
  onMyOrders,
  onAccount,
}: {
  activeTab: 'catalog' | 'orders' | 'account';
  isLoggedIn: boolean;
  pendingOrdersCount: number;
  onHome: () => void;
  onCategories: () => void;
  onMyOrders: () => void;
  onAccount: () => void;
}) {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-40 border-t border-[#DCE5DF] bg-white/95 backdrop-blur md:hidden safe-area-bottom">
      <div className="grid grid-cols-4 h-15">
        <button
          type="button"
          onClick={onHome}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            activeTab === 'catalog' ? 'text-[#0D3B26]' : 'text-slate-500'
          }`}
        >
          <Home className="h-4.5 w-4.5" />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={onCategories}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-600"
        >
          <Grid3X3 className="h-4.5 w-4.5" />
          <span>Categories</span>
        </button>
        <button
          type="button"
          onClick={onMyOrders}
          className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            activeTab === 'orders' ? 'text-[#0D3B26]' : 'text-slate-500'
          }`}
        >
          <Package className="h-4.5 w-4.5" />
          <span>My Orders</span>
          {pendingOrdersCount > 0 && (
            <span className="absolute right-4 top-1.5 min-w-[16px] rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
              {pendingOrdersCount}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onAccount}
          className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
            activeTab === 'account' ? 'text-[#0D3B26]' : 'text-slate-500'
          }`}
        >
          <User className="h-4.5 w-4.5" />
          <span>{isLoggedIn ? 'My Account' : 'Account / Login'}</span>
        </button>
      </div>
    </nav>
  );
}
