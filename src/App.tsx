import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { ActivityPage } from './ui/pages/ActivityPage';
import { ArrangePage } from './ui/pages/ArrangePage';
import { BoardPage } from './ui/pages/BoardPage';
import { CodesPage } from './ui/pages/CodesPage';
import { HomePage } from './ui/pages/HomePage';
import { JoinPage } from './ui/pages/JoinPage';
import { MemberPage } from './ui/pages/MemberPage';
import { NewPartnerPage } from './ui/pages/NewPartnerPage';
import { OpenBankerPage, OpenMemberPage, OpenPartnerPage } from './ui/pages/OpenPage';
import { PartnerPage } from './ui/pages/PartnerPage';
import { PartnersPage } from './ui/pages/PartnersPage';
import { PayPage } from './ui/pages/PayPage';
import { PersonalLinkPage } from './ui/pages/PersonalLinkPage';
import { ProfilePage } from './ui/pages/ProfilePage';
import { DrawReceiptPage, ReceiptPage } from './ui/pages/ReceiptPage';
import { SwapPage } from './ui/pages/SwapPage';
import { ThrowPage } from './ui/pages/ThrowPage';

const GalleryPage = lazy(() =>
  import('./ui/pages/GalleryPage').then((page) => ({ default: page.GalleryPage })),
);

export function App() {
  // The key starts each screen fresh, so nothing typed for one partner shows up in another.
  const { pathname } = useLocation();
  return (
    <Suspense fallback={null}>
      <Routes key={pathname}>
        <Route path="/" element={<HomePage />} />
        <Route path="/partners" element={<PartnersPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/open" element={<OpenPartnerPage />} />
        <Route path="/open/:pcode" element={<OpenMemberPage />} />
        <Route path="/open-banker/:pcode?" element={<OpenBankerPage />} />
        <Route path="/j/:codes" element={<PersonalLinkPage />} />
        <Route path="/join/:pcode" element={<JoinPage />} />
        <Route path="/new/:step/:pcode?" element={<NewPartnerPage />} />
        <Route path="/arrange/:pcode" element={<ArrangePage />} />
        <Route path="/p/:pcode" element={<PartnerPage />} />
        <Route path="/p/:pcode/throw" element={<ThrowPage />} />
        <Route path="/p/:pcode/receipt/:id" element={<ReceiptPage />} />
        <Route path="/p/:pcode/swap" element={<SwapPage />} />
        <Route path="/p/:pcode/activity" element={<ActivityPage />} />
        <Route path="/p/:pcode/board" element={<BoardPage />} />
        <Route path="/p/:pcode/pay" element={<PayPage />} />
        <Route path="/p/:pcode/draw/:id" element={<DrawReceiptPage />} />
        <Route path="/p/:pcode/member/:id" element={<MemberPage />} />
        <Route path="/p/:pcode/codes" element={<CodesPage />} />
        <Route path="/components" element={<GalleryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
