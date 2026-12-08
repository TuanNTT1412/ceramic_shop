import React, { useState, Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { AdminFilterProvider } from '../../context';
import { Skeleton } from '../ui/Skeleton';
import { AdminSidebar } from './AdminSidebar';
import { AdminHeader } from './AdminHeader';

export const AdminLayout = ({ children, isSessionPending = false }) => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);

  const handleToggleCollapse = () => {
    setIsCollapsed((prev) => !prev);
  };

  const handleOpenMobile = () => {
    setIsMobileOpen(true);
  };

  const handleCloseMobile = () => {
    setIsMobileOpen(false);
  };

  if (isSessionPending) {
    return (
      <div className="admin-scope min-h-screen bg-background dark:bg-[var(--dark-bg-page)]">
        <div aria-hidden="true" className="fixed inset-y-0 left-0 hidden lg:block w-64 border-r border-outline-variant/30 bg-surface-container-low px-5 py-6 space-y-6">
          <Skeleton className="w-36 h-8" />
          {[0, 1, 2, 3].map((slot) => <Skeleton key={slot} className="w-full h-8" />)}
        </div>
        <div className="lg:pl-64">
          <div aria-hidden="true" className="h-16 border-b border-outline-variant/30 bg-surface-container-low flex items-center px-5">
            <Skeleton className="w-40 h-5" />
          </div>
          <main>{children}</main>
        </div>
      </div>
    );
  }

  return (
    <AdminFilterProvider>
      <div className="admin-scope min-h-screen bg-background dark:bg-[var(--dark-bg-page)] font-body text-on-background dark:text-[var(--dark-text-body)] selection:bg-primary/20 selection:text-primary">
        {/* 1. Admin Sidebar */}
        <AdminSidebar
          isCollapsed={isCollapsed}
          isMobileOpen={isMobileOpen}
          onCloseMobile={handleCloseMobile}
        />

        {/* 2. Admin Header */}
        <AdminHeader
          isCollapsed={isCollapsed}
          onToggleCollapse={handleToggleCollapse}
          onOpenMobile={handleOpenMobile}
        />

        {/* 3. Main Content Workspace */}
        <div
          className={`transition-all duration-300 min-h-screen pt-16 ${
            isCollapsed ? 'pl-0 lg:pl-20' : 'pl-0 lg:pl-64'
          }`}
        >
          <main className="w-full min-h-[calc(100vh-4rem)] p-4 sm:p-6 lg:p-8">
            <Suspense
              fallback={
                <div className="w-full h-96 flex flex-col items-center justify-center gap-3 text-primary animate-fadeIn">
                  <span className="material-symbols-outlined text-4xl animate-spin">
                    progress_activity
                  </span>
                  <span className="font-sans text-xs tracking-wider uppercase text-on-surface-variant font-medium">
                    Đang nạp dữ liệu quản trị...
                  </span>
                </div>
              }
            >
              {children || <Outlet />}
            </Suspense>
          </main>
        </div>
      </div>
    </AdminFilterProvider>
  );
};

export default AdminLayout;

