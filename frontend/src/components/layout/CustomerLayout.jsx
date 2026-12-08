import React, { Suspense } from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from './Navbar';
import { Footer } from './Footer';

export const CustomerLayout = ({ children }) => {
  return (
    <div className="min-h-screen flex flex-col bg-[#fdfbf7] dark:bg-[var(--dark-bg-page)] font-sans text-text-body dark:text-[var(--dark-text-body)] antialiased selection:bg-sahara-primary-light selection:text-sahara-primary transition-colors duration-300 ease-in-out">
      <Navbar />
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="min-h-[50vh] flex items-center justify-center text-primary">
              <span className="material-symbols-outlined text-3xl animate-spin">
                progress_activity
              </span>
            </div>
          }
        >
          {children || <Outlet />}
        </Suspense>
      </main>
      <Footer />
    </div>
  );
};

export default CustomerLayout;
