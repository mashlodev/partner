import { Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router';
import { HelloPage } from './ui/pages/HelloPage';

const GalleryPage = lazy(() =>
  import('./ui/pages/GalleryPage').then((page) => ({ default: page.GalleryPage })),
);

export function App() {
  return (
    <Suspense fallback={null}>
      <Routes>
        <Route path="/components" element={<GalleryPage />} />
        <Route path="*" element={<HelloPage />} />
      </Routes>
    </Suspense>
  );
}
