import { Route, Routes } from 'react-router';
import { HelloPage } from './ui/pages/HelloPage';

export function App() {
  return (
    <Routes>
      <Route path="*" element={<HelloPage />} />
    </Routes>
  );
}
