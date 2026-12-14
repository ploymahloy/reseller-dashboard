import { Navigate, Outlet, Route, Routes } from "react-router";
import { ToastProvider } from "@/components";
import { Navbar } from "./layout";
import { AcquisitionsPage } from "./pages/AcquisitionsPage";
import { ListingEditorPage } from "./pages/ListingEditorPage";
import { ListingsPage } from "./pages/ListingsPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { QueuePage } from "./pages/QueuePage";
import { UploadPage } from "./pages/UploadPage";

const AppLayout = () => {
  return (
    <ToastProvider>
      <div className="flex min-h-svh w-full min-w-0 flex-col">
        <Navbar />
        <main className="flex min-w-0 flex-1 flex-col bg-canvas p-3 sm:p-4">
          <Outlet />
        </main>
      </div>
    </ToastProvider>
  )
}

const App = () => {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<Navigate to="/acquisitions" replace />} />
        <Route path="acquisitions" element={<AcquisitionsPage />} />
        <Route path="queue" element={<QueuePage />} />
        <Route path="listings" element={<ListingsPage />} />
        <Route path="listings/:itemId" element={<ListingEditorPage />} />
        <Route path="upload" element={<UploadPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App
