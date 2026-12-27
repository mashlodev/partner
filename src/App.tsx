import { Suspense, lazy } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useSendWaiting } from './shell/services';
import { usePushForNewPartners } from './shell/usePush';
import { ActivityPage } from './ui/pages/ActivityPage';
import { ArrangePage } from './ui/pages/ArrangePage';
import { BoardPage } from './ui/pages/BoardPage';
import { CodesPage } from './ui/pages/CodesPage';
import { DetailsPage } from './ui/pages/DetailsPage';
import { EditPartnerPage } from './ui/pages/EditPartnerPage';
import { HomePage } from './ui/pages/HomePage';
import { JoinPage } from './ui/pages/JoinPage';
import { LostKeyPage } from './ui/pages/LostKeyPage';
import { NewPartnerPage } from './ui/pages/NewPartnerPage';
import { OpenBankerPage, OpenMemberPage, OpenPartnerPage } from './ui/pages/OpenPage';
import { PartnerPage } from './ui/pages/PartnerPage';
import { PartnersPage } from './ui/pages/PartnersPage';
import { PayPage } from './ui/pages/PayPage';
import { PersonalLinkPage } from './ui/pages/PersonalLinkPage';
import { ProfilePage } from './ui/pages/ProfilePage';
import { PrivacyPage } from './ui/pages/PrivacyPage';
import { DrawReceiptPage, ReceiptPage } from './ui/pages/ReceiptPage';
import { SwapPage } from './ui/pages/SwapPage';
import { ThrowPage } from './ui/pages/ThrowPage';
import { AppShell } from './ui/templates/AppShell';
import { useBreakpoint } from './ui/useBreakpoint';

const GalleryPage = lazy(() =>
  import('./ui/pages/GalleryPage').then((page) => ({ default: page.GalleryPage })),
);

/**
 * The part of the address that is a new screen when it changes. Panels have their own addresses,
 * but opening one keeps the screen beside it as it was. On a phone a member has their own screen.
 */
function screenOf(pathname: string, isPhone: boolean): string {
  const [, partner, panel] = /^(\/p\/[^/]+)\/(board|member)\/./.exec(pathname) ?? [];
  if (partner !== undefined && !(isPhone && panel === 'member')) return `${partner}/board`;
  return pathname.replace(/^(\/new\/3\/[^/]+)\/add.*$/, '$1');
}

export function App() {
  // The key starts each screen fresh, so nothing typed for one partner shows up in another.
  const { pathname } = useLocation();
  const isPhone = useBreakpoint() === 'phone';
  useSendWaiting();
  usePushForNewPartners();
  return (
    <AppShell>
      <Suspense fallback={null}>
        <Routes key={screenOf(pathname, isPhone)}>
          <Route path="/" element={<HomePage />} />
          <Route path="/partners" element={<PartnersPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/open" element={<OpenPartnerPage />} />
          <Route path="/open/:pcode" element={<OpenMemberPage />} />
          <Route path="/open-banker/:pcode?" element={<OpenBankerPage />} />
          <Route path="/lost-key/:pcode?" element={<LostKeyPage />} />
          <Route path="/j/:codes" element={<PersonalLinkPage />} />
          <Route path="/join/:pcode" element={<JoinPage />} />
          <Route path="/new/:step/:pcode?" element={<NewPartnerPage />} />
          <Route path="/new/:step/:pcode/add/:slot?" element={<NewPartnerPage />} />
          <Route path="/arrange/:pcode" element={<ArrangePage />} />
          <Route path="/p/:pcode" element={<PartnerPage />} />
          <Route path="/p/:pcode/throw" element={<ThrowPage />} />
          <Route path="/p/:pcode/receipt/:id" element={<ReceiptPage />} />
          <Route path="/p/:pcode/swap" element={<SwapPage />} />
          <Route path="/p/:pcode/activity" element={<ActivityPage />} />
          <Route path="/p/:pcode/board" element={<BoardPage />} />
          <Route path="/p/:pcode/board/record" element={<BoardPage isRecording />} />
          <Route path="/p/:pcode/board/throw/:throwId" element={<BoardPage />} />
          <Route path="/p/:pcode/pay" element={<PayPage />} />
          <Route path="/p/:pcode/draw/:id" element={<DrawReceiptPage />} />
          <Route path="/p/:pcode/member/:memberId" element={<BoardPage />} />
          <Route path="/p/:pcode/codes" element={<CodesPage />} />
          <Route path="/p/:pcode/details/:id" element={<DetailsPage />} />
          <Route path="/p/:pcode/edit" element={<EditPartnerPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/components" element={<GalleryPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}
