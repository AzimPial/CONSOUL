import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { HomePage } from './pages/Home';
import { LibraryPage } from './pages/Library';
import { GameDetailPage } from './pages/GameDetail';
import { ConsolePage } from './pages/Console';
import { ControllerPage } from './pages/Controller';
import { AdminPage } from './pages/Admin';
import { DocsPage } from './pages/Docs';
import { NotFoundPage } from './pages/NotFound';

export default function App() {
  return (
    <Routes>
      {/* The phone controller is a standalone, full-screen surface. */}
      <Route path="/controller" element={<ControllerPage />} />
      <Route path="/controller/:code" element={<ControllerPage />} />

      {/* The console is also standalone so a TV can run it full-bleed. */}
      <Route path="/play" element={<ConsolePage />} />
      <Route path="/play/:code" element={<ConsolePage />} />

      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/games" element={<LibraryPage />} />
        <Route path="/games/:slug" element={<GameDetailPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/docs" element={<DocsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
